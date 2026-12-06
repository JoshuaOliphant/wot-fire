import type { Faction, FactionId, GameState, Hero, Owner, Province } from './types';

/**
 * A loose, hand-drawn take on the Westlands. Coordinates are in a 1000x700
 * viewBox, north is up. This is fan-made and approximate on purpose.
 */
type ProvSeed = [id: string, name: string, owner: Owner, x: number, y: number, troops: number, wealth: number, defense: number];

const PROVINCES: ProvSeed[] = [
  ['blightW', 'Blasted Lands', 'shadow', 300, 55, 40, 2, 0],
  ['blightE', 'Thakan’dar', 'shadow', 690, 50, 50, 2, 1],
  ['shienar', 'Fal Dara', 'neutral', 600, 150, 55, 6, 2],
  ['caralain', 'Caralain Grass', 'neutral', 400, 210, 12, 4, 0],
  ['tarValon', 'Tar Valon', 'neutral', 620, 260, 70, 10, 3],
  ['baerlon', 'Baerlon', 'andor', 250, 250, 30, 6, 0],
  ['twoRivers', 'Two Rivers', 'andor', 175, 375, 20, 5, 0],
  ['whitebridge', 'Whitebridge', 'andor', 330, 390, 30, 6, 1],
  ['caemlyn', 'Caemlyn', 'andor', 470, 360, 55, 10, 2],
  ['cairhien', 'Cairhien', 'cairhien', 650, 360, 55, 10, 2],
  ['eianrod', 'Eianrod', 'cairhien', 790, 300, 35, 7, 0],
  ['maredo', 'Plains of Maredo', 'illian', 560, 470, 30, 5, 0],
  ['haddon', 'Haddon Mirk', 'tear', 660, 560, 25, 4, 1],
  ['tear', 'Tear', 'tear', 780, 590, 60, 10, 3],
  ['godan', 'Godan', 'tear', 880, 520, 30, 7, 0],
  ['illian', 'Illian', 'illian', 480, 600, 55, 10, 2],
  ['lugard', 'Lugard', 'illian', 360, 500, 30, 6, 0],
  ['jehannah', 'Jehannah', 'amadicia', 120, 470, 35, 6, 1],
  ['amador', 'Amador', 'amadicia', 230, 580, 60, 9, 2],
];

/** Undirected adjacency. Sea, mountains and the Spine are implied by what is missing. */
const EDGES: [string, string][] = [
  ['blightW', 'blightE'],
  ['blightW', 'shienar'],
  ['blightW', 'caralain'],
  ['blightE', 'shienar'],
  ['shienar', 'tarValon'],
  ['shienar', 'caralain'],
  ['tarValon', 'caralain'],
  ['tarValon', 'cairhien'],
  ['tarValon', 'eianrod'],
  ['caralain', 'baerlon'],
  ['caralain', 'caemlyn'],
  ['baerlon', 'twoRivers'],
  ['baerlon', 'whitebridge'],
  ['twoRivers', 'whitebridge'],
  ['twoRivers', 'jehannah'],
  ['whitebridge', 'caemlyn'],
  ['whitebridge', 'lugard'],
  ['caemlyn', 'cairhien'],
  ['caemlyn', 'lugard'],
  ['caemlyn', 'maredo'],
  ['cairhien', 'eianrod'],
  ['cairhien', 'maredo'],
  ['maredo', 'tear'],
  ['maredo', 'illian'],
  ['maredo', 'haddon'],
  ['maredo', 'lugard'],
  ['haddon', 'tear'],
  ['haddon', 'illian'],
  ['tear', 'godan'],
  ['eianrod', 'godan'],
  ['illian', 'lugard'],
  ['lugard', 'jehannah'],
  ['lugard', 'amador'],
  ['jehannah', 'amador'],
];

export const ADJ: Record<string, string[]> = {};
for (const [a, b] of EDGES) {
  (ADJ[a] ??= []).push(b);
  (ADJ[b] ??= []).push(a);
}

/** Decorative, non-playable sites that shape the coastline and mountains in the Voronoi map. */
export const TERRAIN_SITES: { x: number; y: number; kind: 'sea' | 'mountain' }[] = [
  { x: 20, y: 120, kind: 'sea' },
  { x: 30, y: 300, kind: 'sea' },
  { x: 20, y: 560, kind: 'sea' },
  { x: 110, y: 670, kind: 'sea' },
  { x: 360, y: 690, kind: 'sea' },
  { x: 600, y: 690, kind: 'sea' },
  { x: 700, y: 680, kind: 'sea' },
  { x: 960, y: 650, kind: 'sea' },
  { x: 150, y: 140, kind: 'mountain' },
  { x: 140, y: 20, kind: 'mountain' },
  { x: 500, y: 25, kind: 'mountain' },
  { x: 880, y: 30, kind: 'mountain' },
  { x: 910, y: 170, kind: 'mountain' },
  { x: 960, y: 340, kind: 'mountain' },
];

