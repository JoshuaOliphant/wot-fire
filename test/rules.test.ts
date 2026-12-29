import { describe, expect, it } from 'vitest';
import { ADJ, newGame } from '../src/data';
import { step } from '../scripts/autopilot';
import { aiProvinceTurn } from '../src/ai';
import {
  advanceSeason,
  autoBattle,
  battleRound,
  bestHero,
  canBurst,
  captivesAt,
  captorDecides,
  defendWithCaptains,
  exileCaptive,
  fallBack,
  fallBackGain,
  fallBackTargets,
  finishDefense,
  handleBeatenLords,
  heroesAt,
  holdForRansom,
  isBattle,
  isResting,
  payRansom,
  rand,
  ransomPrice,
  refuseRansom,
  recruitCaptive,
  recruitChance,
  releaseCaptive,
  seasonNumber,
  playRound,
  petitionConclave,
  proposeTruce,
  recruit,
  resolveBattle,
  startMarch,
  strength,
  swayChance,
  swayLord,
  yieldProvince,
} from '../src/rules';
import { dismissReport, next, pass, turnsLeft } from '../src/turns';

describe('map', () => {
  it('has symmetric adjacency and every province is reachable', () => {
    for (const [a, ns] of Object.entries(ADJ)) for (const b of ns) expect(ADJ[b]).toContain(a);
    const s = newGame('andor', 1);
    const seen = new Set(['caemlyn']);
    const q = ['caemlyn'];
    while (q.length) for (const n of ADJ[q.shift()!]) if (!seen.has(n)) (seen.add(n), q.push(n));
    expect(seen.size).toBe(Object.keys(s.provinces).length);
  });
});

describe('province actions', () => {
  it('recruiting costs gold, adds troops, and uses the action', () => {
    const s = newGame('andor', 1);
    const before = s.provinces.caemlyn.troops;
    expect(recruit(s, 'caemlyn').ok).toBe(true);
    expect(s.provinces.caemlyn.troops).toBeGreaterThan(before);
    expect(s.factions.andor.gold).toBe(90);
    expect(recruit(s, 'caemlyn').ok).toBe(false);
  });
});

describe('battle', () => {
  it('an overwhelming attack captures the province', () => {
    const s = newGame('andor', 7);
    s.provinces.baerlon.troops = 200;
    const b = startMarch(s, 'baerlon', 'caralain', 200, 'elayne');
    expect(isBattle(b)).toBe(true);
    if (!isBattle(b)) return;
    autoBattle(s, b);
    resolveBattle(s, b);
    expect(s.provinces.caralain.owner).toBe('andor');
    expect(s.heroes.elayne.location).toBe('caralain');
  });

  it('a failed attack sends survivors home', () => {
    const s = newGame('andor', 3);
    s.provinces.baerlon.troops = 10;
    const b = startMarch(s, 'baerlon', 'twoRivers', 10, null);
    expect(isBattle(b)).toBe(false); // own province: just a transfer
    const s2 = newGame('andor', 3);
    s2.provinces.twoRivers.troops = 5;
    const atk = startMarch(s2, 'twoRivers', 'jehannah', 5, null);
    if (!isBattle(atk)) throw new Error('expected battle');
    autoBattle(s2, atk);
    resolveBattle(s2, atk);
    expect(s2.provinces.jehannah.owner).toBe('amadicia');
    expect(s2.provinces.twoRivers.troops).toBe(atk.attacker.troops);
  });

  it('channelers can weave once, and Questioners stop them', () => {
    const s = newGame('andor', 5);
    s.provinces.baerlon.troops = 60;
    const b = startMarch(s, 'baerlon', 'caralain', 60, 'elayne');
    if (!isBattle(b)) throw new Error('expected battle');
    expect(canBurst(s, b.attacker, b.defender)).toBe(true);
    battleRound(s, b, 'burst', 'hold');
    expect(b.attacker.burstUsed).toBe(true);
    expect(canBurst(s, b.attacker, b.defender)).toBe(false);

    const s2 = newGame('andor', 5);
    s2.heroes.elayne.location = 'twoRivers';
    const b2 = startMarch(s2, 'twoRivers', 'jehannah', 20, 'elayne');
    if (!isBattle(b2)) throw new Error('expected battle');
    expect(b2.defender.heroId).toBe('asunawa');
    expect(canBurst(s2, b2.attacker, b2.defender)).toBe(false);
  });
});

