import { describe, expect, it } from 'vitest';
import { ADJ, newGame } from '../src/data';
import { aiProvinceTurn, aiTakeTurn, endSeason, nextActor, startSeason } from '../src/ai';
import {
  advanceSeason,
  autoBattle,
  battleRound,
  canWeave,
  defendWithCaptains,
  finishDefense,
  isBattle,
  playRound,
  petitionTower,
  proposeTruce,
  recruit,
  resolveBattle,
  startMarch,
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

describe('defense', () => {
  /** Cairhien, overwhelming, borders the player's nearly empty Caemlyn after the grace seasons. */
  function underAttack(seed = 11) {
    const s = newGame('andor', seed);
    s.seasonIndex = 2;
    s.provinces.cairhien.troops = 250;
    s.provinces.caemlyn.troops = 5;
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
