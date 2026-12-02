import { Rectangle, Texture } from 'pixi.js';
import { type ResourceInfo, RESOURCES } from '../sim/rules/resources';
import { UNIT_TYPES } from '../sim/rules/units';
import { drawUnitGlyph } from './unitIcons';

const CELL = 64;
const RING = ['#7bd35a', '#c07cf0', '#ef6b5b']; // bonus, luxury, strategic
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

function atlasCanvas(cells: number, cols = 8): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; cols: number } {
  const rows = Math.ceil(cells / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  return { canvas, ctx, cols };
}

function slice(canvas: HTMLCanvasElement, cols: number, count: number): Texture[] {
  const base = Texture.from(canvas);
  return Array.from({ length: count }, (_, id) =>
    new Texture({ source: base.source, frame: new Rectangle((id % cols) * CELL, Math.floor(id / cols) * CELL, CELL, CELL) }),
  );
}

/** Fill of developed resources: the kind's color darkened so the symbol stays readable. */
const FILL = ['#2f6b22', '#5e3482', '#7a2d24'];
/** "Developed" badge (like --accent in the stylesheet). */
const BADGE = '#ffd54a';

/** Atlas index of the developed variant: `IMPROVED_OFFSET + resource ID`. */
export const IMPROVED_OFFSET = RESOURCES.length;

function drawResourceBadge(ctx: CanvasRenderingContext2D, x: number, y: number, res: ResourceInfo, improved: boolean): void {
  ctx.beginPath();
  ctx.arc(x, y, CELL * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = improved ? FILL[res.kind] : 'rgba(12, 18, 32, 0.78)';
  ctx.fill();
  ctx.lineWidth = CELL * (improved ? 0.08 : 0.06);
  ctx.strokeStyle = RING[res.kind];
  ctx.stroke();
  ctx.fillText(res.icon, x, y + CELL * 0.03);
  if (!improved) return;
  // Golden dot with a check mark at the bottom right (as a path so it looks the same everywhere).
  const bx = x + CELL * 0.3;
  const by = y + CELL * 0.3;
  const r = CELL * 0.17;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fillStyle = BADGE;
  ctx.fill();
  ctx.lineWidth = CELL * 0.035;
  ctx.strokeStyle = '#141820';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bx - r * 0.5, by + r * 0.02);
  ctx.lineTo(bx - r * 0.12, by + r * 0.42);
  ctx.lineTo(bx + r * 0.52, by - r * 0.38);
  ctx.lineWidth = CELL * 0.055;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Resource symbols as a single texture atlas (one upload, all sprites batch into one draw call).
 * Two cells per resource: untouched (index = ID) and developed (`IMPROVED_OFFSET + ID`).
 * Placeholder emojis in a badge – to be replaced by our own artwork in M9.
 */
export function createResourceAtlas(): Texture[] {
  const count = 2 * RESOURCES.length;
  const { canvas, ctx, cols } = atlasCanvas(count);
  ctx.font = `${CELL * 0.5}px ${EMOJI_FONT}`;
  for (let k = 0; k < count; k++) {
    const res = RESOURCES[k % RESOURCES.length];
    if (!res) continue;
    const x = (k % cols) * CELL + CELL / 2;
    const y = Math.floor(k / cols) * CELL + CELL / 2;
    drawResourceBadge(ctx, x, y, res, k >= IMPROVED_OFFSET);
  }
  return slice(canvas, cols, count);
}

export interface UnitAtlas {
  /** White disc with a dark rim – tinted in the player color. */
  disc: Texture;
  /** Small white dot (movement indicator, counter background). */
  dot: Texture;
  /** Shield symbol for fortified units. */
  shield: Texture;
  /** Symbol per unit type, light ink (for dark player colors). */
  types: Texture[];
  /** Symbol per unit type, dark ink (for light player colors, see inkOn). */
  typesDark: Texture[];
  /** Soft ground spot under the figures (tinted in the player color). */
  ground: Texture;
}

export function createUnitAtlas(): UnitAtlas {
  const count = 4 + 2 * UNIT_TYPES.length;
  const { canvas, ctx, cols } = atlasCanvas(count);
  const at = (k: number) => [(k % cols) * CELL + CELL / 2, Math.floor(k / cols) * CELL + CELL / 2] as const;

  let [x, y] = at(0);
  ctx.beginPath();
  ctx.arc(x, y, CELL * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = CELL * 0.07;
  ctx.strokeStyle = '#141820';
  ctx.stroke();

  [x, y] = at(1);
  ctx.beginPath();
  ctx.arc(x, y, CELL * 0.4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  [x, y] = at(2);
  ctx.font = `${CELL * 0.62}px ${EMOJI_FONT}`;
  ctx.fillText('🛡️', x, y + CELL * 0.04);

  // Soft ground shadow: opaque inside, fading outwards.
  [x, y] = at(3);
  const grad = ctx.createRadialGradient(x, y, 0, x, y, CELL * 0.48);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(x - CELL / 2, y - CELL / 2, CELL, CELL);

  // Our own pictograms instead of emojis (M9).
  UNIT_TYPES.forEach((t, k) => {
    [x, y] = at(4 + k);
    drawUnitGlyph(ctx, t.key, x, y, CELL * 0.62);
    [x, y] = at(4 + UNIT_TYPES.length + k);
    drawUnitGlyph(ctx, t.key, x, y, CELL * 0.62, 'dark');
  });

  const tex = slice(canvas, cols, count);
  const n = UNIT_TYPES.length;
  return { disc: tex[0], dot: tex[1], shield: tex[2], ground: tex[3], types: tex.slice(4, 4 + n), typesDark: tex.slice(4 + n) };
}

export const ICON_CELL = CELL;