describe('channelers rest', () => {
  /** Elayne Weaves from Baerlon into Caralain in Summer 998, and the battle is decided. */
  function wove(result: 'attacker' | 'defender' | 'retreat') {
    const s = newGame('andor', 5);
    s.seasonIndex = 1;
    s.provinces.baerlon.troops = 60;
    const b = startMarch(s, 'baerlon', 'caralain', 60, 'elayne');
    if (!isBattle(b)) throw new Error('expected battle');
    battleRound(s, b, 'burst', 'hold');
    b.over = true;
    b.result = result;
    resolveBattle(s, b);
    return s;
  }
  const seasonsUntilWeave = (s: ReturnType<typeof newGame>) => {
    let n = 0;
    while (isResting(s, s.heroes.elayne)) (advanceSeason(s), n++);
    return n;
  };

  it.each([
    ['won', 'attacker', 2, 'Winter'],
    ['lost', 'defender', 3, 'Spring'],
    ['retreated', 'retreat', 3, 'Spring'],
  ] as const)('a channeler who %s Weaves again after %i seasons, from %s', (_, result, wait, from) => {
    const s = wove(result);
    expect(s.heroes.elayne.restUntil).toBe(seasonNumber(s) + wait);
    expect(seasonsUntilWeave(s)).toBe(wait);
    expect(['Spring', 'Summer', 'Autumn', 'Winter'][s.seasonIndex]).toBe(from);
  });

  it('a defending channeler whose attacker retreats has won, and rests one season', () => {
    const s = newGame('andor', 5);
    s.seasonIndex = 1;
    const b = startMarch(s, 'haddon', 'illian', 20, 'rodrivar');
    if (!isBattle(b)) throw new Error('expected battle');
    expect(b.defender.heroId).toBe('brend');
    battleRound(s, b, 'retreat', 'burst');
    expect(b.result).toBe('retreat');
    resolveBattle(s, b);
    expect(s.heroes.brend.restUntil).toBe(seasonNumber(s) + 2);
  });

  it('a resting channeler leads troops but cannot Weave', () => {
    const s = wove('attacker');
    s.provinces.caralain.acted = false;
    const b = startMarch(s, 'caralain', 'shienar', 20, 'elayne');
    if (!isBattle(b)) throw new Error('expected battle');
    expect(b.attacker.heroId).toBe('elayne');
    expect(canBurst(s, b.attacker, b.defender)).toBe(false);
  });

  it('a save from before rest periods counts every lord as rested', () => {
    const s = wove('attacker');
    const old = JSON.parse(JSON.stringify(s));
    for (const h of Object.values(old.heroes) as { restUntil?: number }[]) delete h.restUntil;
    expect(Object.values(old.heroes).some((h) => isResting(old, h as never))).toBe(false);
    const before = seasonNumber(old);
    playSeason(old); // the game carries on
    expect(seasonNumber(old)).toBe(before + 1);
  });

  it('a resting channeler gives up command to a better fighter', () => {
    const s = newGame('andor', 6);
    s.heroes.gregorin.location = 'illian';
    s.heroes.gregorin.war = 9;
    expect(bestHero(s, 'illian')!.id).toBe('brend'); // war 8 + power 9
    s.heroes.brend.restUntil = seasonNumber(s) + 1;
    expect(bestHero(s, 'illian')!.id).toBe('gregorin');
  });

  it('the AI strikes a province while its channeler rests', () => {
    // Haddon Mirk (Tear) eyes Illian, held by the channeler Lord Brend
    const setup = () => {
      const s = newGame('andor', 6);
      s.seasonIndex = 2;
      s.provinces.illian.troops = 40;
      s.provinces.haddon.troops = 110;
      s.provinces.maredo.troops = 250;
      return s;
    };
    const fresh = setup();
    expect(aiProvinceTurn(fresh, 'haddon').target).not.toBe('illian');
    const resting = setup();
    resting.heroes.brend.restUntil = seasonNumber(resting) + 1;
    expect(aiProvinceTurn(resting, 'haddon').target).toBe('illian');
  });
});

