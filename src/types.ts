export type FactionId = 'andor' | 'cairhien' | 'tear' | 'illian' | 'amadicia' | 'shadow';
export type Owner = FactionId | 'neutral';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export type Season = (typeof SEASONS)[number];

/** Special abilities a hero brings to battle. */
export type Trait =
  | 'taveren' // the Pattern bends: rerolls bad luck, +15% damage
  | 'fear' // Myrddraal gaze: enemy deals 15% less damage
  | 'questioner' // enemy channelers cannot Weave in this battle
  | 'warder' // a Warder's blade: +20% damage
  | 'blademaster'; // +10% damage, takes 10% less

export interface Hero {
  id: string;
  name: string;
  title: string;
  owner: Owner;
  /** Province the hero is stationed in, or null if not yet on the map. */
  location: string | null;
  war: number; // 1..10, scales army damage
  power: number; // 0..10, 5+ can Weave in battle
  traits: Trait[];
  /** First season number (see `seasonNumber`) the lord may Weave again; missing means rested. */
  restUntil?: number;
  /** The nation holding this lord captive at its capital (`location`); `owner` stays their nation. */
  captiveOf?: FactionId | null;
  /** Seasons held for ransom so far; missing when not held for ransom. */
  ransomSeasons?: number;
  /** The captor already tried to win this captive over and was refused. */
  recruitTried?: boolean;
  /** Sent away for good: the Tower will not send them again. */
  exiled?: boolean;
}

export interface Province {
  id: string;
  name: string;
  owner: Owner;
  troops: number;
  wealth: number; // gold per season
  defense: number; // 0..3 fortification
  loyalty: number; // 0..100
  x: number;
  y: number;
  /** Whether this province already acted this season. */
  acted: boolean;
}

export interface Faction {
  id: FactionId;
  name: string;
  color: string;
  capital: string;
  gold: number;
  alive: boolean;
  blurb: string;
}

export interface GameState {
  seed: number;
  rngState: number;
  year: number;
  seasonIndex: number;
  player: FactionId;
  provinces: Record<string, Province>;
  heroes: Record<string, Hero>;
  factions: Record<FactionId, Faction>;
  /** truces[a][b] = season count remaining (symmetric). */
  truces: Record<string, number>;
  log: string[];
  winner: FactionId | null;
  towerPetitions: number;
  taverenRevealed: number;
  /** Provinces still to act this season, in shuffled order. */
  turnQueue?: string[];
  /** An AI army declared against the player and waiting for the player's answer. */
  pendingDefense?: BattleState;
  /** Lords the player's army took captive, awaiting the player's decision. */
  pendingCaptives?: string[];
  /** The player's captive lords offered back for ransom this season; cleared at the next season turn. */
  ransomOffers?: string[];
  /** Chronicle lines since the last season report was dismissed. */
  seasonLines?: string[];
  /** AI marches on the player since the last season report was dismissed. */
  attacksOnPlayer?: number;
  /** The season has turned and its report has not been dismissed yet. */
  reportDue?: boolean;
}

export type Stance = 'charge' | 'hold' | 'weave' | 'retreat';
export type Side = 'attacker' | 'defender';

export interface ArmySide {
  owner: Owner;
  troops: number;
  heroId: string | null;
  defense: number; // only meaningful for defender
  weaveUsed: boolean;
}

export interface BattleState {
  attacker: ArmySide;
  defender: ArmySide;
  from: string;
  to: string;
  /** Troops the attacker marched with, before any losses. */
  sent: number;
  round: number;
  maxRounds: number;
  over: boolean;
  result: 'attacker' | 'defender' | 'retreat' | null;
  lines: string[];
}
