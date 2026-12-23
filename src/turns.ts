import { aiProvinceTurn, type TurnEvent } from './ai';
import { advanceSeason, playerLost, rand } from './rules';
import type { BattleState, FactionId, GameState } from './types';

/** What happened since the last report: chronicle lines, and how often the player was attacked. */
export interface SeasonReport {
  lines: string[];
  attacks: number;
}

/**
 * What the game does or waits for next. An `aiTurn` has already been played. Everything else is a
 * question, and `next` repeats it until it is answered: an order given (or `pass`), the defense or
 * the captive decided, the report dismissed. `over` is final; no winner means the player fell.
 */
export type Next =
  | { kind: 'aiTurn'; event: TurnEvent }
  | { kind: 'order'; province: string }
  | { kind: 'defense'; battle: BattleState }
  | { kind: 'captive'; lord: string }
  | { kind: 'report'; report: SeasonReport }
  | { kind: 'over'; winner: FactionId | null; report: SeasonReport };

/** Play one AI province's turn, or say what the game is waiting for. Safe to call after a reload. */
export function next(s: GameState): Next {
  if (s.winner || playerLost(s)) return { kind: 'over', winner: s.winner, report: reportOf(s) };
  if (s.pendingCaptives?.length) return { kind: 'captive', lord: s.pendingCaptives[0] };
  if (s.pendingDefense) return { kind: 'defense', battle: s.pendingDefense };
  if (s.reportDue) return { kind: 'report', report: reportOf(s) };

  s.turnQueue = (s.turnQueue ?? shuffledTurns(s)).filter((id) => stillToAct(s, id));
  const id = s.turnQueue[0];
  if (!id) {
    advanceSeason(s);
    s.turnQueue = shuffledTurns(s);
    s.reportDue = true;
    return next(s);
  }
  // the player's province stays at the head of the queue until it has acted
  if (s.provinces[id].owner === s.player) return { kind: 'order', province: id };
  s.turnQueue.shift();
  const event = aiProvinceTurn(s, id);
  if (event.pending) s.attacksOnPlayer = (s.attacksOnPlayer ?? 0) + 1;
  return { kind: 'aiTurn', event };
}

/** PASS: the province gives up its order this season. */
export function pass(s: GameState, provinceId: string): void {
  s.provinces[provinceId].acted = true;
}

/** The player has read the season report; the new season begins. */
export function dismissReport(s: GameState): void {
  delete s.reportDue;
  s.seasonLines = [];
  s.attacksOnPlayer = 0;
}

/** Provinces still to act this season. */
export function turnsLeft(s: GameState): number {
  return (s.turnQueue ?? []).filter((id) => stillToAct(s, id)).length;
}

function reportOf(s: GameState): SeasonReport {
  return { lines: s.seasonLines ?? [], attacks: s.attacksOnPlayer ?? 0 };
}

/** Provinces taken this season (and so already "acted") or lost to rebels have no turn. */
function stillToAct(s: GameState, id: string): boolean {
  const p = s.provinces[id];
  return p.owner !== 'neutral' && !p.acted && s.factions[p.owner].alive;
}

/** Every ruled province in a fresh random order. */
function shuffledTurns(s: GameState): string[] {
  const a = Object.values(s.provinces)
    .filter((p) => p.owner !== 'neutral')
    .map((p) => p.id);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