export const FACTIONS: Record<FactionId, Omit<Faction, 'gold' | 'alive'>> = {
  andor: {
    id: 'andor',
    name: 'Andor',
    color: '#b8322a',
    capital: 'caemlyn',
    blurb: 'The Lion Throne. Rich, central, and surrounded. The Two Rivers stirs.',
  },
  cairhien: {
    id: 'cairhien',
    name: 'Cairhien',
    color: '#d9a62e',
    capital: 'cairhien',
    blurb: 'Masters of Daes Dae’mar. Small, wealthy, and next door to Tar Valon.',
  },
  tear: {
    id: 'tear',
    name: 'Tear',
    color: '#3d4a6b',
    capital: 'tear',
    blurb: 'The Stone has never fallen. Strong walls, slow to grow.',
  },
  illian: {
    id: 'illian',
    name: 'Illian',
    color: '#2f8a4f',
    capital: 'illian',
    blurb: 'The Companions and a Lord Brend whose strength seems... unnatural.',
  },
  amadicia: {
    id: 'amadicia',
    name: 'Amadicia',
    color: '#c9c6bb',
    capital: 'amador',
    blurb: 'The Children of the Light. Their Questioners blunt any channeler.',
  },
  shadow: {
    id: 'shadow',
    name: 'The Shadow',
    color: '#3a1020',
    capital: 'blightE',
    blurb: 'Trollocs pour from the Blight every season. They never parley.',
  },
};

type HeroSeed = [id: string, name: string, title: string, owner: Owner, location: string | null, war: number, power: number, traits?: Hero['traits']];

const HEROES: HeroSeed[] = [
  ['morgase', 'Morgase', 'Queen of Andor', 'andor', 'caemlyn', 5, 2],
  ['bryne', 'Gareth Bryne', 'Captain-General', 'andor', 'whitebridge', 9, 0, ['blademaster']],
  ['elayne', 'Elayne', 'Daughter-Heir', 'andor', 'baerlon', 3, 7],
  ['galldrian', 'Galldrian', 'King of Cairhien', 'cairhien', 'cairhien', 4, 0],
  ['barthanes', 'Barthanes', 'Lord of House Damodred', 'cairhien', 'eianrod', 5, 0],
  ['sunamon', 'Sunamon', 'High Lord of Tear', 'tear', 'tear', 5, 0],
  ['rodrivar', 'Rodrivar', 'Captain of the Defenders', 'tear', 'haddon', 7, 0, ['blademaster']],
  ['brend', 'Lord Brend', 'Lord of Illian', 'illian', 'illian', 8, 9],
  ['gregorin', 'Gregorin', 'Council of Nine', 'illian', 'lugard', 5, 0],
  ['niall', 'Pedron Niall', 'Lord Captain Commander', 'amadicia', 'amador', 8, 0],
  ['asunawa', 'Asunawa', 'High Inquisitor', 'amadicia', 'jehannah', 4, 0, ['questioner']],
  ['baalzamon', 'Ba’alzamon', 'Heart of the Dark', 'shadow', 'blightE', 7, 10],
  ['fade', 'The Eyeless', 'Myrddraal', 'shadow', 'blightW', 7, 0, ['fear']],
  // Recruited from the White Tower by petition, in this order.
  ['moiraine', 'Moiraine', 'Aes Sedai of the Blue', 'neutral', null, 4, 8],
  ['lan', 'Lan', 'Warder, uncrowned king', 'neutral', null, 10, 0, ['warder', 'blademaster']],
  ['verin', 'Verin', 'Aes Sedai of the Brown', 'neutral', null, 2, 7],
  // Revealed to whoever holds the Two Rivers, one per year.
  ['perrin', 'Perrin', 'Wolfbrother', 'neutral', null, 8, 0, ['taveren']],
  ['mat', 'Mat', 'Gambler of the Band', 'neutral', null, 8, 0, ['taveren']],
  ['rand', 'Rand', 'The Dragon Reborn', 'neutral', null, 7, 10, ['taveren', 'blademaster']],
];

/** Each nation's head. A ruler never answers another nation's envoys. */
export const RULERS: Record<FactionId, string> = {
  andor: 'morgase',
  cairhien: 'galldrian',
  tear: 'sunamon',
  illian: 'brend',
  amadicia: 'niall',
  shadow: 'baalzamon',
};

export const TOWER_RECRUITS = ['moiraine', 'lan', 'verin'];
export const TAVEREN = ['perrin', 'mat', 'rand'];

export function newGame(player: FactionId, seed = Date.now() % 2147483647): GameState {
  const provinces: Record<string, Province> = {};
  for (const [id, name, owner, x, y, troops, wealth, defense] of PROVINCES) {
    provinces[id] = { id, name, owner, x, y, troops, wealth, defense, loyalty: 70, acted: false };
  }
  const heroes: Record<string, Hero> = {};
  for (const [id, name, title, owner, location, war, power, traits = []] of HEROES) {
    heroes[id] = { id, name, title, owner, location, war, power, traits: [...traits] };
  }
  const factions = {} as Record<FactionId, Faction>;
  for (const f of Object.values(FACTIONS)) {
    factions[f.id] = { ...f, gold: f.id === 'shadow' ? 0 : 120, alive: true };
  }
  return {
    seed,
    rngState: seed,
    year: 998,
    seasonIndex: 0,
    player,
    provinces,
    heroes,
    factions,
    truces: {},
    log: [`The Wheel turns. You lead ${factions[player].name}.`],
    winner: null,
    towerPetitions: 0,
    taverenRevealed: 0,
  };
}
