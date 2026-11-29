/**
 * Everything that makes the game look 16-bit: a low-resolution raster of the map in a
 * limited palette, procedural pixel portraits, and tiny army sprites. All drawn on
 * canvases at native size and scaled up with `image-rendering: pixelated`.
 */
import { TERRAIN_SITES } from './data';
import type { GameState, Hero, Owner } from './types';

export const SCALE = 4; // world units per map pixel
export const RW = 250; // raster size in pixels (1000x700 world)
export const RH = 175;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Each owner gets a three-step ramp: highlight, base, shadow. */
export const RAMPS: Record<Owner, [string, string, string]> = {
  andor: ['#f08070', '#c83c30', '#701c20'],
  cairhien: ['#f8e070', '#d8a028', '#7c5010'],
  tear: ['#9ca8e0', '#5060a8', '#26285c'],
  illian: ['#90e070', '#40a040', '#1c5428'],
  amadicia: ['#ffffff', '#d0ccc0', '#787068'],
  shadow: ['#a05878', '#5c2040', '#28081c'],
  neutral: ['#d8c898', '#a89468', '#5c4c30'],
};

const SEA: RGB[] = [hex('#2848a0'), hex('#203c88'), hex('#5878d0')]; // base, deep, foam
const PEAK: RGB[] = [hex('#a09078'), hex('#706050'), hex('#40342c'), hex('#f0f0f8')]; // rock, shade, dark, snow
const INK = hex('#100818');
const GOLD = hex('#f8d040');
const RED = hex('#ff3030');

