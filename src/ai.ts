import {
  COSTS,
  advanceSeason,
  autoBattle,
  bestHero,
  canAct,
  develop,
  feast,
  fortify,
  isBattle,
  isHostile,
  neighbors,
  petitionTower,
  provincesOf,
  rand,
  recruit,
  resolveBattle,
  startMarch,
  transfer,
} from './rules';
import type { BattleState, FactionId, GameState, Province } from './types';

/** Rough fighting value of a garrison, counting its commander and walls. */
function garrisonValue(s: GameState, p: Province, defending: boolean): number {
  const h = bestHero(s, p.id);
  const heroMult = 1 + (h?.war ?? 2) * 0.06 + (h && h.power >= 5 ? 0.25 : 0);
  return p.troops * heroMult * (defending ? 1 + 0.15 * p.defense : 1);
}

function shuffle<T>(s: GameState, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * One AI faction takes its season. Returns the battles it fought so the UI can report
 * the ones that touched the player.
 */
export function aiTakeTurn(s: GameState, who: FactionId): BattleState[] {
  const battles: BattleState[] = [];
  const reckless = who === 'shadow' ? 0.95 : 1.5;
  // the first two seasons are a grace period: nobody marches on the player yet
  const grace = s.year === 998 && s.seasonIndex < 2;

  // Capital diplomacy: sometimes court the White Tower.
  const cap = s.factions[who].capital;
  if (who !== 'shadow' && s.factions[who].gold > 180 && rand(s) < 0.25 && canAct(s, cap, who)) {
    petitionTower(s, who);
  }

  for (const p of shuffle(s, provincesOf(s, who))) {
    if (!canAct(s, p.id, who) || s.winner) continue;
    const hostile = neighbors(p.id)
      .map((n) => s.provinces[n])
      .filter((n) => isHostile(s, who, n.owner));

    // 1. Attack the softest neighbor we clearly outmatch.
    const mine = garrisonValue(s, p, false);
    const targets = hostile
      .filter((t) => !(grace && t.owner === s.player))
      .filter((t) => !(t.id === 'tarValon' && t.owner === 'neutral' && who !== 'shadow' && mine < 200))
      .map((t) => ({ t, ratio: (mine * 0.8) / Math.max(1, garrisonValue(s, t, true)) }))
      .filter(({ ratio }) => ratio >= reckless)
      .sort((a, b) => b.ratio - a.ratio);
    if (targets.length && p.troops >= 20) {
      const hero = bestHero(s, p.id);
      const res = startMarch(s, p.id, targets[0].t.id, Math.floor(p.troops * 0.8), hero?.id ?? null);
      if (isBattle(res)) {
        autoBattle(s, res);
        resolveBattle(s, res);
        battles.push(res);
      }
      continue;
    }
    if (who === 'shadow') {
      // the horde does not hold back: interior packs flow to the front
      if (!hostile.length && p.troops > 30) pushToFront(s, who, p);
      continue;
    }

    const gold = s.factions[who].gold;
    const threat = hostile.reduce((m, t) => Math.max(m, t.owner === 'neutral' ? 0 : t.troops), 0);

    // 2. Keep the peace at home.
    if (p.loyalty < 35 && gold >= COSTS.feast) {
      feast(s, p.id);
      continue;
    }
    // 3. Shore up a threatened border.
    if (threat > p.troops && gold >= COSTS.recruit) {
      if (p.defense < 2 && gold >= COSTS.fortify && rand(s) < 0.35) fortify(s, p.id);
      else recruit(s, p.id);
      continue;
    }
    // 4. Interior provinces push troops to the front.
    if (!hostile.length && p.troops > 30 && pushToFront(s, who, p)) continue;
    // 5. Grow.
    if (gold >= COSTS.develop + 40 && p.wealth < 12 && rand(s) < 0.45) develop(s, p.id);
    else if (gold >= COSTS.recruit) recruit(s, p.id);
  }
  return battles;
}

function pushToFront(s: GameState, who: FactionId, p: Province): boolean {
  const front = neighbors(p.id)
    .map((n) => s.provinces[n])
    .filter((n) => n.owner === who && neighbors(n.id).some((m) => isHostile(s, who, s.provinces[m].owner)))
    .sort((a, b) => a.troops - b.troops);
  if (!front.length) return false;
  return transfer(s, p.id, front[0].id, Math.floor(p.troops * 0.7), null).ok;
}

/** Player pressed End Season: everyone else moves, then the calendar advances. */
export function endSeason(s: GameState): BattleState[] {
  const order: FactionId[] = ['shadow', 'andor', 'cairhien', 'tear', 'illian', 'amadicia'];
  const battles: BattleState[] = [];
  for (const f of order) {
    if (f === s.player || !s.factions[f].alive || s.winner) continue;
    battles.push(...aiTakeTurn(s, f));
  }
  if (!s.winner) advanceSeason(s);
  return battles;
}
