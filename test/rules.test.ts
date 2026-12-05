import { describe, expect, it } from 'vitest';
import { ADJ, newGame } from '../src/data';
import { aiProvinceTurn, aiTakeTurn, endSeason, nextActor, startSeason } from '../src/ai';
import {
  advanceSeason,
  autoBattle,
  battleRound,
  bestHero,
  canWeave,
  defendWithCaptains,
  fallBack,
  fallBackGain,
  fallBackTargets,
  finishDefense,
  isBattle,
  isResting,
  seasonNumber,
  playRound,
  petitionTower,
  proposeTruce,
  recruit,
  resolveBattle,
  startMarch,
  yieldProvince,
} from '../src/rules';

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
    expect(canWeave(s, b.attacker, b.defender)).toBe(true);
    battleRound(s, b, 'weave', 'hold');
    expect(b.attacker.weaveUsed).toBe(true);
    expect(canWeave(s, b.attacker, b.defender)).toBe(false);

    const s2 = newGame('andor', 5);
    s2.heroes.elayne.location = 'twoRivers';
    const b2 = startMarch(s2, 'twoRivers', 'jehannah', 20, 'elayne');
    if (!isBattle(b2)) throw new Error('expected battle');
    expect(b2.defender.heroId).toBe('asunawa');
    expect(canWeave(s2, b2.attacker, b2.defender)).toBe(false);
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
    battleRound(s, b, 'weave', 'hold');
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
    battleRound(s, b, 'retreat', 'weave');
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
    expect(canWeave(s, b.attacker, b.defender)).toBe(false);
  });

  it('a save from before rest periods counts every lord as rested', () => {
    const s = wove('attacker');
    const old = JSON.parse(JSON.stringify(s));
    for (const h of Object.values(old.heroes) as { restUntil?: number }[]) delete h.restUntil;
    expect(Object.values(old.heroes).some((h) => isResting(old, h as never))).toBe(false);
    const before = seasonNumber(old);
    endSeason(old); // the game carries on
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
    const ev = aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true });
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

  it('without the hold, an AI march on the player resolves on the spot', () => {
    const s = underAttack();
    const ev = aiProvinceTurn(s, 'cairhien');
    expect(ev.pending).toBeUndefined();
    expect(s.pendingDefense).toBeUndefined();
    expect(ev.battle!.over).toBe(true);
  });

  it('letting the captains decide fights it out and applies it', () => {
    const s = underAttack();
    aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true });
    const b = defendWithCaptains(s)!;
    expect(b.over).toBe(true);
    expect(s.pendingDefense).toBeUndefined();
    expect(s.provinces.caemlyn.owner).toBe('cairhien');
  });

  it('when the player defends, their stance is the defender\'s', () => {
    const s = underAttack();
    aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true });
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
    const b = aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true }).battle!;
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
    const b = aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true }).battle!;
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
    const b = aiProvinceTurn(s, 'cairhien', { holdPlayerDefense: true }).battle!;
    expect(yieldProvince(s, b).ok).toBe(true);
    expect(s.provinces.caemlyn).toMatchObject({ owner: 'cairhien', troops: b.attacker.troops });
    expect(s.provinces.whitebridge.troops).toBe(30); // nobody escapes to the neighbor
    expect(s.pendingDefense).toBeUndefined();
    expect(yieldProvince(s, b).ok).toBe(false); // it is over
    const morgase = s.heroes.morgase;
    // no fall back after a lost battle: fealty to the captor in Caemlyn, or exile
    expect([['cairhien', 'caemlyn'], ['neutral', null]]).toContainEqual([morgase.owner, morgase.location]);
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
    const r = petitionTower(s, 'cairhien');
    expect(r.ok).toBe(true);
    expect(s.heroes.moiraine.owner).toBe('cairhien');
    expect(petitionTower(newGame('amadicia', 2), 'amadicia').ok).toBe(false);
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
  it('shuffles every ruled province once per season and skips ones that already acted', () => {
    const s = newGame('andor', 9);
    startSeason(s);
    const ruled = Object.values(s.provinces).filter((p) => p.owner !== 'neutral').map((p) => p.id).sort();
    expect([...s.turnQueue!].sort()).toEqual(ruled);
    s.provinces.caemlyn.acted = true;
    const seen: string[] = [];
    for (let id = nextActor(s); id; id = nextActor(s)) {
      seen.push(id);
      if (s.provinces[id].owner !== 'andor') aiProvinceTurn(s, id);
      else s.provinces[id].acted = true;
    }
    expect(seen).not.toContain('caemlyn');
    expect(seen.length).toBeGreaterThan(10);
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
        aiTakeTurn(s, 'andor'); // let the AI drive the player's side too
        endSeason(s);
        for (const p of Object.values(s.provinces)) {
          expect(p.troops).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(p.troops)).toBe(true);
        }
        for (const f of Object.values(s.factions)) expect(f.gold).toBeGreaterThanOrEqual(0);
        for (const h of Object.values(s.heroes)) {
          if (h.location) expect(s.provinces[h.location].owner).toBe(h.owner);
        }
      }
    }
  });
});

function newGameWithTruce() {
  const s = newGame('andor', 2);
  proposeTruce(s, 'andor', 'cairhien', 60);
  s.provinces.caemlyn.acted = false;
  return s;
}
