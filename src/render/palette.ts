import { t } from '../i18n';
import { Feature, Relief, Terrain } from '../sim/rules/terrain';
import { mix } from './color';

/** Base colors per terrain ID (order as Terrain in rules/terrain.ts). */
export const TERRAIN_COLOR: readonly number[] = [
  0x1b4a80, // ocean
  0x2e75ad, // coast
  0x5c9a3c, // grassland
  0xa59b52, // plains
  0xd8c17f, // desert
  0x8b9884, // tundra
  0xe4ebef, // snow
  0x3d8fc6, // lake
];

export const ICE_COLOR = 0xdce9f1;
export const ROCK_COLOR = 0x7a7065;
export const FLOODPLAIN_COLOR = 0x9fae5a;
export const RIVER_COLOR = 0x3f92d2;
export const BACKGROUND = 0x0a1020;

/** Player colors (slot = Player.color; count = PLAYER_COLOR_COUNT). */
export const PLAYER_COLORS: readonly number[] = [
  0xe8453c, 0x4482ee, 0xf2c230, 0x9b4de0, 0x2fbf71, 0xf07f2a, 0x29c7d4, 0xe04da6, 0xf5f5f5, 0x7a5230, 0xa9d63a, 0x2a3f9e,
  // 12–17: base colors of the European civilizations (French … Portuguese) and a spare
  0xb39ddb, 0x8a8f98, 0x9e1b32, 0xf4a582, 0x1b6e3a, 0x8ecbf0,
  // 18–23: only for city-states once the colors above are taken (not offered in the color choice)
  0xc8a951, 0x5e7024, 0x00796b, 0xa0561a, 0x6d2e5b, 0x98e2c6,
];
/** Names of the player colors (selection before the game starts, screen readers). */
export const PLAYER_COLOR_NAMES: readonly string[] = [
  'Red', 'Blue', 'Yellow', 'Violet', 'Green', 'Orange', 'Turquoise', 'Pink', 'White', 'Brown', 'Light green', 'Navy blue',
  'Lavender', 'Gray', 'Dark red', 'Salmon', 'Dark green', 'Sky blue',
];
const COLOR_KEYS = ['red', 'blue', 'yellow', 'violet', 'green', 'orange', 'turquoise', 'pink', 'white', 'brown', 'lightGreen', 'navy',
  'lavender', 'gray', 'darkRed', 'salmon', 'darkGreen', 'skyBlue'] as const;

/** Name of a player color (palette slot) in the current language; PLAYER_COLOR_NAMES stays English (stories). */
export function playerColorName(slot: number): string {
  const key = COLOR_KEYS[slot];
  return key ? t(`color.${key}`) : PLAYER_COLOR_NAMES[slot] ?? '';
}
export const BARBARIAN_COLOR = 0x2a2a2e;

let barbarianId = -1;

/** Player ID of the raiders (comes with every game view from the worker). */
export function setBarbarianId(id: number): void {
  barbarianId = id;
}

/** Color scheme with more distinguishable colors for color vision deficiency (based on Okabe-Ito, extended). */
export const COLORBLIND_COLORS: readonly number[] = [
  0xe69f00, 0x56b4e9, 0x009e73, 0xf0e442, 0x0072b2, 0xd55e00, 0xcc79a7, 0xffffff, 0x8a6d3b, 0x9aa0a6, 0x6a3d9a, 0xb2df8a,
  0x882255, 0x44aa99, 0x999933, 0x332288, 0xddcc77, 0xaa4499,
  0xe5c494, 0x66a61e, 0x1b9e77, 0xbf8a30, 0x625ca6, 0xb3e2cd,
];
let colorblind = false;
export function setColorblind(on: boolean): void {
  colorblind = on;
}

let slots: readonly (number | undefined)[] = [];

/** Color slot per player ID (civilization; comes with every game view). Without a slot the ID applies. */
export function setPlayerSlots(s: readonly (number | undefined)[]): void {
  slots = s;
}

export function playerColor(owner: number): number {
  if (owner === barbarianId) return BARBARIAN_COLOR;
  const pal = colorblind ? COLORBLIND_COLORS : PLAYER_COLORS;
  return pal[(slots[owner] ?? owner) % pal.length];
}

/** Dark ink used on light backgrounds (same as the badge outlines). */
export const DARK_INK = 0x141820;
export const LIGHT_INK = 0xffffff;

/** Relative luminance after WCAG 2 (0 = black, 1 = white). */
export function luminance(color: number): number {
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch((color >> 16) & 255) + 0.7152 * ch((color >> 8) & 255) + 0.0722 * ch(color & 255);
}

/** WCAG contrast ratio of two colors (1–21). */
export function contrastRatio(a: number, b: number): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Symbols and numbers on a colored background (unit badges, city size): light on dark colors, dark on light ones –
 * whichever has the higher contrast (accessibility).
 */
export function inkOn(background: number): 'light' | 'dark' {
  return contrastRatio(background, LIGHT_INK) >= contrastRatio(background, DARK_INK) ? 'light' : 'dark';
}

export function inkColor(background: number): number {
  return inkOn(background) === 'light' ? LIGHT_INK : DARK_INK;
}

/** Color of a palette slot (selection before the game starts). */
export function slotColor(slot: number): number {
  const pal = colorblind ? COLORBLIND_COLORS : PLAYER_COLORS;
  return pal[slot % pal.length];
}

/** Surface color of a tile without shading (for minimap and renderer). */
export function surfaceColor(terrain: number, relief: number, feature: number): number {
  if (feature === Feature.Ice) return ICE_COLOR;
  if (feature === Feature.Floodplain) return FLOODPLAIN_COLOR;
  let c = TERRAIN_COLOR[terrain];
  if (relief === Relief.Mountain) c = mix(c, ROCK_COLOR, 0.55);
  return c;
}

/** Color on the minimap (vegetation visible, mountains emphasized). */
export function minimapColor(terrain: number, relief: number, feature: number): number {
  if (relief === Relief.Mountain) return 0x8d8478;
  if (feature === Feature.Forest) return mix(TERRAIN_COLOR[terrain], 0x1f4d24, 0.5);
  if (feature === Feature.Jungle) return 0x2a6b2c;
  if (terrain === Terrain.Lake) return 0x4a9fd6;
  return surfaceColor(terrain, relief, feature);
}