/** Cheap deterministic hash noise in [0,1). */
function noise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Smooth value noise in [0,1). */
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = noise(xi, yi);
  const b = noise(xi + 1, yi);
  const c = noise(xi, yi + 1);
  const d = noise(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// ---------- map ----------

export interface MapGrid {
  /** For each raster pixel, an index into `sites`. */
  cell: Int16Array;
  /** Province id for province sites, otherwise 'sea' | 'mountain'. */
  sites: { id: string; kind: 'province' | 'sea' | 'mountain'; x: number; y: number }[];
}

export function buildGrid(state: GameState): MapGrid {
  const sites: MapGrid['sites'] = [
    ...Object.values(state.provinces).map((p) => ({ id: p.id, kind: 'province' as const, x: p.x, y: p.y })),
    ...TERRAIN_SITES.map((t, i) => ({ id: `${t.kind}${i}`, kind: t.kind, x: t.x, y: t.y })),
  ];
  const cell = new Int16Array(RW * RH);
  for (let py = 0; py < RH; py++) {
    for (let px = 0; px < RW; px++) {
      // warp the sample point with smooth noise so borders wander like a hand-drawn map
      const jx = (vnoise(px / 7, py / 7) - 0.5) * 34 + (vnoise(px / 2.5 + 40, py / 2.5) - 0.5) * 8;
      const jy = (vnoise(px / 7 + 90, py / 7 + 30) - 0.5) * 34 + (vnoise(px / 2.5, py / 2.5 + 70) - 0.5) * 8;
      const x = (px + 0.5) * SCALE + jx;
      const y = (py + 0.5) * SCALE + jy;
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < sites.length; i++) {
        const dx = sites[i].x - x;
        const dy = sites[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      cell[py * RW + px] = best;
    }
  }
  return { cell, sites };
}

export interface Highlights {
  selected: string | null;
  enemyTargets: Set<string>;
  friendTargets: Set<string>;
  acted: Set<string>;
}

/** Paint the map raster for the current ownership and highlights. Returns a PNG data URL. */
export function paintMap(state: GameState, g: MapGrid, hl: Highlights): string {
  const cv = document.createElement('canvas');
  cv.width = RW;
  cv.height = RH;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(RW, RH);
  const d = img.data;
  const ramps: Record<string, RGB[]> = {};
  for (const [o, r] of Object.entries(RAMPS)) ramps[o] = r.map(hex);

  const siteAt = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= RW || py >= RH) return null;
    return g.sites[g.cell[py * RW + px]];
  };
  const ownerOf = (s: MapGrid['sites'][number]) => (s.kind === 'province' ? state.provinces[s.id].owner : s.kind);

  for (let py = 0; py < RH; py++) {
    for (let px = 0; px < RW; px++) {
      const s = g.sites[g.cell[py * RW + px]];
      let c: RGB;
      const n = noise(px, py);
      const nb = [siteAt(px + 1, py), siteAt(px - 1, py), siteAt(px, py + 1), siteAt(px, py - 1)];
      if (s.kind === 'sea') {
        const nearLand = nb.some((o) => o && o.kind !== 'sea');
        if (nearLand) c = SEA[2];
        else if ((px + (py >> 1) * 3) % 13 === 0 && py % 4 === 0) c = SEA[2];
        else c = (px + py) % 2 === 0 && n < 0.35 ? SEA[1] : SEA[0];
      } else if (s.kind === 'mountain') {
        c = n < 0.06 ? PEAK[1] : PEAK[0];
        if (nb.some((o) => o && o.kind === 'sea')) c = INK;
      } else {
        const p = state.provinces[s.id];
        const ramp = ramps[p.owner];
        const dim = hl.acted.has(s.id);
        c = ramp[1];
        // sparse grass tufts: a light pixel with a shadow under it
        if (n < 0.025) c = ramp[0];
        else if (noise(px, py - 1) < 0.025) c = ramp[2];
        if (dim && (px + py) % 2 === 0) c = ramp[2];
        // borders: ink between nations and at the coast, shadow between your own provinces
        const edge = [nb[0], nb[2]].find((o) => o && o.id !== s.id) ?? (hl.selected === s.id || hl.enemyTargets.has(s.id) || hl.friendTargets.has(s.id) ? nb.find((o) => o && o.id !== s.id) : undefined);
        if (edge) {
          const sameOwner = edge.kind === 'province' && ownerOf(edge) === p.owner;
          c = sameOwner ? ramp[2] : INK;
          if (hl.selected === s.id) c = GOLD;
          else if (hl.enemyTargets.has(s.id)) c = (px + py) % 4 < 2 ? RED : INK;
          else if (hl.friendTargets.has(s.id)) c = (px + py) % 4 < 2 ? GOLD : INK;
        }
      }
      const i = (py * RW + px) * 4;
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // stamp little peaks on the mountains
  for (let py = 2; py < RH - 3; py += 5) {
    for (let px = 3 + (Math.floor(py / 5) % 2) * 4; px < RW - 4; px += 8) {
      const s = siteAt(px, py);
      if (!s || s.kind !== 'mountain' || siteAt(px + 3, py + 3)?.kind !== 'mountain' || siteAt(px - 3, py + 3)?.kind !== 'mountain') continue;
      drawPeak(ctx, px, py);
    }
  }
  return cv.toDataURL();
}

function drawPeak(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const rows = ['   ##   ', '  #ws#  ', ' #rrss# ', '#rrrsss#'];
  const col: Record<string, RGB> = { '#': PEAK[2], w: PEAK[3], r: PEAK[0], s: PEAK[1] };
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === ' ') return;
      const c = col[ch];
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.fillRect(x - 4 + i, y + j, 1, 1);
    }),
  );
}

// ---------- portraits ----------

type HairStyle = 'short' | 'long' | 'bald' | 'hood' | 'crown' | 'beard' | 'helm';
interface Look {
  skin: string;
  hair: string;
  style: HairStyle;
  cloth: string;
  accent: string;
  eyes?: string;
  aura?: string;
}

