import {
  COSTS,
  autoBattle,
  bestHero,
  canAct,
  develop,
  feast,
  fortify,
  isBattle,
  isHostile,
  burstReady,
  neighbors,
  petitionConclave,
  rand,
  recruit,
  resolveBattle,
  startMarch,
  transfer,
} from './rules';
import { CONCLAVE, MENACE, START_YEAR, TEXT } from './setting';
import type { BattleState, FactionId, GameState, Owner, Province } from './types';

/** Rough fighting value of a garrison, counting its commander and walls. */
function garrisonValue(s: GameState, p: Province, defending: boolean): number {
  const h = bestHero(s, p.id);
  // a lord resting after a burst fights on their war rating alone
  const heroMult = 1 + (h?.war ?? 2) * 0.06 + (h && burstReady(s, h) ? 0.25 : 0);
  return p.troops * heroMult * (defending ? 1 + 0.15 * p.defense : 1);
}

/** What one province did on its turn, for the on-screen feed. */
export interface TurnEvent {
  province: string;
  owner: Owner;
  kind: 'attack' | 'move' | 'recruit' | 'develop' | 'fortify' | 'feast' | 'petition' | 'rest';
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
  const lead = hero ? `${hero.name} leads ${sent}` : `${sent} ${b.attacker.owner === MENACE ? TEXT.menaceTroops : 'soldiers'}`;
  const from = s.provinces[b.from].name;
  const to = s.provinces[b.to].name;
  if (!b.over) return `${lead} from ${from} against ${to}!`;
  const outcome = b.result === 'attacker' ? (b.round === 0 ? 'and takes it unopposed.' : `and takes it!`) : b.result === 'retreat' ? 'but falls back.' : 'and is thrown back.';
  return `${lead} from ${from} against ${to}, ${outcome}`;
}

/**
 * One province takes its turn as the AI would play it. A march on the player's province is
 * declared but not fought: it waits in `s.pendingDefense` for the player's answer.
 */
export function aiProvinceTurn(s: GameState, id: string): TurnEvent {
  const p = s.provinces[id];
  const who = p.owner as FactionId;
  const ev = (kind: TurnEvent['kind'], text: string, extra: Partial<TurnEvent> = {}): TurnEvent => ({ province: id, owner: who, kind, text, ...extra });
  if (!canAct(s, id, who)) return ev('rest', `${p.name} waits.`);

  const reckless = who === MENACE ? 0.95 : 1.5;
  // the first two seasons are a grace period: nobody marches on the player yet
  const grace = s.year === START_YEAR && s.seasonIndex < 2;
  const gold = s.factions[who].gold;

  // Capital diplomacy: sometimes petition the conclave.
  if (who !== MENACE && s.factions[who].capital === id && gold > 180 && rand(s) < 0.25) {
    const r = petitionConclave(s, who);
    if (r.ok && r.heroId) return ev('petition', TEXT.conclaveArrives(s.heroes[r.heroId].name, p.name));
  }

  const hostile = neighbors(id)
    .map((n) => s.provinces[n])
    .filter((n) => isHostile(s, who, n.owner));

  // 1. Attack the softest neighbor we clearly outmatch.
  const mine = garrisonValue(s, p, false);
  const targets = hostile
    .filter((t) => !(grace && t.owner === s.player))
    .filter((t) => !(t.id === CONCLAVE.seat && t.owner === 'neutral' && who !== MENACE && mine < 200))
    .map((t) => ({ t, ratio: (mine * 0.8) / Math.max(1, garrisonValue(s, t, true)) }))
    .filter(({ ratio }) => ratio >= reckless)
    .sort((a, b) => b.ratio - a.ratio);
  if (targets.length && p.troops >= 20) {
    const target = targets[0].t;
    const hero = bestHero(s, id);
    const sent = Math.floor(p.troops * 0.8);
    const res = startMarch(s, id, target.id, sent, hero?.id ?? null);
    if (isBattle(res)) {
      if (target.owner === s.player) {
        s.pendingDefense = res;
        return ev('attack', attackText(s, res), { target: target.id, battle: res, pending: true });
      }
      autoBattle(s, res);
      resolveBattle(s, res);
      return ev('attack', attackText(s, res), { target: target.id, battle: res });
    }
  }

  // 2. Interior provinces push troops to the front (the menace does nothing else).
  if (!hostile.length && p.troops > 30) {
    const front = pushToFront(s, who, p);
    if (front) return ev('move', `${p.name} sends troops to ${s.provinces[front].name}.`, { target: front });
  }
  if (who === MENACE) return ev('rest', TEXT.menaceRests(p.name));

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
