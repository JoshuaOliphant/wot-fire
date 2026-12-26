import { STORAGE_PREFIX } from './setting';

/** Tiny square-wave sound effects in the spirit of a 16-bit sound chip. */
let ctx: AudioContext | null = null;
let muted = false;
const KEY = `${STORAGE_PREFIX}-muted`;

try {
  muted = localStorage.getItem(KEY) === '1';
} catch {
  /* storage blocked */
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!muted) play('select');
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.06) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noiseBurst(start: number, dur: number, vol = 0.08) {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const ch = buf.getChannelData(0);
  // 1-bit noise, like an old chip's noise channel
  for (let i = 0; i < len; i++) ch[i] = (Math.random() < 0.5 ? -1 : 1) * (1 - i / len);
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

const N = { C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, G4: 392, C4: 262, E4: 330 };

export type Sfx = 'select' | 'confirm' | 'error' | 'march' | 'hit' | 'burst' | 'victory' | 'defeat' | 'season';

export function play(s: Sfx) {
  if (muted) return;
  switch (s) {
    case 'select':
      tone(N.A5, 0, 0.05);
      break;
    case 'confirm':
      tone(N.C6, 0, 0.06);
      tone(N.E6, 0.06, 0.08);
      break;
    case 'error':
      tone(110, 0, 0.15, 'square', 0.05);
      break;
    case 'march':
      for (let i = 0; i < 4; i++) noiseBurst(i * 0.12, 0.05, 0.06);
      break;
    case 'hit':
      noiseBurst(0, 0.12, 0.1);
      tone(N.C4, 0, 0.1, 'triangle', 0.08);
      break;
    case 'burst':
      [N.C5, N.E5, N.G5, N.C6, N.E6].forEach((f, i) => tone(f, i * 0.04, 0.12, 'square', 0.05));
      noiseBurst(0.22, 0.3, 0.07);
      break;
    case 'victory':
      [N.C5, N.E5, N.G5].forEach((f, i) => tone(f, i * 0.12, 0.1));
      tone(N.C6, 0.36, 0.4);
      tone(N.G4, 0.36, 0.4, 'triangle', 0.06);
      break;
    case 'defeat':
      [N.E5, N.D5, N.C5].forEach((f, i) => tone(f, i * 0.18, 0.16, 'triangle', 0.07));
      tone(N.E4, 0.54, 0.5, 'triangle', 0.07);
      break;
    case 'season':
      tone(N.G5, 0, 0.08);
      tone(N.C6, 0.09, 0.18);
      break;
  }
}