const LOOKS: Record<string, Look> = {
  morgase: { skin: '#f0c8a0', hair: '#e8b030', style: 'crown', cloth: '#c83c30', accent: '#f8f0e0' },
  bryne: { skin: '#d8a880', hair: '#a0a0a0', style: 'beard', cloth: '#c83c30', accent: '#d0d0d8' },
  elayne: { skin: '#f8d8b8', hair: '#e89838', style: 'long', cloth: '#f8f0f0', accent: '#c83c30', aura: '#a0e0ff' },
  galldrian: { skin: '#e8c098', hair: '#302018', style: 'crown', cloth: '#d8a028', accent: '#203048' },
  barthanes: { skin: '#e8c098', hair: '#403020', style: 'short', cloth: '#30a040', accent: '#d8a028' },
  sunamon: { skin: '#c89870', hair: '#181010', style: 'beard', cloth: '#202020', accent: '#d8a028' },
  rodrivar: { skin: '#c08860', hair: '#585868', style: 'helm', cloth: '#202020', accent: '#d8a028' },
  brend: { skin: '#e0b090', hair: '#685040', style: 'short', cloth: '#40a040', accent: '#f8d040', eyes: '#f8f8f8', aura: '#ff6060' },
  gregorin: { skin: '#d8a880', hair: '#706050', style: 'beard', cloth: '#40a040', accent: '#f8f0e0' },
  niall: { skin: '#e0c0a0', hair: '#e8e8e8', style: 'short', cloth: '#f0f0f0', accent: '#f8d040' },
  asunawa: { skin: '#d8b8a0', hair: '#a8a8a8', style: 'bald', cloth: '#f0f0f0', accent: '#d02020' },
  baalzamon: { skin: '#381820', hair: '#100810', style: 'hood', cloth: '#200810', accent: '#d02020', eyes: '#ff8020', aura: '#ff4020' },
  fade: { skin: '#e8e8f0', hair: '#101010', style: 'hood', cloth: '#101018', accent: '#303040', eyes: '#e8e8f0' },
  moiraine: { skin: '#f0d0b0', hair: '#201810', style: 'long', cloth: '#3050c0', accent: '#a0c8ff', aura: '#a0e0ff' },
  lan: { skin: '#c8a080', hair: '#383028', style: 'short', cloth: '#708070', accent: '#a0b0a0' },
  verin: { skin: '#e0b898', hair: '#806048', style: 'short', cloth: '#806040', accent: '#c0a070', aura: '#a0e0ff' },
  perrin: { skin: '#c89868', hair: '#503820', style: 'beard', cloth: '#806030', accent: '#f8d040', eyes: '#f8d040' },
  mat: { skin: '#e0b890', hair: '#583820', style: 'short', cloth: '#304060', accent: '#c0a050' },
  rand: { skin: '#f0c8a0', hair: '#c05020', style: 'short', cloth: '#c02020', accent: '#f8d040', eyes: '#80b0c0', aura: '#ffffff' },
};

const portraitCache = new Map<string, string>();