describe('defense', () => {
  /** Cairhien, overwhelming, borders the player's nearly empty Caemlyn after the grace seasons. */
  function underAttack(seed = 11) {
    const s = newGame('andor', seed);
    s.seasonIndex = 2;
    s.provinces.cairhien.troops = 250;
    s.provinces.caemlyn.troops = 5;
    s.provinces.maredo.troops = 250; // so Caemlyn is Cairhien's softest neighbor
    return s;
  }

  it('an AI march on the player waits for an answer, and survives a reload', () => {
    const s = underAttack();
    const ev = aiProvinceTurn(s, 'cairhien');
    expect(ev.pending).toBe(true);
    expect(ev.target).toBe('caemlyn');
    const b = s.pendingDefense!;
    expect(b).toBe(ev.battle);
    expect(b.round).toBe(0);
    expect(b.attacker.owner).toBe('cairhien');
    expect(b.defender).toMatchObject({ owner: 'andor', troops: 5, heroId: 'morgase', defense: 2 });
    expect(s.provinces.caemlyn.owner).toBe('andor');
    expect(s.provinces.cairhien.troops + b.attacker.troops).toBe(250);

    const reloaded = JSON.parse(JSON.stringify(s));
    expect(reloaded.pendingDefense).toEqual(b);
    expect(reloaded.provinces.cairhien.troops + reloaded.pendingDefense.attacker.troops).toBe(250);
    expect(reloaded.provinces.caemlyn.troops).toBe(5);
  });

  it('letting the captains decide fights it out and applies it', () => {
    const s = underAttack();
    aiProvinceTurn(s, 'cairhien');
    const b = defendWithCaptains(s)!;
    expect(b.over).toBe(true);
    expect(s.pendingDefense).toBeUndefined();
    expect(s.provinces.caemlyn.owner).toBe('cairhien');
  });

  it('when the player defends, their stance is the defender\'s', () => {
    const s = underAttack();
    aiProvinceTurn(s, 'cairhien');
    const b = s.pendingDefense!;
    playRound(s, b, 'defender', 'hold');
    const midFight = JSON.parse(JSON.stringify(s)); // a reload mid-battle resumes it, it does not replay it
    expect(midFight.pendingDefense.round).toBe(1);
    expect(midFight.pendingDefense.lines).toEqual(b.lines);
    playRound(s, b, 'defender', 'retreat');
    expect(b.over).toBe(true);
    expect(b.result).toBe('attacker'); // the defender abandoned the field
    finishDefense(s, b);
    expect(s.pendingDefense).toBeUndefined();
    expect(s.provinces.caemlyn.owner).toBe('cairhien');
  });

  it('falling back hands the province over and saves nine tenths of the garrison and every lord', () => {
    const s = underAttack();
    s.provinces.caemlyn.troops = 39;
    s.provinces.whitebridge.troops = 30;
    s.heroes.elayne.location = 'caemlyn';
    const b = aiProvinceTurn(s, 'cairhien').battle!;
    expect(b.to).toBe('caemlyn');
    expect(fallBackTargets(s, 'caemlyn').sort()).toEqual(['whitebridge']);
    expect(fallBack(s, b, 'cairhien').ok).toBe(false); // not the player's
    expect(fallBack(s, b, 'baerlon').ok).toBe(false); // not next to Caemlyn
    const fought = structuredClone(b);
    fought.round = 1;
    expect(fallBack(s, fought, 'whitebridge').ok).toBe(false); // not the pending, unfought attack
    expect(fallBack(s, b, 'whitebridge').ok).toBe(true);
    expect(s.provinces.whitebridge.troops).toBe(30 + 35); // floor(39 * 0.9)
    expect(s.heroes.morgase.location).toBe('whitebridge');
    expect(s.heroes.elayne.location).toBe('whitebridge');
    expect(s.provinces.caemlyn).toMatchObject({ owner: 'cairhien', troops: b.attacker.troops });
    expect(s.heroes.galldrian.location).toBe('caemlyn');
    expect(s.pendingDefense).toBeUndefined();
  });

  it('a fall back fills the neighbor only up to 250', () => {
    const s = underAttack();
    s.provinces.caemlyn.troops = 60;
    s.provinces.cairhien.troops = 250;
    s.provinces.whitebridge.troops = 200;
    const b = aiProvinceTurn(s, 'cairhien').battle!;
    expect(b.to).toBe('caemlyn');
    expect(fallBackGain(s, 'caemlyn', 'whitebridge')).toBe(50);
    fallBack(s, b, 'whitebridge');
    expect(s.provinces.whitebridge.troops).toBe(250);
  });

  it('there is nowhere to fall back from a province with no friendly neighbor', () => {
    const s = underAttack();
    for (const n of ['whitebridge', 'baerlon']) s.provinces[n].owner = 'amadicia';
    expect(fallBackTargets(s, 'caemlyn')).toEqual([]);
  });

  it('yielding disbands the garrison and its lords have nowhere to go', () => {
    const s = underAttack();
    s.provinces.whitebridge.troops = 30;
    const b = aiProvinceTurn(s, 'cairhien').battle!;
    expect(yieldProvince(s, b).ok).toBe(true);
    expect(s.provinces.caemlyn).toMatchObject({ owner: 'cairhien', troops: b.attacker.troops });
    expect(s.provinces.whitebridge.troops).toBe(30); // nobody escapes to the neighbor
    expect(s.pendingDefense).toBeUndefined();
    expect(yieldProvince(s, b).ok).toBe(false); // it is over
    const morgase = s.heroes.morgase;
    // no fall back after a lost battle: taken captive to Cairhien's court (where she may be won over)
    expect(morgase.location).toBe('cairhien');
    expect(morgase.captiveOf === 'cairhien' || morgase.owner === 'cairhien').toBe(true);
  });
});

