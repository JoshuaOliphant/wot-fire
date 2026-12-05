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
  isResting,
  neighbors,
  petitionTower,
  provincesOf,
  rand,
  recruit,
  resolveBattle,
  startMarch,
  transfer,
} from './rules';
import type { BattleState, FactionId, GameState, Owner, Province } from './types';

/** Rough fighting value of a garrison, counting its commander and walls. */
function garrisonValue(s: GameState, p: Province, defending: boolean): number {
  const h = bestHero(s, p.id);
  // a channeler resting after a Weave fights on their war rating alone
  const heroMult = 1 + (h?.war ?? 2) * 0.06 + (h && h.power >= 5 && !isResting(s, h) ? 0.25 : 0);
  return p.troops * heroMult * (defending ? 1 + 0.15 * p.defense : 1);
}

export function shuffle<T>(s: GameState, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** What one province did on its turn, for the on-screen feed. */
export interface TurnEvent {
  province: string;
  owner: Owner;
  kind: 'attack' | 'move' | 'recruit' | 'develop' | 'fortify' | 'feast' | 'tower' | 'rest';
  text: string;
  target?: string;
  battle?: BattleState;
  /** The battle was declared against the player and waits in `GameState.pendingDefense`. */
  pending?: boolean;
}

/** How an attack went, for the feed: "Elayne leads 40 from Baerlon against Caralain, and takes it!" */
export function attackText(s: GameState, b: BattleState): string {
  const sent = b.sent;
  const hero = b.attacker.heroId ? s.heroes[b.attacker.heroId] : null;
  const lead = hero ? `${hero.name} leads ${sent}` : `${sent} ${b.attacker.owner === 'shadow' ? 'Trollocs' : 'soldiers'}`;
  const from = s.provinces[b.from].name;
  const to = s.provinces[b.to].name;
  if (!b.over) return `${lead} from ${from} against ${to}!`;
  const outcome = b.result === 'attacker' ? (b.round === 0 ? 'and takes it unopposed.' : `and takes it!`) : b.result === 'retreat' ? 'but falls back.' : 'and is thrown back.';
  return `${lead} from ${from} against ${to}, ${outcome}`;
}

/**
 * One AI-held province takes its turn. With `holdPlayerDefense`, a march on the player's
 * province is declared but not fought: it waits in `s.pendingDefense` for the player's answer.
 */
export function aiProvinceTurn(s: GameState, id: string, opts: { holdPlayerDefense?: boolean } = {}): TurnEvent {
  const p = s.provinces[id];
  const who = p.owner as FactionId;
  const ev = (kind: TurnEvent['kind'], text: string, extra: Partial<TurnEvent> = {}): TurnEvent => ({ province: id, owner: who, kind, text, ...extra });
  if (!canAct(s, id, who)) return ev('rest', `${p.name} waits.`);

  const reckless = who === 'shadow' ? 0.95 : 1.5;
  // the first two seasons are a grace period: nobody marches on the player yet
  const grace = s.year === 998 && s.seasonIndex < 2;
  const gold = s.factions[who].gold;

  // Capital diplomacy: sometimes court the White Tower.
  if (who !== 'shadow' && s.factions[who].capital === id && gold > 180 && rand(s) < 0.25) {
    const r = petitionTower(s, who);
    if (r.ok && r.heroId) return ev('tower', `${s.heroes[r.heroId].name} of the White Tower arrives in ${p.name}.`);
  }

  const hostile = neighbors(id)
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
    const target = targets[0].t;
    const hero = bestHero(s, id);
    const sent = Math.floor(p.troops * 0.8);
    const res = startMarch(s, id, target.id, sent, hero?.id ?? null);
    if (isBattle(res)) {
      if (opts.holdPlayerDefense && target.owner === s.player) {
        s.pendingDefense = res;
        return ev('attack', attackText(s, res), { target: target.id, battle: res, pending: true });
      }
      autoBattle(s, res);
      resolveBattle(s, res);
      return ev('attack', attackText(s, res), { target: target.id, battle: res });
    }
  }

  // 2. Interior provinces push troops to the front (the Shadow does nothing else).
  if (!hostile.length && p.troops > 30) {
    const front = pushToFront(s, who, p);
    if (front) return ev('move', `${p.name} sends troops to ${s.provinces[front].name}.`, { target: front });
  }
  if (who === 'shadow') return ev('rest', `Trollocs mass in ${p.name}.`);

  const threat = hostile.reduce((m, t) => Math.max(m, t.owner === 'neutral' ? 0 : t.troops), 0);

  // 3. Keep the peace at home.
  if (p.loyalty < 35 && gold >= COSTS.feast && feast(s, id).ok) return ev('feast', `${p.name} holds a feast for its people.`);
  // 4. Shore up a threatened border.
  if (threat > p.troops && gold >= COSTS.recruit) {
    if (p.defense < 2 && gold >= COSTS.fortify && rand(s) < 0.35 && fortify(s, id).ok) return ev('fortify', `${p.name} raises its walls.`);
    const before = p.troops;
    if (recruit(s, id).ok) return ev('recruit', `${p.name} calls up ${p.troops - before} men.`);
  }
  // 5. Grow.
  if (gold >= COSTS.develop + 40 && p.wealth < 12 && rand(s) < 0.45 && develop(s, id).ok) return ev('develop', `${p.name} clears new fields.`);
  if (gold >= COSTS.recruit) {
    const before = p.troops;
    if (recruit(s, id).ok) return ev('recruit', `${p.name} calls up ${p.troops - before} men.`);
  }
  p.acted = true;
  return ev('rest', `${p.name} rests.`);
}