export function portrait(h: Hero): string {
  const hit = portraitCache.get(h.id);
  if (hit) return hit;
  const look = LOOKS[h.id] ?? { skin: '#e0b890', hair: '#504030', style: 'short', cloth: '#808080', accent: '#c0c0c0' };
  const cv = document.createElement('canvas');
  cv.width = 16;
  cv.height = 16;
  const ctx = cv.getContext('2d')!;
  const px = (x: number, y: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, 1);
  };
  const rect = (x: number, y: number, w: number, hgt: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, hgt);
  };
  const shade = (c: string, k: number) => {
    const [r, g, b] = hex(c);
    return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
  };

  rect(0, 0, 16, 16, '#141c48');
  for (let y = 0; y < 16; y += 2) for (let x = y % 4 === 0 ? 0 : 1; x < 16; x += 2) px(x, y, '#1a2458');
  if (look.aura) for (const [x, y] of [[3, 3], [12, 2], [2, 7], [13, 6], [4, 1], [11, 9], [1, 10], [14, 11]]) px(x, y, look.aura);

  // shoulders and body
  rect(2, 13, 12, 3, look.cloth);
  rect(3, 12, 10, 1, look.cloth);
  rect(2, 15, 12, 1, shade(look.cloth, 0.7));
  rect(6, 12, 4, 1, look.accent);
  px(7, 13, look.accent);
  px(8, 13, look.accent);
  // neck and head
  rect(7, 11, 2, 1, shade(look.skin, 0.8));
  rect(5, 4, 6, 7, look.skin);
  px(5, 4, '#141c48');
  px(10, 4, '#141c48');
  rect(5, 10, 1, 1, shade(look.skin, 0.85));
  rect(10, 10, 1, 1, shade(look.skin, 0.85));
  rect(10, 5, 1, 5, shade(look.skin, 0.85));
  // eyes and mouth
  if (h.id !== 'fade') {
    px(6, 7, look.eyes ?? '#181018');
    px(9, 7, look.eyes ?? '#181018');
  }
  rect(7, 9, 2, 1, shade(look.skin, 0.7));

  const hair = look.hair;
  switch (look.style) {
    case 'short':
      rect(5, 3, 6, 2, hair);
      px(5, 5, hair);
      px(10, 5, hair);
      break;
    case 'long':
      rect(5, 3, 6, 2, hair);
      rect(4, 4, 1, 8, hair);
      rect(11, 4, 1, 8, hair);
      px(5, 5, hair);
      px(10, 5, hair);
      break;
    case 'beard':
      rect(5, 3, 6, 2, hair);
      rect(5, 9, 6, 2, hair);
      px(7, 9, shade(look.skin, 0.7));
      px(8, 9, shade(look.skin, 0.7));
      break;
    case 'crown':
      rect(5, 3, 6, 2, hair);
      rect(4, 4, 1, 6, hair);
      rect(11, 4, 1, 6, hair);
      rect(5, 2, 6, 1, '#f8d040');
      px(5, 1, '#f8d040');
      px(7, 1, '#f8d040');
      px(8, 1, '#f8d040');
      px(10, 1, '#f8d040');
      px(7, 2, '#e02040');
      break;
    case 'hood':
      rect(4, 2, 8, 2, look.cloth);
      rect(4, 4, 1, 8, look.cloth);
      rect(11, 4, 1, 8, look.cloth);
      rect(5, 4, 6, 1, shade(look.cloth, 0.6));
      break;
    case 'helm':
      rect(4, 2, 8, 3, hair);
      rect(4, 5, 1, 4, hair);
      rect(11, 5, 1, 4, hair);
      rect(5, 4, 6, 1, shade(hair, 0.6));
      px(7, 1, look.accent);
      px(8, 1, look.accent);
      break;
    case 'bald':
      rect(5, 4, 6, 1, shade(look.skin, 1.05));
      px(5, 6, hair);
      px(10, 6, hair);
      break;
  }
  // a crook on the High Inquisitor's cloak
  if (h.traits.includes('questioner')) {
    px(4, 13, '#d02020');
    px(4, 14, '#d02020');
    px(3, 12, '#d02020');
    px(4, 12, '#d02020');
  }
  const url = cv.toDataURL();
  portraitCache.set(h.id, url);
  return url;
}

// ---------- army sprites ----------

const spriteCache = new Map<string, string>();

/** An 8x8 soldier (or Trolloc) in the owner's colors, facing right or left. */
export function soldier(owner: Owner, facingLeft: boolean): string {
  const key = `${owner}:${facingLeft}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const [hi, base, dark] = RAMPS[owner];
  const art =
    owner === 'shadow'
      ? ['h....h..', '.kkkk...', '.kekk.s.', 'bbbbb.s.', 'bbbbbbs.', '.bbbb.s.', '.b..b...', 'dd..dd..']
      : ['..ccc...', '..kkk..s', '..kek..s', '.bbbbb.s', 'b.bhb.ss', '..bbb..s', '..b.b...', '.dd.dd..'];
  const col: Record<string, string> = {
    c: base,
    h: owner === 'shadow' ? '#d8d0b0' : hi,
    k: owner === 'shadow' ? '#685848' : '#f0c8a0',
    e: owner === 'shadow' ? '#ff4020' : '#181018',
    b: base,
    d: dark,
    s: '#d0d8e8',
  };
  const cv = document.createElement('canvas');
  cv.width = 8;
  cv.height = 8;
  const ctx = cv.getContext('2d')!;
  art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = col[ch];
      ctx.fillRect(facingLeft ? 7 - x : x, y, 1, 1);
    }),
  );
  const url = cv.toDataURL();
  spriteCache.set(key, url);
  return url;
}