describe('captives', () => {
  type State = ReturnType<typeof newGame>;
  /** Make the next roll land below (or at and above) `p`. */
  function rig(s: State, p: number, below = true) {
    rigBetween(s, below ? 0 : p, below ? p : 1);
  }
  /** Make the next roll land in [lo, hi). */
  function rigBetween(s: State, lo: number, hi: number) {
    for (let x = 1; ; x++) {
      const r = rand({ rngState: x } as State);
      if (r >= lo && r < hi) return void (s.rngState = x);
    }
  }
  /** Andor storms Cairhien, whose only other land is given away: Galldrian has nowhere to fall back. */
  function stormCairhien() {
    const s = newGame('andor', 8);
    s.provinces.eianrod.owner = 'tear';
    s.provinces.caemlyn.troops = 250;
    s.provinces.cairhien.troops = 1;
    const b = startMarch(s, 'caemlyn', 'cairhien', 250, 'morgase');
    if (!isBattle(b)) throw new Error('expected battle');
    autoBattle(s, b);
    resolveBattle(s, b);
    return s;
  }

  it('a lord with nowhere to fall back is taken captive to the victor\'s capital, out of the fight', () => {
    const s = stormCairhien();
    const g = s.heroes.galldrian;
    expect(g).toMatchObject({ captiveOf: 'andor', location: 'caemlyn' });
    expect(s.pendingCaptives).toEqual(['galldrian']);
    expect(heroesAt(s, 'caemlyn').map((h) => h.id)).not.toContain('galldrian');
    expect(captivesAt(s, 'caemlyn').map((h) => h.id)).toEqual(['galldrian']);
    expect(s.log.some((l) => l.includes('Galldrian is taken captive by Andor'))).toBe(true);
    // Cairhien has fallen, and Galldrian stays captive as a lord of no nation
    expect(s.factions.cairhien.alive).toBe(false);
    expect(g.owner).toBe('neutral');
  });

  it('recruiting is likelier for a lesser warrior and for a lord whose nation has fallen', () => {
    const s = newGame('andor', 8);
    for (const id of ['gregorin', 'brend']) handleBeatenLords(s, s.heroes[id].location!, 'andor', null);
    expect(recruitChance(s, 'gregorin')).toBeGreaterThan(recruitChance(s, 'brend')); // war 5 vs 8
    const before = recruitChance(s, 'brend');
    s.factions.illian.alive = false;
    expect(recruitChance(s, 'brend')).toBeGreaterThan(before);
    expect(recruitChance(s, 'morgase')).toBe(0); // not a captive
  });

  it('a recruited captive serves the captor; a refusal keeps them captive and ends the offer', () => {
    const s = newGame('andor', 8);
    handleBeatenLords(s, 'lugard', 'andor', null);
    rig(s, recruitChance(s, 'gregorin'), false);
    expect(recruitCaptive(s, 'gregorin')).toBe(false);
    expect(s.heroes.gregorin.captiveOf).toBe('andor');
    expect(recruitChance(s, 'gregorin')).toBe(0);

    const s2 = newGame('andor', 8);
    handleBeatenLords(s2, 'lugard', 'andor', null);
    rig(s2, recruitChance(s2, 'gregorin'));
    expect(recruitCaptive(s2, 'gregorin')).toBe(true);
    expect(s2.heroes.gregorin).toMatchObject({ owner: 'andor', location: 'caemlyn', captiveOf: null });
    expect(s2.pendingCaptives).toEqual([]);
  });

  it('release sends the captive home a little humbled, exile sends them away, ransom holds them', () => {
    const s = newGame('andor', 8);
    for (const p of ['lugard', 'haddon', 'eianrod']) handleBeatenLords(s, p, 'andor', null);
    releaseCaptive(s, 'gregorin');
    expect(s.heroes.gregorin).toMatchObject({ owner: 'illian', location: 'illian', war: 4, captiveOf: null });
    exileCaptive(s, 'rodrivar');
    expect(s.heroes.rodrivar).toMatchObject({ owner: 'neutral', location: null, captiveOf: null });
    holdForRansom(s, 'barthanes');
    expect(s.heroes.barthanes).toMatchObject({ captiveOf: 'andor', ransomSeasons: 0 });
    expect(s.pendingCaptives).toEqual([]);
    s.heroes.verin.war = 1;
    s.heroes.verin.captiveOf = 'andor';
    s.heroes.verin.owner = 'cairhien';
    releaseCaptive(s, 'verin');
    expect(s.heroes.verin.war).toBe(1); // war never drops below 1
  });

  it('the Shadow takes no captives, and only the player may hold a Shadow lord, to exile', () => {
    const s = newGame('andor', 8);
    handleBeatenLords(s, 'baerlon', 'shadow', null);
    expect(s.heroes.elayne).toMatchObject({ owner: 'neutral', location: null });
    handleBeatenLords(s, 'blightW', 'cairhien', null);
    expect(s.heroes.fade).toMatchObject({ owner: 'neutral', location: null });
    handleBeatenLords(s, 'blightE', 'andor', null);
    expect(s.heroes.baalzamon.captiveOf).toBe('andor');
    expect(recruitChance(s, 'baalzamon')).toBe(0);
  });

  it('a Shadow lord held captive vanishes when the Shadow falls, never to be recruited', () => {
    const s = newGame('andor', 8);
    s.provinces.blightW.owner = 'andor';
    s.provinces.shienar.owner = 'andor';
    s.provinces.shienar.troops = 250;
    s.provinces.blightE.troops = 1;
    const b = startMarch(s, 'shienar', 'blightE', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    autoBattle(s, b);
    resolveBattle(s, b);
    expect(s.factions.shadow.alive).toBe(false);
    expect(s.heroes.baalzamon).toMatchObject({ owner: 'neutral', location: null, captiveOf: null });
    expect(s.pendingCaptives ?? []).not.toContain('baalzamon');
  });

  it('an exiled Tower lord never comes back through a petition', () => {
    const s = newGame('andor', 8);
    Object.assign(s.heroes.moiraine, { owner: 'cairhien', location: 'cairhien' });
    handleBeatenLords(s, 'cairhien', 'andor', null);
    exileCaptive(s, 'moiraine');
    expect(petitionConclave(s, 'andor')).toMatchObject({ ok: true, heroId: 'lan' });
  });

  it('an AI captor tries once to win the captive over, else holds them for ransom', () => {
    for (const roll of [true, false]) {
      const s = newGame('andor', 8);
      rig(s, 0.55 - 0.05 * s.heroes.elayne.war, roll); // recruit chance for Elayne (war 3): 40%
      captorDecides(s, handleBeatenLords(s, 'baerlon', 'cairhien', null));
      const e = s.heroes.elayne;
      if (roll) expect(e).toMatchObject({ owner: 'cairhien', location: 'cairhien', captiveOf: null });
      else expect(e).toMatchObject({ owner: 'andor', captiveOf: 'cairhien', ransomSeasons: 0, location: 'cairhien' });
      expect(s.pendingCaptives ?? []).toEqual([]);
      expect(s.log.some((l) => l.includes('Your lord Elayne is taken captive'))).toBe(true);
    }
  });

  /** Tear holds Barthanes for ransom; Illian then storms the city of Tear. */
  function tearFalls(tearKeeps: string[]) {
    const s = newGame('andor', 8);
    rig(s, recruitChance(s, 'barthanes') || 0.45, false);
    handleBeatenLords(s, 'eianrod', 'tear', null);
    for (const p of ['haddon', 'godan']) if (!tearKeeps.includes(p)) s.provinces[p].owner = 'illian';
    s.provinces.maredo.troops = 250;
    s.provinces.tear.troops = 0;
    const b = startMarch(s, 'maredo', 'tear', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    autoBattle(s, b);
    resolveBattle(s, b);
    return s;
  }

  it('captives follow the court when the captor loses its capital', () => {
    const s = tearFalls(['haddon', 'godan']);
    expect(s.factions.tear.capital).toBe('godan');
    expect(s.heroes.barthanes).toMatchObject({ captiveOf: 'tear', location: 'godan' });
  });

  it('captives go home when their captor falls', () => {
    const s = tearFalls([]);
    expect(s.factions.tear.alive).toBe(false);
    expect(s.heroes.barthanes).toMatchObject({ captiveOf: null, owner: 'cairhien', location: 'cairhien', war: 5 });
  });

  it('an AI captor that ends a nation recruits its last lord at the fallen-nation odds', () => {
    const s = newGame('andor', 8);
    s.provinces.eianrod.owner = 'tear';
    s.provinces.cairhien.troops = 0;
    s.provinces.maredo.troops = 250;
    // Galldrian (war 4): 35% while Cairhien stands, 65% once it has fallen; this roll lands between
    const b = startMarch(s, 'maredo', 'cairhien', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    b.over = true;
    b.result = 'attacker';
    rigBetween(s, 0.35, 0.65);
    resolveBattle(s, b);
    expect(s.factions.cairhien.alive).toBe(false);
    expect(s.heroes.galldrian).toMatchObject({ owner: 'illian', captiveOf: null });
  });

  it('when a captive\'s nation falls, an AI captor that was refused tries again', () => {
    const s = newGame('andor', 8);
    rig(s, 0.99, false); // Barthanes refuses Tear at first
    captorDecides(s, handleBeatenLords(s, 'eianrod', 'tear', null));
    expect(s.heroes.barthanes).toMatchObject({ captiveOf: 'tear', recruitTried: true });
    s.provinces.eianrod.owner = 'tear';
    s.provinces.caemlyn.troops = 250;
    s.provinces.cairhien.troops = 0;
    const b = startMarch(s, 'caemlyn', 'cairhien', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    b.over = true;
    b.result = 'attacker';
    rigBetween(s, 0.3, 0.6); // 0.55 - 0.25 = 30% before, + 0.3 = 60% now
    resolveBattle(s, b);
    expect(s.factions.cairhien.alive).toBe(false);
    expect(s.heroes.barthanes).toMatchObject({ owner: 'tear', captiveOf: null });
  });

  it('a nation that takes the city where its lord is held sets them free', () => {
    const s = newGame('andor', 8);
    handleBeatenLords(s, 'baerlon', 'cairhien', null);
    s.heroes.elayne.owner = 'andor'; // whatever the recruit roll did
    s.heroes.elayne.captiveOf = 'cairhien';
    s.heroes.elayne.location = 'cairhien';
    s.provinces.caemlyn.troops = 250;
    s.provinces.cairhien.troops = 0;
    const b = startMarch(s, 'caemlyn', 'cairhien', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    autoBattle(s, b);
    resolveBattle(s, b);
    expect(s.heroes.elayne).toMatchObject({ owner: 'andor', captiveOf: null, location: 'cairhien' });
  });

  /** `who` holds `id` for ransom, taken from the province it stands in. */
  function held(id: string, who: 'andor' | 'cairhien') {
    const s = newGame('andor', 8);
    handleBeatenLords(s, s.heroes[id].location!, who, null);
    holdForRansom(s, id);
    return s;
  }

  it('an AI nation that can spare the price buys its lord back, and the gold goes to the captor', () => {
    const s = held('barthanes', 'andor');
    expect(ransomPrice(s.heroes.barthanes)).toBe(90); // 40 + 10 x war 5
    s.factions.cairhien.gold = 1000;
    const before = { andor: s.factions.andor.gold, cairhien: s.factions.cairhien.gold };
    advanceSeason(s);
    expect(s.heroes.barthanes).toMatchObject({ captiveOf: null, owner: 'cairhien', location: 'cairhien' });
    expect(s.factions.cairhien.gold).toBeLessThan(before.cairhien); // paid 90, earned a season's income
    expect(s.factions.andor.gold - before.andor).toBeGreaterThanOrEqual(90);
  });

  it('an AI nation pays only when it holds the price plus 50', () => {
    const probe = held('barthanes', 'andor');
    probe.factions.cairhien.gold = 0;
    advanceSeason(probe);
    expect(probe.heroes.barthanes).toMatchObject({ captiveOf: 'andor', ransomSeasons: 1 });
    const income = probe.factions.cairhien.gold;
    for (const [extra, paid] of [[49, false], [50, true]] as const) {
      const s = held('barthanes', 'andor');
      s.factions.cairhien.gold = 90 + extra - income;
      advanceSeason(s);
      expect(s.heroes.barthanes.captiveOf === null).toBe(paid);
    }
  });

  it('the player is offered their captive lord each season and may pay', () => {
    const s = held('elayne', 'cairhien');
    advanceSeason(s);
    expect(s.ransomOffers).toEqual(['elayne']);
    const price = ransomPrice(s.heroes.elayne); // 70
    s.factions.andor.gold = price - 1;
    expect(payRansom(s, 'elayne').ok).toBe(false);
    s.factions.andor.gold = price;
    const cairhien = s.factions.cairhien.gold;
    expect(payRansom(s, 'elayne').ok).toBe(true);
    expect(s.factions.andor.gold).toBe(0);
    expect(s.factions.cairhien.gold).toBe(cairhien + price);
    expect(s.heroes.elayne).toMatchObject({ captiveOf: null, owner: 'andor', location: 'caemlyn' });
    expect(payRansom(s, 'elayne').ok).toBe(false); // the offer is gone
  });

  it('a refused offer cannot be paid until next season, when it comes again', () => {
    const s = held('elayne', 'cairhien');
    advanceSeason(s);
    s.factions.andor.gold = 1000;
    refuseRansom(s, 'elayne');
    expect(payRansom(s, 'elayne').ok).toBe(false);
    advanceSeason(s);
    expect(s.ransomOffers).toEqual(['elayne']);
  });

  it('a lord freed another way is no longer on offer', () => {
    const s = held('elayne', 'cairhien');
    advanceSeason(s);
    expect(s.ransomOffers).toEqual(['elayne']);
    s.provinces.caemlyn.troops = 250;
    s.provinces.cairhien.troops = 0;
    const b = startMarch(s, 'caemlyn', 'cairhien', 250, null);
    if (!isBattle(b)) throw new Error('expected battle');
    autoBattle(s, b);
    resolveBattle(s, b);
    expect(s.heroes.elayne.captiveOf).toBeNull();
    expect(s.ransomOffers).toEqual([]);
  });

  it('after four unpaid seasons the lord goes home, or into exile if their nation has fallen', () => {
    const s = held('elayne', 'cairhien');
    s.factions.cairhien.alive = true;
    const s2 = held('barthanes', 'andor');
    s2.factions.cairhien.alive = false;
    for (let i = 0; i < 4; i++) (advanceSeason(s), advanceSeason(s2));
    expect(s.heroes.elayne.captiveOf).toBe('cairhien');
    expect(s.ransomOffers).toEqual(['elayne']);
    expect(s2.heroes.barthanes.captiveOf).toBe('andor'); // a fallen nation pays nothing
    advanceSeason(s);
    advanceSeason(s2);
    expect(s.heroes.elayne).toMatchObject({ captiveOf: null, location: 'caemlyn' });
    expect(s.ransomOffers).toEqual([]);
    expect(s2.heroes.barthanes).toMatchObject({ captiveOf: null, owner: 'neutral', location: null });
  });
});

describe('diplomacy and the Pattern', () => {
  it('a truce blocks attacks', () => {
    const s = newGame('andor', 2);
    const r = proposeTruce(s, 'andor', 'cairhien', 60);
    expect(r.ok && r.accepted).toBe(true);
    const m = startMarch(s, 'whitebridge', 'lugard', 10, null);
    expect(isBattle(m)).toBe(true); // Illian is still fair game
    const blocked = startMarch(newGameWithTruce(), 'caemlyn', 'cairhien', 10, null);
    expect(isBattle(blocked)).toBe(false);
  });

  it('the White Tower sends Aes Sedai for gold', () => {
    const s = newGame('cairhien', 2);
    const r = petitionConclave(s, 'cairhien');
    expect(r.ok).toBe(true);
    expect(s.heroes.moiraine.owner).toBe('cairhien');
    expect(petitionConclave(newGame('amadicia', 2), 'amadicia').ok).toBe(false);
  });

  it('envoys can sway an enemy lord: the capital acts, the gold is spent, the lord rides to the capital', () => {
    for (const joins of [true, false]) {
      const s = newGame('andor', 2);
      const chance = swayChance(s, 'andor', 'barthanes');
      s.rngState = 1;
      while ((rand({ ...s }) < chance) !== joins) s.rngState += 1;
      const gold = s.factions.andor.gold;
      const r = swayLord(s, 'andor', 'barthanes');
      expect(r).toEqual({ ok: true, joined: joins });
      expect(s.factions.andor.gold).toBe(gold - 50);
      expect(s.provinces.caemlyn.acted).toBe(true);
      expect(s.heroes.barthanes).toMatchObject(joins ? { owner: 'andor', location: 'caemlyn' } : { owner: 'cairhien', location: 'eianrod' });
      expect(s.provinces.eianrod.owner).toBe('cairhien'); // the lord comes alone
      expect(s.log.at(-1)).toMatch(joins ? /rides to Caemlyn/ : /turns away/);
      expect(swayLord(s, 'andor', 'gregorin').ok).toBe(false); // the capital has acted
    }
  });

  it('a lord is easier to sway for a stronger nation and harder for a great warrior', () => {
    const s = newGame('andor', 2);
    const veteran = swayChance(s, 'andor', 'rodrivar');
    s.heroes.rodrivar.war = 3;
    expect(swayChance(s, 'andor', 'rodrivar')).toBeGreaterThan(veteran);
    const before = swayChance(s, 'andor', 'barthanes');
    s.provinces.caemlyn.troops += strength(s, 'cairhien');
    expect(swayChance(s, 'andor', 'barthanes')).toBeGreaterThan(before);
  });

  it('Shadow lords, ta\'veren, captives, rulers, truce partners\' lords and your own lords cannot be swayed', () => {
    const s = newGame('cairhien', 2);
    for (let i = 0; i < 4; i++) advanceSeason(s); // Perrin appears for Andor
    expect(s.heroes.perrin.owner).toBe('andor');
    expect(swayChance(s, 'cairhien', 'perrin')).toBe(0);
    expect(swayChance(s, 'cairhien', 'fade')).toBe(0);
    expect(swayChance(s, 'cairhien', 'galldrian')).toBe(0);
    handleBeatenLords(s, 'lugard', 'andor', null);
    expect(swayChance(s, 'cairhien', 'gregorin')).toBe(0);
    expect(swayLord(s, 'cairhien', 'fade').ok).toBe(false);
    expect(s.provinces.cairhien.acted).toBe(false);
    expect(swayChance(s, 'cairhien', 'morgase')).toBe(0); // a ruler never leaves her throne
    expect(swayChance(s, 'cairhien', 'nobody')).toBe(0);
    expect(swayChance(s, 'cairhien', 'rodrivar')).toBeGreaterThan(0);
    s.truces['cairhien|tear'] = 4;
    expect(swayChance(s, 'cairhien', 'rodrivar')).toBe(0); // not while a truce holds
    s.factions.cairhien.gold = 10;
    expect(swayLord(s, 'cairhien', 'bryne')).toEqual({ ok: false, reason: 'Not enough gold.' });
  });

  it("ta'veren appear in the Two Rivers each spring", () => {
    const s = newGame('andor', 2);
    for (let i = 0; i < 4; i++) advanceSeason(s);
    expect(s.year).toBe(999);
    expect(s.heroes.perrin.owner).toBe('andor');
    expect(s.heroes.perrin.location).toBe('twoRivers');
  });
});

describe('turn order', () => {
  type State = ReturnType<typeof newGame>;
  /** Only the player's Caemlyn is left to Andor, and Cairhien is about to march on it. */
  function lastStand() {
    const s = newGame('andor', 11);
    s.seasonIndex = 2;
    for (const p of Object.values(s.provinces)) if (p.owner === 'andor' && p.id !== 'caemlyn') p.owner = 'cairhien';
    s.provinces.cairhien.troops = 250;
    s.provinces.caemlyn.troops = 5;
    s.provinces.maredo.troops = 250; // so Caemlyn is Cairhien's softest neighbor
    s.turnQueue = ['cairhien'];
    return s;
  }
  /** Nothing is left to do this season. */
  function seasonOver(s: State) {
    for (const p of Object.values(s.provinces)) p.acted = true;
    return s;
  }

  it('gives every ruled province one turn a season and skips ones that already acted', () => {
    const s = newGame('andor', 9);
    const ruled = Object.values(s.provinces).filter((p) => p.owner !== 'neutral').map((p) => p.id);
    s.provinces.caemlyn.acted = true;
    const seen: string[] = [];
    for (let n = step(s); n.kind !== 'report'; n = step(s)) {
      if (n.kind === 'aiTurn') seen.push(n.event.province);
      if (n.kind === 'order') seen.push(n.province);
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(ruled).toEqual(expect.arrayContaining(seen));
    expect(seen).not.toContain('caemlyn');
    expect(seen.length).toBeGreaterThan(10);
  });

  it('waits on the player\'s province until it has acted', () => {
    const s = newGame('andor', 9);
    s.turnQueue = ['caemlyn', 'baerlon'];
    expect(next(s)).toEqual({ kind: 'order', province: 'caemlyn' });
    expect(next(s)).toEqual({ kind: 'order', province: 'caemlyn' });
    expect(turnsLeft(s)).toBe(2);
    recruit(s, 'caemlyn');
    expect(turnsLeft(s)).toBe(1);
    expect(next(s)).toEqual({ kind: 'order', province: 'baerlon' });
    pass(s, 'baerlon');
    expect(next(s).kind).toBe('report');
  });

  it('shows an AI march on the player, then waits for the defense', () => {
    const s = lastStand();
    expect(next(s)).toMatchObject({ kind: 'aiTurn', event: { pending: true, target: 'caemlyn' } });
    expect(next(s)).toEqual({ kind: 'defense', battle: s.pendingDefense });
    defendWithCaptains(s);
    expect(next(s).kind).not.toBe('defense');
  });

  it('the game is over when the player loses their last province', () => {
    const s = lastStand();
    next(s);
    yieldProvince(s, s.pendingDefense!);
    expect(next(s)).toMatchObject({ kind: 'over', winner: null, report: { attacks: 1 } });
    expect(next(s).kind).toBe('over');
  });

  it('the game is over when an AI nation wins on its own turn', () => {
    const s = newGame('andor', 11);
    for (const c of ['caemlyn', 'cairhien', 'illian', 'amador', 'haddon']) s.provinces[c].owner = 'illian';
    s.factions.andor.capital = 'baerlon';
    Object.assign(s.provinces.tear, { troops: 1, defense: 0 });
    s.provinces.haddon.troops = 250;
    s.provinces.godan.troops = 250;
    s.turnQueue = ['haddon'];
    expect(next(s)).toMatchObject({ kind: 'aiTurn', event: { target: 'tear' } });
    expect(next(s)).toMatchObject({ kind: 'over', winner: 'illian' });
  });

  it('reports the season\'s events even when the chronicle is full, until dismissed', () => {
    const s = seasonOver(newGame('andor', 11));
    while (s.log.length < 200) s.log.push('old news');
    s.provinces.lugard.loyalty = 5;
    const n = next(s);
    if (n.kind !== 'report') throw new Error('expected a report');
    expect(n.report.lines).toEqual([expect.stringContaining('Lugard rises against Illian')]);
    expect(next(s)).toEqual(n);
    dismissReport(s);
    expect(next(s).kind).not.toBe('report');
    expect(s.seasonLines!.join()).not.toContain('Lugard rises');
  });

  it('a ransom paid while the report is open joins it', () => {
    const s = newGame('andor', 8);
    handleBeatenLords(s, 'baerlon', 'cairhien', null);
    holdForRansom(s, 'elayne');
    s.factions.andor.gold = 1000;
    expect(next(seasonOver(s)).kind).toBe('report');
    payRansom(s, 'elayne');
    expect(next(s)).toMatchObject({ kind: 'report', report: { lines: expect.arrayContaining([expect.stringContaining('to ransom Elayne')]) } });
  });

  it('saving and reloading at every step changes nothing', () => {
    const play = (reload: boolean) => {
      let s = newGame('andor', 3);
      for (let i = 0; i < 400; i++) {
        step(s);
        if (reload) s = JSON.parse(JSON.stringify(s));
      }
      return JSON.parse(JSON.stringify(s));
    };
    expect(play(true)).toEqual(play(false));
  });

  it('describes what each AI province did', () => {
    const s = newGame('andor', 4);
    const ev = aiProvinceTurn(s, 'tear');
    expect(ev.province).toBe('tear');
    expect(ev.text).toMatch(/Tear/);
  });
});

describe('simulation', () => {
  it('runs 60 seasons of AI vs AI without breaking invariants', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = newGame('andor', seed);
      for (let i = 0; i < 60 && !s.winner; i++) {
        playSeason(s);
        for (const p of Object.values(s.provinces)) {
          expect(p.troops).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(p.troops)).toBe(true);
        }
        for (const f of Object.values(s.factions)) expect(f.gold).toBeGreaterThanOrEqual(0);
        for (const h of Object.values(s.heroes)) {
          if (h.location) expect(s.provinces[h.location].owner).toBe(h.captiveOf ?? h.owner);
          if (h.captiveOf) expect(h.location).toBe(s.factions[h.captiveOf].capital);
        }
      }
    }
  });
});

/** Play to the end of the season, the AI answering for the player too. */
function playSeason(s: ReturnType<typeof newGame>) {
  while (!s.winner && step(s).kind !== 'report');
}

function newGameWithTruce() {
  const s = newGame('andor', 2);
  proposeTruce(s, 'andor', 'cairhien', 60);
  s.provinces.caemlyn.acted = false;
  return s;
}
