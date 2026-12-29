import type { Trait } from './types';

/**
 * The setting: which faction, place and lord plays each role in the rules, and every word the
 * player reads that belongs to this world. The rules, AI and UI know only the roles.
 * To change the setting, replace this file, `data.ts` (map and cast) and `looks.ts` (colors and
 * portraits).
 */

export type FactionId = 'andor' | 'cairhien' | 'tear' | 'illian' | 'amadicia' | 'shadow';

/** The enemy of every nation: spawns instead of recruiting, never parleys, cannot be played. */
export const MENACE = 'shadow' satisfies FactionId;
/** Provinces where the menace breeds; its bands dwindle everywhere else. */
export const MENACE_LAIRS = ['blightW', 'blightE'];

/** The neutral power that sends lords to those who petition it. */
export const CONCLAVE = {
  /** Whoever holds the seat petitions for free; any other holder shuts everyone else out. */
  seat: 'tarValon',
  /** Lords it sends, in this order. */
  lords: ['moiraine', 'lan', 'verin'],
  /** The nation too proud to ask. */
  spurnedBy: 'amadicia' satisfies FactionId as FactionId,
};

/** Lords who appear in one province, one each spring from the second year, for whoever holds it. */
export const FATED = { home: 'twoRivers', lords: ['perrin', 'mat', 'rand'] };

/** Hold them all to win. */
export const NATION_CAPITALS = ['caemlyn', 'cairhien', 'tear', 'illian', 'amador'];

/** Each nation's head. A ruler never answers another nation's envoys. */
export const RULERS: Record<FactionId, string> = {
  andor: 'morgase',
  cairhien: 'galldrian',
  tear: 'sunamon',
  illian: 'brend',
  amadicia: 'niall',
  shadow: 'baalzamon',
};

export const START_YEAR = 998;

/** Prefix of everything the game keeps in localStorage. */
export const STORAGE_PREFIX = 'westlands-aflame';

/** Words in games saved before the rules spoke in roles, and what they are called now. */
export const OLD_SAVE_WORDS: Record<string, string> = {
  weaveUsed: 'burstUsed',
  towerPetitions: 'petitions',
  taverenRevealed: 'fatedRevealed',
  taveren: 'fated',
  questioner: 'silencer',
  warder: 'guardian',
  blademaster: 'master',
};

export const TRAIT_LABELS: Record<Trait, string> = {
  fated: "TA'VEREN",
  fear: 'FEAR',
  silencer: 'QUESTIONER',
  guardian: 'WARDER',
  master: 'BLADEMASTER',
};

/** Everything the player reads that belongs to this world. */
export const TEXT = {
  era: 'NE',
  land: 'the Westlands',
  titleHtml: 'WESTLANDS<br><span>AFLAME</span>',
  subtitle: 'A WHEEL OF TIME FAN GAME',
  notice: 'Non-commercial fan project. The Wheel of Time belongs to the estate of Robert Jordan.',
  opening: (nation: string) => `The Wheel turns. You lead ${nation}.`,
  waiting: 'The Wheel turns...',
  playerWins: 'THE WESTLANDS KNEEL TO YOU. THE WHEEL WEAVES YOUR NAME INTO LEGEND.',
  rivalWins: (nation: string) => `${nation} HAS UNITED THE WESTLANDS.`,
  playerFalls: 'YOUR NATION HAS FALLEN. THE WHEEL TURNS ON WITHOUT YOU.',

  /** The burst stance: its button, how a battle line conjugates it, and what it does. */
  burstLabel: 'WEAVE',
  burstVerb: 'weaves',
  burst: (lord: string, losses: number, victims: string) => `${lord} weaves fire and lightning. ${losses} of ${victims}'s soldiers fall.`,
  burstAgain: (when: string) => `RESTING · WEAVES ${when}`,

  menaceTroops: 'Trollocs',
  menaceRests: (place: string) => `Trollocs mass in ${place}.`,
  menaceRecruits: 'The Shadow does not recruit. It spawns.',
  menaceParleys: 'The Shadow does not parley.',

  conclaveTitle: 'THE WHITE TOWER',
  conclaveShort: 'Tower',
  conclaveOffer: (gold: number) => `For ${gold} gold, the Amyrlin may send an Aes Sedai (or a Warder) to your court.`,
  conclaveOurs: 'You hold Tar Valon. The Tower sends aid freely.',
  conclaveTheirs: 'Tar Valon is held by another power.',
  conclaveSends: (lord: string, nation: string) => `The White Tower sends ${lord} to ${nation}.`,
  conclaveArrives: (lord: string, place: string) => `${lord} of the White Tower arrives in ${place}.`,
  conclaveRefusesMenace: 'The Tower would sooner burn.',
  conclaveSpurned: 'The Children would never ask witches for help.',
  conclaveHeld: 'The White Tower is held by another power.',
  conclaveEmpty: 'The Tower has no one left to send.',
  conclavePrice: 'The Tower expects a generous donation.',

  fatedArrives: (lord: string, nation: string) => `The Pattern weaves around Emond's Field. ${lord}, ta'veren, rides for ${nation}.`,
};
