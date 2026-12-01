import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { PIXEL_SIZE, pixelColor, pixelSprite } from '../render/pixelSprites';
import { UNIT_TYPES } from '../sim/rules/units';

interface Args {
  color: string;
  zoom: number;
  ground: 'dunkel' | 'Gras' | 'Wüste' | 'Meer';
  /** Automatisches Licht/Schatten an (zum Vergleich abschaltbar). */
  shading: boolean;
}

const GROUNDS = { dunkel: '#0a1020', Gras: '#5f9a3c', Wüste: '#d9c27a', Meer: '#2a6fb0' } as const;

/** Alle Pixelfiguren nebeneinander – zum Begutachten in jeder Spielerfarbe und auf verschiedenen Untergründen. */
const meta: Meta<Args> = {
  title: 'Karte/Pixel-Einheiten',
  args: { color: PLAYER_COLOR_NAMES[0], zoom: 4, ground: 'Gras', shading: true },
  argTypes: {
    color: { control: 'select', options: PLAYER_COLOR_NAMES },
    zoom: { control: { type: 'range', min: 1, max: 8, step: 1 } },
    ground: { control: 'inline-radio', options: Object.keys(GROUNDS) },
  },
  render: (a) => {
    const team = PLAYER_COLORS[Math.max(0, PLAYER_COLOR_NAMES.indexOf(a.color))];
    const root = document.createElement('div');
    root.style.cssText = `display:flex;flex-wrap:wrap;gap:12px;padding:16px;background:${GROUNDS[a.ground]};min-height:100vh;align-content:flex-start`;
    for (const t of UNIT_TYPES) {
      const fig = document.createElement('figure');
      fig.style.cssText = 'margin:0;display:flex;flex-direction:column;align-items:center;gap:4px';
      const c = document.createElement('canvas');
      c.width = c.height = PIXEL_SIZE * a.zoom;
      const ctx = c.getContext('2d')!;
      const sprite = pixelSprite(t.key);
      sprite.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const col = pixelColor(row[x], team, a.shading ? sprite.shade[y][x] : '.');
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * a.zoom, y * a.zoom, a.zoom, a.zoom);
        }
      });
      const cap = document.createElement('figcaption');
      cap.textContent = t.name;
      cap.style.cssText = 'font-size:11px;color:#e8edf5;text-shadow:0 1px 2px #000';
      fig.append(c, cap);
      root.append(fig);
    }
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Galerie: Story = {};
export const Blau: Story = { name: 'Blau auf Wüste', args: { ground: 'Wüste', color: PLAYER_COLOR_NAMES[1] } };
export const OhneSchattierung: Story = { name: 'Ohne Schattierung', args: { shading: false } };
export const Originalgroesse: Story = { name: 'Originalgröße', args: { zoom: 1 } };