function pushToFront(s: GameState, who: FactionId, p: Province): string | null {
  const front = neighbors(p.id)
    .map((n) => s.provinces[n])
    .filter((n) => n.owner === who && neighbors(n.id).some((m) => isHostile(s, who, s.provinces[m].owner)))
    .sort((a, b) => a.troops - b.troops);
  if (!front.length) return null;
  return transfer(s, p.id, front[0].id, Math.floor(p.troops * 0.7), null).ok ? front[0].id : null;
}

// ---------- the season's turn order ----------

/** Shuffle every ruled province into this season's turn order. */
export function startSeason(s: GameState) {
  s.turnQueue = shuffle(
    s,
    Object.values(s.provinces)
      .filter((p) => p.owner !== 'neutral')
      .map((p) => p.id),
  );
}

/**
 * The next province whose turn it is, or null when the season is over. Provinces that
 * changed hands this season (and so already "acted") or fell to rebels are skipped.
 */
export function nextActor(s: GameState): string | null {
  if (!s.turnQueue) startSeason(s);
  while (s.turnQueue!.length) {
    const id = s.turnQueue!.shift()!;
    const p = s.provinces[id];
    if (p.owner !== 'neutral' && !p.acted && s.factions[p.owner].alive) return id;
  }
  return null;
}

/** Close the season and shuffle the next one. */
export function finishSeason(s: GameState) {
  if (!s.winner) advanceSeason(s);
  startSeason(s);
}

/** Every AI province of one faction takes its turn (used by tests and simulations). */
export function aiTakeTurn(s: GameState, who: FactionId): TurnEvent[] {
  return shuffle(s, provincesOf(s, who))
    .filter((p) => !s.winner && canAct(s, p.id, who))
    .map((p) => aiProvinceTurn(s, p.id));
}

/**
 * Run the rest of the season with the AI on every non-player province, then advance.
 * The UI runs the same queue one step at a time instead.
 */
export function endSeason(s: GameState): TurnEvent[] {
  const events: TurnEvent[] = [];
  for (let id = nextActor(s); id && !s.winner; id = nextActor(s)) {
    if (s.provinces[id].owner !== s.player) events.push(aiProvinceTurn(s, id));
  }
  finishSeason(s);
  return events;
}
