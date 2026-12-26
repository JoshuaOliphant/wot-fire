import type { Owner } from './types';

/** How this setting looks: nation colors and one portrait recipe per lord, painted by `pixel.ts`. */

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

type HairStyle = 'short' | 'long' | 'bald' | 'hood' | 'crown' | 'beard' | 'helm';
export interface Look {
  skin: string;
  hair: string;
  style: HairStyle;
  cloth: string;
  accent: string;
  eyes?: string;
  aura?: string;
  /** A face with no eyes. */
  eyeless?: boolean;
}

export const LOOKS: Record<string, Look> = {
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
  fade: { skin: '#e8e8f0', hair: '#101010', style: 'hood', cloth: '#101018', accent: '#303040', eyeless: true },
  moiraine: { skin: '#f0d0b0', hair: '#201810', style: 'long', cloth: '#3050c0', accent: '#a0c8ff', aura: '#a0e0ff' },
  lan: { skin: '#c8a080', hair: '#383028', style: 'short', cloth: '#708070', accent: '#a0b0a0' },
  verin: { skin: '#e0b898', hair: '#806048', style: 'short', cloth: '#806040', accent: '#c0a070', aura: '#a0e0ff' },
  perrin: { skin: '#c89868', hair: '#503820', style: 'beard', cloth: '#806030', accent: '#f8d040', eyes: '#f8d040' },
  mat: { skin: '#e0b890', hair: '#583820', style: 'short', cloth: '#304060', accent: '#c0a050' },
  rand: { skin: '#f0c8a0', hair: '#c05020', style: 'short', cloth: '#c02020', accent: '#f8d040', eyes: '#80b0c0', aura: '#ffffff' },
};

/** Worn on a silencer's cloak: here, the Questioners' red crook. */
export const SILENCER_BADGE = { color: '#d02020', pixels: [[4, 13], [4, 14], [3, 12], [4, 12]] };
