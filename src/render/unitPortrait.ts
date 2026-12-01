import { UNIT_TYPES } from '../sim/rules/units';
import { PIXEL_SIZE, pixelColor, pixelSprite } from './pixelSprites';
import { drawUnitGlyph } from './unitIcons';
import type { UnitStyle } from './unitLayer';

const cache = new Map<string, string>();

/**
 * Einheitenbild für DOM-Oberflächen (Handbuch …) als Daten-URL – im gewählten Stil und in einer Spielerfarbe.
 * Pixelfiguren doppelt groß (64 px), per CSS `image-rendering: pixelated` verkleinern/vergrößern.
 */
export function unitPortraitUrl(type: number, style: UnitStyle, color: number): string {
  const key = `${type}|${style}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = PIXEL_SIZE * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const unit = UNIT_TYPES[type];
  if (style === 'pixel') {
    const sprite = pixelSprite(unit.key);
    sprite.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const col = pixelColor(row[x], color, sprite.shade[y][x]);
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    });
  } else {
    // Wie die Plakette auf der Karte: Scheibe in Spielerfarbe, dunkler Rand, weißes Symbol.
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    ctx.fill();
    ctx.lineWidth = size * 0.07;
    ctx.strokeStyle = '#141820';
    ctx.stroke();
    drawUnitGlyph(ctx, unit.key, size / 2, size / 2, size * 0.6);
  }
  const url = canvas.toDataURL();
  cache.set(key, url);
  return url;
}
