import { ADJ, RULERS, TAVEREN, TOWER_RECRUITS } from './data';
import type { ArmySide, BattleState, FactionId, GameState, Hero, Owner, Province, Season, Side, Stance } from './types';
import { SEASONS } from './types';

// ---------- randomness (seeded, stored in state so games replay deterministically) ----------

export function rand(s: GameState): number {
  let t = (s.rngState = (s.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function between(s: GameState, lo: number, hi: number): number {
  return lo + (hi - lo) * rand(s);
}

// ---------- queries ----------

export const season = (s: GameState): Season => SEASONS[s.seasonIndex];
export const dateLabel = (s: GameState) => `${season(s)}, ${s.year} NE`;
/** Seasons counted from year 0, so rest periods compare across the turn of a year. */
export const seasonNumber = (s: GameState) => s.year * 4 + s.seasonIndex;
/** "Winter 998" for a season number. */
export const seasonLabel = (n: number) => `${SEASONS[n % 4]} ${Math.floor(n / 4)}`;

/** A channeler who Wove in a recent battle cannot Weave again until their rest is over. */
export function isResting(s: GameState, h: Hero): boolean {
  return (h.restUntil ?? 0) > seasonNumber(s);
}

/** A channeler (power 5+) who is not resting: can Weave in a battle this season. */
export const canChannel = (s: GameState, h: Hero) => h.power >= 5 && !isResting(s, h);

export const COSTS = { recruit: 30, develop: 40, fortify: 50, feast: 20, petition: 100, sway: 50 } as const;
export const RECRUIT_AMOUNT = 25;
export const MAX_TROOPS = 250;

export function log(s: GameState, msg: string) {
  const line = `[${season(s).slice(0, 2)} ${s.year}] ${msg}`;
  s.log.push(line);
  (s.seasonLines ??= []).push(line); // kept apart from the log, which is capped
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
}

/** A lord's nation, if it still stands. */
export const homeNation = (s: GameState, h: Hero): FactionId | null => (h.owner !== 'neutral' && s.factions[h.owner].alive ? h.owner : null);
/** A lord's nation is gone: they belong to none, or theirs has been wiped from the map. */
export const nationFallen = (s: GameState, h: Hero) => !homeNation(s, h);

export function ownerName(s: GameState, o: Owner): string {
  return o === 'neutral' ? 'Independent' : s.factions[o].name;
}

export function heroesAt(s: GameState, provinceId: string): Hero[] {
  const p = s.provinces[provinceId];
  return Object.values(s.heroes).filter((h) => h.location === provinceId && h.owner === p.owner && !h.captiveOf);
}

/** Lords held captive in a province (always a captor's capital). */
export function captivesAt(s: GameState, provinceId: string): Hero[] {
  return Object.values(s.heroes).filter((h) => h.captiveOf && h.location === provinceId);
}

/** The strongest commander stationed in a province; a resting channeler counts on war alone. */
export function bestHero(s: GameState, provinceId: string): Hero | null {
  const hs = heroesAt(s, provinceId);
  if (!hs.length) return null;
  const score = (h: Hero) => h.war + (isResting(s, h) ? 0 : h.power * 0.5);
  return hs.sort((a, b) => score(b) - score(a))[0];
}

export function provincesOf(s: GameState, o: Owner): Province[] {
  return Object.values(s.provinces).filter((p) => p.owner === o);
}

export function strength(s: GameState, o: Owner): number {
  return provincesOf(s, o).reduce((n, p) => n + p.troops, 0);
}

const truceKey = (a: Owner, b: Owner) => [a, b].sort().join('|');
export function truceLeft(s: GameState, a: Owner, b: Owner): number {
  return s.truces[truceKey(a, b)] ?? 0;
}

export function isHostile(s: GameState, a: Owner, b: Owner): boolean {
  if (a === b) return false;
  return truceLeft(s, a, b) <= 0;
}

export function neighbors(id: string): string[] {
  return ADJ[id] ?? [];
}

export function canAct(s: GameState, provinceId: string, who: FactionId): boolean {
  const p = s.provinces[provinceId];
  return !!p && p.owner === who && !p.acted && !s.winner;
}

// ---------- province actions (each one uses the province's action for the season) ----------

export type ActionResult = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): ActionResult => ({ ok: false, reason });
const ok: ActionResult = { ok: true };

function spend(s: GameState, who: FactionId, gold: number): boolean {
  if (s.factions[who].gold < gold) return false;
  s.factions[who].gold -= gold;
  return true;
}

export function recruit(s: GameState, provinceId: string): ActionResult {
  const p = s.provinces[provinceId];
  const who = p.owner as FactionId;
  if (!canAct(s, provinceId, who)) return fail('This province has already acted.');
  if (who === 'shadow') return fail('The Shadow does not recruit. It spawns.');
  if (p.troops >= MAX_TROOPS) return fail('The barracks are full.');
  if (!spend(s, who, COSTS.recruit)) return fail('Not enough gold.');
  const amount = Math.round(RECRUIT_AMOUNT * (0.6 + p.loyalty / 250));
  p.troops = Math.min(MAX_TROOPS, p.troops + amount);
  p.loyalty = Math.max(0, p.loyalty - 3);
  p.acted = true;
  return ok;
}

export function develop(s: GameState, provinceId: string): ActionResult {
  const p = s.provinces[provinceId];
  const who = p.owner as FactionId;
  if (!canAct(s, provinceId, who)) return fail('This province has already acted.');
  if (p.wealth >= 15) return fail('This land is as rich as it will get.');
  if (!spend(s, who, COSTS.develop)) return fail('Not enough gold.');
  p.wealth += 1;
  p.loyalty = Math.min(100, p.loyalty + 5);
  p.acted = true;
  return ok;
}

export function fortify(s: GameState, provinceId: string): ActionResult {
  const p = s.provinces[provinceId];
  const who = p.owner as FactionId;
  if (!canAct(s, provinceId, who)) return fail('This province has already acted.');
  if (p.defense >= 3) return fail('The walls are already at their strongest.');
  if (!spend(s, who, COSTS.fortify)) return fail('Not enough gold.');
  p.defense += 1;
  p.acted = true;
  return ok;
}

export function feast(s: GameState, provinceId: string): ActionResult {
  const p = s.provinces[provinceId];
  const who = p.owner as FactionId;
  if (!canAct(s, provinceId, who)) return fail('This province has already acted.');
  if (!spend(s, who, COSTS.feast)) return fail('Not enough gold.');
  p.loyalty = Math.min(100, p.loyalty + 20);
  p.acted = true;
  return ok;
}

/** Move troops (and optionally a hero) to an adjacent province you own. */
export function transfer(s: GameState, from: string, to: string, troops: number, heroId: string | null): ActionResult {
  const a = s.provinces[from];
  const b = s.provinces[to];
  const who = a.owner as FactionId;
  if (!canAct(s, from, who)) return fail('This province has already acted.');
  if (!neighbors(from).includes(to)) return fail('Not adjacent.');
  if (b.owner !== who) return fail('Not your province.');
  troops = Math.max(0, Math.min(troops, a.troops, MAX_TROOPS - b.troops));
  if (heroId && (s.heroes[heroId]?.location !== from || s.heroes[heroId].captiveOf)) heroId = null;
  if (troops === 0 && !heroId) return fail('Nothing to move.');
  a.troops -= troops;
  b.troops += troops;
  if (heroId) s.heroes[heroId].location = to;
  a.acted = true;
  return ok;
}

// ---------- diplomacy (uses the capital's action) ----------

export function proposeTruce(s: GameState, who: FactionId, target: FactionId, gift: number): ActionResult & { accepted?: boolean } {
  const cap = s.factions[who].capital;
  if (!canAct(s, cap, who)) return fail('Your capital has already acted this season.');
  if (target === 'shadow' || who === 'shadow') return fail('The Shadow does not parley.');
  if (!s.factions[target].alive) return fail('That nation has fallen.');
  if (truceLeft(s, who, target) > 0) return fail('You already have a truce.');
  if (!spend(s, who, gift)) return fail('Not enough gold for that gift.');
  s.provinces[cap].acted = true;
  const ratio = (strength(s, who) + gift) / Math.max(1, strength(s, target));
  const accepted = ratio >= 0.9 || gift >= 60 || (gift > 0 && rand(s) < 0.5);
  if (accepted) {
    s.truces[truceKey(who, target)] = 4;
    s.factions[target].gold += gift;
    log(s, `${s.factions[target].name} accepts a truce with ${s.factions[who].name} for one year.`);
  } else {
    s.factions[who].gold += gift; // envoy returns with the gift
    log(s, `${s.factions[target].name} turns away the envoy of ${s.factions[who].name}.`);
  }
  return { ok: true, accepted };
}

/**
 * Chance an envoy from `who` wins over an enemy lord: higher when `who` outnumbers the lord's
 * nation, lower for a great warrior. 0 for lords who cannot be swayed: the Shadow's, ta'veren,
 * captives, lords not on the map, and `who`'s own.
 */
export function swayChance(s: GameState, who: FactionId, heroId: string): number {
  const h = s.heroes[heroId];
  if (!h || !h.location || h.captiveOf || h.traits.includes('taveren') || RULERS[h.owner as FactionId] === h.id) return 0;
  const nation = homeNation(s, h);
  if (!nation || nation === who || nation === 'shadow' || !isHostile(s, who, nation)) return 0;
  const edge = Math.max(-1, Math.min(1, Math.log2(Math.max(1, strength(s, who)) / Math.max(1, strength(s, nation)))));
  return Math.max(0.05, Math.min(0.6, 0.35 + 0.15 * edge - 0.03 * h.war));
}

/** SWAY: envoys from the capital offer an enemy lord gold and favor; they come alone to the capital. */
export function swayLord(s: GameState, who: FactionId, heroId: string): ActionResult & { joined?: boolean } {
  const cap = s.factions[who].capital;
  if (!canAct(s, cap, who)) return fail('Your capital has already acted this season.');
  const chance = swayChance(s, who, heroId);
  if (!chance) return fail('That lord cannot be swayed.');
  if (!spend(s, who, COSTS.sway)) return fail('Not enough gold.');
  s.provinces[cap].acted = true;
  const h = s.heroes[heroId];
  const was = ownerName(s, h.owner);
  if (rand(s) >= chance) {
    log(s, `${h.name} of ${was} turns away the envoys of ${ownerName(s, who)}.`);
    return { ok: true, joined: false };
  }
  h.owner = who;
  h.location = cap;
  log(s, `${h.name} leaves ${was} and rides to ${s.provinces[cap].name} to serve ${ownerName(s, who)}.`);
  return { ok: true, joined: true };
}

/** Tower recruits still waiting to be sent, in order. An exiled one never comes back. */
export function towerLeft(s: GameState): string[] {
  return TOWER_RECRUITS.filter((id) => s.heroes[id].owner === 'neutral' && s.heroes[id].location === null && !s.heroes[id].exiled);
}

export function petitionTower(s: GameState, who: FactionId): ActionResult & { heroId?: string } {
  const cap = s.factions[who].capital;
  if (!canAct(s, cap, who)) return fail('Your capital has already acted this season.');
  if (who === 'shadow') return fail('The Tower would sooner burn.');
  if (who === 'amadicia') return fail('The Children would never ask witches for help.');
  const tv = s.provinces.tarValon.owner;
  if (tv !== 'neutral' && tv !== who) return fail('The White Tower is held by another power.');
  const next = towerLeft(s)[0];
  if (!next) return fail('The Tower has no one left to send.');
  const cost = tv === who ? 0 : COSTS.petition;
  if (!spend(s, who, cost)) return fail('The Tower expects a generous donation.');
  s.provinces[cap].acted = true;
  s.heroes[next].owner = who;
  s.heroes[next].location = cap;
  s.towerPetitions += 1;
  log(s, `The White Tower sends ${s.heroes[next].name} to ${s.factions[who].name}.`);
  return { ok: true, heroId: next };
}

// ---------- battle ----------

export function startMarch(s: GameState, from: string, to: string, troops: number, heroId: string | null): BattleState | ActionResult {
  const a = s.provinces[from];
  const b = s.provinces[to];
  const who = a.owner as FactionId;
  if (!canAct(s, from, who)) return fail('This province has already acted.');
  if (!neighbors(from).includes(to)) return fail('Not adjacent.');
  if (b.owner === who) return transfer(s, from, to, troops, heroId);
  if (!isHostile(s, who, b.owner)) return fail(`You have a truce with ${ownerName(s, b.owner)}.`);
  troops = Math.max(0, Math.min(troops, a.troops));
  if (troops < 1) return fail('An army needs soldiers.');
  if (heroId && (s.heroes[heroId]?.location !== from || s.heroes[heroId].captiveOf)) heroId = null;
  a.troops -= troops;
  a.acted = true;
  if (heroId) s.heroes[heroId].location = null; // in the field
  const defHero = bestHero(s, to);
  return {
    attacker: { owner: who, troops, heroId, defense: 0, weaveUsed: false },
    defender: { owner: b.owner, troops: b.troops, heroId: defHero?.id ?? null, defense: b.defense, weaveUsed: false },
    from,
    to,
    sent: troops,
    round: 0,
    maxRounds: 6,
    over: false,
    result: null,
    lines: [],
  };
}

export function isBattle(x: BattleState | ActionResult): x is BattleState {
  return (x as BattleState).attacker !== undefined;
}

function heroOf(s: GameState, side: ArmySide): Hero | null {
  return side.heroId ? s.heroes[side.heroId] : null;
}

export function canWeave(s: GameState, side: ArmySide, other: ArmySide): boolean {
  const h = heroOf(s, side);
  const o = heroOf(s, other);
  return !!h && canChannel(s, h) && !side.weaveUsed && !(o?.traits.includes('questioner'));
}

function damage(s: GameState, me: ArmySide, them: ArmySide, mine: Stance, theirs: Stance, isDefender: boolean): number {
  if (mine === 'retreat' || me.troops <= 0) return 0;
  const h = heroOf(s, me);
  const o = heroOf(s, them);
  const atk = { charge: 1.35, hold: 0.8, weave: 0.8, retreat: 0 }[mine];
  const take = { charge: 1.15, hold: 0.75, weave: 0.9, retreat: 0.5 }[theirs];
  let luck = between(s, 0.8, 1.2);
  if (h?.traits.includes('taveren')) luck = Math.max(luck, between(s, 0.8, 1.2)) * 1.15;
  let mult = (1 + (h?.war ?? 2) * 0.06) * atk * take * luck;
  if (h?.traits.includes('blademaster')) mult *= 1.1;
  if (h?.traits.includes('warder')) mult *= 1.2;
  if (o?.traits.includes('fear')) mult *= 0.85;
  if (o?.traits.includes('blademaster')) mult *= 0.9;
  if (me.owner === 'shadow') mult *= 1.1; // Trolloc ferocity
  if (!isDefender) mult *= 1 - 0.12 * them.defense; // walls protect the defender
  return Math.round(me.troops * 0.16 * mult);
}

export function battleRound(s: GameState, b: BattleState, atkStance: Stance, defStance: Stance): void {
  if (b.over) return;
  b.round += 1;
  if (atkStance === 'weave' && !canWeave(s, b.attacker, b.defender)) atkStance = 'hold';
  if (defStance === 'weave' && !canWeave(s, b.defender, b.attacker)) defStance = 'hold';

  const lines: string[] = [];
  const name = (side: ArmySide) => ownerName(s, side.owner);

  // Weaves land first: saidin or saidar tearing through the ranks.
  for (const [side, other, stance] of [
    [b.attacker, b.defender, atkStance],
    [b.defender, b.attacker, defStance],
  ] as const) {
    if (stance !== 'weave') continue;
    const h = heroOf(s, side)!;
    const burn = Math.round(h.power * 4 + 8 + between(s, 0, 8));
    other.troops = Math.max(0, other.troops - burn);
    side.weaveUsed = true;
    lines.push(`${h.name} weaves fire and lightning. ${burn} of ${name(other)}'s soldiers fall.`);
  }

  const toDef = damage(s, b.attacker, b.defender, atkStance, defStance, false);
  const toAtk = damage(s, b.defender, b.attacker, defStance, atkStance, true);
  b.defender.troops = Math.max(0, b.defender.troops - toDef);
  b.attacker.troops = Math.max(0, b.attacker.troops - toAtk);
  lines.push(`Round ${b.round}: ${name(b.attacker)} ${atkStance}s, ${name(b.defender)} ${defStance}s. Losses ${toAtk} / ${toDef}.`);

  if (atkStance === 'retreat') {
    b.over = true;
    b.result = 'retreat';
    lines.push(`${name(b.attacker)} sounds the retreat.`);
  } else if (defStance === 'retreat' && b.attacker.troops > 0) {
    b.over = true;
    b.result = 'attacker';
    lines.push(`${name(b.defender)} abandons the field.`);
  } else if (b.defender.troops <= 0 && b.attacker.troops > 0) {
    b.over = true;
    b.result = 'attacker';
  } else if (b.attacker.troops <= 0 || b.round >= b.maxRounds) {
    b.over = true;
    b.result = 'defender';
  }
  b.lines.push(...lines);
}

/** Simple battle brain for AI-controlled sides (and for the player's auto-defense). */
export function aiStance(s: GameState, b: BattleState, side: Side): Stance {
  const me = b[side];
  const them = side === 'attacker' ? b.defender : b.attacker;
  if (canWeave(s, me, them)) return 'weave';
  if (side === 'attacker' && me.owner !== 'shadow' && me.troops < them.troops * 0.5) return 'retreat';
  if (me.troops > them.troops * 1.3) return 'charge';
  return side === 'defender' ? 'hold' : rand(s) < 0.5 ? 'charge' : 'hold';
}

export function autoBattle(s: GameState, b: BattleState): BattleState {
  while (!b.over) battleRound(s, b, aiStance(s, b, 'attacker'), aiStance(s, b, 'defender'));
  return b;
}

/** One round with the player commanding `side`; the AI picks the other side's stance. */
export function playRound(s: GameState, b: BattleState, side: Side, stance: Stance): void {
  const atk = side === 'attacker' ? stance : aiStance(s, b, 'attacker');
  const def = side === 'defender' ? stance : aiStance(s, b, 'defender');
  battleRound(s, b, atk, def);
}

/** Apply a battle fought from the pending defense and clear it. */
export function finishDefense(s: GameState, b: BattleState): void {
  delete s.pendingDefense;
  resolveBattle(s, b);
}

/** LET CAPTAINS DECIDE: the AI fights both sides of the pending defense. */
export function defendWithCaptains(s: GameState): BattleState | null {
  const b = s.pendingDefense;
  if (!b) return null;
  autoBattle(s, b);
  finishDefense(s, b);
  return b;
}

/**
 * A lord who Wove is spent: they sit out the next full season, or two if their side lost
 * (a retreat counts as lost).
 */
function restChannelers(s: GameState, b: BattleState): void {
  const won = { attacker: b.result === 'attacker', defender: b.result !== 'attacker' };
  for (const side of ['attacker', 'defender'] as const) {
    const id = b[side].heroId;
    if (b[side].weaveUsed && id) s.heroes[id].restUntil = seasonNumber(s) + (won[side] ? 2 : 3);
  }
}

/** Apply a finished battle to the map. */
export function resolveBattle(s: GameState, b: BattleState): void {
  restChannelers(s, b);
  const from = s.provinces[b.from];
  const to = s.provinces[b.to];
  const att = b.attacker.owner as FactionId;
  const attName = ownerName(s, att);
  const defName = ownerName(s, b.defender.owner);
  const attHero = b.attacker.heroId ? s.heroes[b.attacker.heroId] : null;

  if (b.result === 'attacker') {
    // the defenders that survive the field fall back if they can
    const fallback = fallBackTargets(s, to.id)[0] ?? null;
    if (fallback && b.defender.troops > 0) {
      s.provinces[fallback].troops = Math.min(MAX_TROOPS, s.provinces[fallback].troops + b.defender.troops);
    }
    const taken = handleBeatenLords(s, to.id, att, fallback);
    captureProvince(s, b);
    captorDecides(s, taken);
  } else {
    to.troops = b.defender.troops;
    from.troops = Math.min(MAX_TROOPS, from.troops + b.attacker.troops);
    if (attHero) attHero.location = from.owner === att ? from.id : (provincesOf(s, att)[0]?.id ?? null);
    log(s, b.result === 'retreat' ? `${attName} falls back from ${to.name}.` : `${defName} holds ${to.name} against ${attName}.`);
  }
  checkVictory(s);
}

/** Provinces the owner of `provinceId` holds next to it: where its army can fall back to. */
export function fallBackTargets(s: GameState, provinceId: string): string[] {
  const owner = s.provinces[provinceId].owner;
  if (owner === 'neutral') return [];
  return neighbors(provinceId).filter((n) => s.provinces[n].owner === owner);
}

/**
 * What becomes of the lords of a province that falls to `captor`: they ride to `fallback` if
 * there is one, otherwise they are taken captive. The Shadow takes no captives (it exiles them)
 * and only the player may hold a Shadow lord, to exile. The player decides through
 * `pendingCaptives`; an AI captor decides in `captorDecides`, once the province has changed
 * hands (so a nation that just fell counts as fallen). Returns the AI captor's new captives.
 */
export function handleBeatenLords(s: GameState, provinceId: string, captor: FactionId, fallback: string | null): string[] {
  const taken: string[] = [];
  for (const h of heroesAt(s, provinceId)) {
    if (fallback) {
      h.location = fallback;
    } else if (captor === 'shadow' || (h.owner === 'shadow' && captor !== s.player)) {
      exile(s, h);
    } else {
      h.captiveOf = captor;
      h.location = s.factions[captor].capital;
      const mine = h.owner === s.player ? 'Your lord ' : '';
      log(s, `${mine}${h.name} is taken captive by ${ownerName(s, captor)}.`);
      if (captor === s.player) (s.pendingCaptives ??= []).push(h.id);
      else taken.push(h.id);
    }
  }
  return taken;
}

/** An AI captor tries once to win each new captive over, and otherwise holds them for ransom. */
export function captorDecides(s: GameState, ids: string[]): void {
  for (const id of ids) if (s.heroes[id].captiveOf && !recruitCaptive(s, id)) holdForRansom(s, id);
}

/** A captive set free without the RELEASE penalty (ransomed, let go, or their captor fell): home to their capital, or exile if their nation is gone. */
function goHome(s: GameState, h: Hero, how = 'is freed') {
  setFree(s, h);
  const home = homeNation(s, h);
  if (!home) return exile(s, h);
  h.location = s.factions[home].capital;
  log(s, `${h.name} ${how} and rides home to ${s.provinces[h.location].name}.`);
}

function exile(s: GameState, h: Hero) {
  h.owner = 'neutral';
  h.location = null;
  h.captiveOf = null;
  h.exiled = true;
  delete h.ransomSeasons;
  delete h.recruitTried;
  log(s, `${h.name} vanishes into exile.`);
}

function setFree(s: GameState, h: Hero) {
  h.captiveOf = null;
  delete h.ransomSeasons;
  delete h.recruitTried;
  if (s.pendingCaptives) s.pendingCaptives = s.pendingCaptives.filter((id) => id !== h.id);
  if (s.ransomOffers) s.ransomOffers = s.ransomOffers.filter((id) => id !== h.id);
}

/** Chance a captive swears fealty to their captor: less for a great warrior, more once their nation has fallen. */
export function recruitChance(s: GameState, heroId: string): number {
  const h = s.heroes[heroId];
  if (!h.captiveOf || h.owner === 'shadow' || h.recruitTried) return 0;
  const fallen = nationFallen(s, h);
  return Math.min(0.9, Math.max(0.05, 0.55 - h.war * 0.05 + (fallen ? 0.3 : 0)));
}

/** RECRUIT: one try to win the captive over. True if they swear fealty; otherwise they stay captive. */
export function recruitCaptive(s: GameState, heroId: string): boolean {
  const h = s.heroes[heroId];
  const captor = h.captiveOf;
  if (!captor) return false;
  const chance = recruitChance(s, heroId);
  h.recruitTried = true;
  if (rand(s) >= chance) {
    log(s, `${h.name} refuses to serve ${ownerName(s, captor)}.`);
    return false;
  }
  setFree(s, h);
  h.owner = captor;
  h.location = s.factions[captor].capital;
  log(s, `${h.name} swears fealty to ${ownerName(s, captor)}.`);
  return true;
}

/** RELEASE: the captive goes home to their capital, war -1 (minimum 1), or into exile if their nation has fallen. */
export function releaseCaptive(s: GameState, heroId: string): void {
  const h = s.heroes[heroId];
  if (!h.captiveOf) return;
  h.war = Math.max(1, h.war - 1);
  goHome(s, h, 'is released');
}

/** EXILE: the captive is sent away for good. */
export function exileCaptive(s: GameState, heroId: string): void {
  const h = s.heroes[heroId];
  if (!h.captiveOf) return;
  setFree(s, h);
  exile(s, h);
}

/** What a captive's nation pays to have them back. */
export const ransomPrice = (h: Hero) => 40 + 10 * h.war;
/** Seasons a ransom stays on offer before the captor gives up and lets the lord go. */
export const RANSOM_SEASONS = 4;

/** PAY: the player buys back one of their lords on offer this season. */
export function payRansom(s: GameState, heroId: string): ActionResult {
  const h = s.heroes[heroId];
  if (!s.ransomOffers?.includes(heroId) || !h.captiveOf) return fail('That offer is gone.');
  const price = ransomPrice(h);
  if (!spend(s, s.player, price)) return fail('Not enough gold.');
  settleRansom(s, h, price);
  return ok;
}

/** REFUSE: the player turns down this season's offer for one of their lords. */
export function refuseRansom(s: GameState, heroId: string): void {
  if (s.ransomOffers) s.ransomOffers = s.ransomOffers.filter((id) => id !== heroId);
}

function settleRansom(s: GameState, h: Hero, price: number) {
  const captor = h.captiveOf!;
  s.factions[captor].gold += price;
  log(s, `${ownerName(s, h.owner)} pays ${price} gold to ${ownerName(s, captor)} to ransom ${h.name}.`);
  goHome(s, h);
}

/**
 * Each season turn, every lord held for ransom is offered back to their nation. An AI nation
 * pays when it holds the price plus 50; the player's lords go into `ransomOffers`. A fallen
 * nation pays nothing. After RANSOM_SEASONS unpaid offers the lord goes home, or into exile.
 */
function offerRansoms(s: GameState): void {
  s.ransomOffers = [];
  for (const h of Object.values(s.heroes)) {
    if (!h.captiveOf || h.ransomSeasons === undefined) continue;
    h.ransomSeasons += 1;
    if (h.ransomSeasons > RANSOM_SEASONS) {
      log(s, `No ransom comes for ${h.name}. ${ownerName(s, h.captiveOf)} lets them go.`);
      goHome(s, h);
      continue;
    }
    const home = homeNation(s, h);
    if (home === s.player) s.ransomOffers.push(h.id);
    else if (home && s.factions[home].gold >= ransomPrice(h) + 50 && spend(s, home, ransomPrice(h))) settleRansom(s, h, ransomPrice(h));
  }
}

/** RANSOM: hold the captive until their nation pays. */
export function holdForRansom(s: GameState, heroId: string): void {
  const h = s.heroes[heroId];
  if (!h.captiveOf || h.owner === 'shadow') return;
  h.ransomSeasons = 0;
  if (s.pendingCaptives) s.pendingCaptives = s.pendingCaptives.filter((id) => id !== h.id);
  log(s, `${ownerName(s, h.captiveOf)} holds ${h.name} for ransom.`);
}

/** The attacker of `b` takes its target: its army becomes the garrison and its lord moves in. */
function captureProvince(s: GameState, b: BattleState): void {
  const to = s.provinces[b.to];
  const att = b.attacker.owner as FactionId;
  const defender = to.owner;
  to.owner = att;
  to.troops = b.attacker.troops;
  to.loyalty = 40;
  to.defense = Math.max(0, to.defense - 1);
  to.acted = true;
  if (b.attacker.heroId) s.heroes[b.attacker.heroId].location = to.id;
  log(s, `${ownerName(s, att)} takes ${to.name} from ${ownerName(s, defender)}.`);
  // lords held captive here by the beaten nation are freed if the victor is their own nation
  for (const h of captivesAt(s, to.id)) {
    if (h.owner === att) {
      setFree(s, h);
      log(s, `${h.name} is freed from captivity.`);
    }
  }
  if (defender !== 'neutral') checkElimination(s, defender);
}

/** The pending defense ends without a battle: the attacker walks in. */
function concede(s: GameState, b: BattleState, line: string): void {
  b.over = true;
  b.result = 'attacker';
  b.lines.push(line);
  delete s.pendingDefense;
  captureProvince(s, b);
  checkVictory(s);
}

/** Share of a garrison that gets away when it falls back; the rest are stragglers. */
export const FALL_BACK_SHARE = 0.9;

/** Men a fall back from `from` would bring to `to`: nine tenths of the garrison, up to the 250 cap. */
export function fallBackGain(s: GameState, from: string, to: string): number {
  return Math.min(Math.floor(s.provinces[from].troops * FALL_BACK_SHARE), MAX_TROOPS - s.provinces[to].troops);
}

const unfought = (s: GameState, b: BattleState) => b === s.pendingDefense && b.round === 0 && !b.over;

/** FALL BACK: nine tenths of the garrison and every lord withdraw to `to`; the attacker takes the province. */
export function fallBack(s: GameState, b: BattleState, to: string): ActionResult {
  if (!unfought(s, b)) return fail('Too late to fall back: the battle has begun.');
  if (!fallBackTargets(s, b.to).includes(to)) return fail('You can only fall back to a province of yours next to it.');
  const from = s.provinces[b.to];
  const dest = s.provinces[to];
  const moved = fallBackGain(s, from.id, to);
  dest.troops += moved;
  handleBeatenLords(s, from.id, b.attacker.owner as FactionId, to);
  log(s, `${ownerName(s, from.owner)} falls back from ${from.name} to ${dest.name} with ${moved} men.`);
  concede(s, b, `The garrison of ${from.name} falls back to ${dest.name}.`);
  return ok;
}

/** YIELD: the garrison disbands and the province is handed over; its lords have nowhere to go. */
export function yieldProvince(s: GameState, b: BattleState): ActionResult {
  if (!unfought(s, b)) return fail('Too late to yield: the battle has begun.');
  const from = s.provinces[b.to];
  log(s, `${ownerName(s, from.owner)} yields ${from.name} without a fight.`);
  const taken = handleBeatenLords(s, from.id, b.attacker.owner as FactionId, null);
  concede(s, b, `${from.name} opens its gates.`);
  captorDecides(s, taken);
  return ok;
}

function checkElimination(s: GameState, f: FactionId) {
  const owned = provincesOf(s, f);
  const fac = s.factions[f];
  if (!owned.length) {
    fac.alive = false;
    log(s, `${fac.name} has fallen.`);
    for (const h of Object.values(s.heroes)) {
      if (h.owner === f && f === 'shadow' && h.captiveOf) {
        setFree(s, h);
        exile(s, h); // a Shadow lord in chains has no one left to serve
      } else if (h.owner === f) {
        // its captive lords stay captive, now of no nation and easier to win over
        h.owner = 'neutral';
        if (!h.captiveOf) h.location = null;
        else if (h.captiveOf !== s.player && h.recruitTried) {
          delete h.recruitTried;
          recruitCaptive(s, h.id);
        }
      } else if (h.captiveOf === f) {
        goHome(s, h); // a fallen captor's captives go free
      }
    }
  } else if (s.provinces[fac.capital].owner !== f) {
    const next = owned.sort((a, b) => b.wealth - a.wealth)[0];
    fac.capital = next.id;
    log(s, `${fac.name} moves its court to ${next.name}.`);
    for (const h of Object.values(s.heroes)) if (h.captiveOf === f) h.location = next.id; // captives move with it
  }
}

export const NATION_CAPITALS = ['caemlyn', 'cairhien', 'tear', 'illian', 'amador'];

export function checkVictory(s: GameState) {
  if (s.winner) return;
  for (const f of Object.values(s.factions)) {
    if (!f.alive) continue;
    const owned = provincesOf(s, f.id).length;
    const capitals = NATION_CAPITALS.every((c) => s.provinces[c].owner === f.id);
    if (capitals || owned >= 14) {
      s.winner = f.id;
      log(s, `${f.name} rules the Westlands.`);
      return;
    }
  }
}

// ---------- seasons ----------

export const BLIGHT = ['blightW', 'blightE'];
const INCOME_MULT: Record<Season, number> = { Spring: 1, Summer: 1, Autumn: 2, Winter: 0.5 };

/** Close out the current season and open the next one. */
export function advanceSeason(s: GameState): void {
  // truces tick down
  for (const k of Object.keys(s.truces)) {
    s.truces[k] -= 1;
    if (s.truces[k] <= 0) delete s.truces[k];
  }

  s.seasonIndex = (s.seasonIndex + 1) % 4;
  if (s.seasonIndex === 0) s.year += 1;
  const now = season(s);

  for (const p of Object.values(s.provinces)) {
    p.acted = false;
    // loyalty drifts toward 60
    p.loyalty += p.loyalty < 60 ? 3 : p.loyalty > 60 ? -1 : 0;
  }

  for (const f of Object.values(s.factions)) {
    if (!f.alive) continue;
    const owned = provincesOf(s, f.id);
    if (f.id === 'shadow') {
      for (const p of owned) {
        if (BLIGHT.includes(p.id)) {
          // the Blight breeds Trollocs; winter drives them south in larger packs
          p.troops = Math.min(MAX_TROOPS, p.troops + (now === 'Winter' ? 22 : 12));
        } else {
          // away from the Blight, Trolloc warbands squabble and dwindle
          p.troops = Math.floor(p.troops * 0.92);
        }
      }
      continue;
    }
    const income = owned.reduce((g, p) => g + p.wealth * (0.5 + p.loyalty / 200), 0) * INCOME_MULT[now];
    f.gold += Math.round(income);
    if (now === 'Winter') {
      const upkeep = Math.round(owned.reduce((n, p) => n + p.troops, 0) / 12);
      if (f.gold >= upkeep) {
        f.gold -= upkeep;
      } else {
        f.gold = 0;
        for (const p of owned) {
          p.troops = Math.round(p.troops * 0.9);
          p.loyalty = Math.max(0, p.loyalty - 10);
        }
        if (f.id === s.player) log(s, `Your treasury cannot feed the army. Soldiers desert.`);
      }
    }
  }

  // unrest: badly treated provinces declare independence
  for (const p of Object.values(s.provinces)) {
    if (p.owner !== 'neutral' && p.owner !== 'shadow' && p.loyalty < 15 && p.id !== s.factions[p.owner].capital) {
      const was = p.owner;
      for (const h of heroesAt(s, p.id)) h.location = s.factions[was].capital;
      p.owner = 'neutral';
      p.troops = Math.round(p.troops * 0.6);
      p.loyalty = 50;
      log(s, `${p.name} rises against ${s.factions[was].name} and declares itself free.`);
      checkElimination(s, was);
    }
  }

  // after unrest, so no offer is made for a lord whose captor has just fallen
  offerRansoms(s);

  // the Pattern weaves around the Two Rivers, once a year from the second spring
  if (now === 'Spring' && s.taverenRevealed < TAVEREN.length) {
    const tr = s.provinces.twoRivers;
    if (tr.owner !== 'neutral' && tr.owner !== 'shadow') {
      const h = s.heroes[TAVEREN[s.taverenRevealed]];
      h.owner = tr.owner;
      h.location = tr.id;
      s.taverenRevealed += 1;
      log(s, `The Pattern weaves around Emond's Field. ${h.name}, ta'veren, rides for ${s.factions[tr.owner].name}.`);
    }
  }

  checkVictory(s);
}

export function playerLost(s: GameState): boolean {
  return !s.factions[s.player].alive;
}
