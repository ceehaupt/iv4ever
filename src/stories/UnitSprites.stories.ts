import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { PIXEL_SIZE, pixelColor, pixelSprite } from '../render/pixelSprites';
import { UNIT_TYPES } from '../sim/rules/units';

interface Args {
  color: string;
  zoom: number;
  ground: 'dark' | 'grass' | 'desert' | 'sea';
  /** Automatic light/shadow on (can be switched off for comparison). */
  shading: boolean;
}

const GROUNDS = { dark: '#0a1020', grass: '#5f9a3c', desert: '#d9c27a', sea: '#2a6fb0' } as const;

/** All pixel figures side by side – for reviewing in every player color and on different backgrounds. */
const meta: Meta<Args> = {
  title: 'Map/Pixel units',
  args: { color: PLAYER_COLOR_NAMES[0], zoom: 4, ground: 'grass', shading: true },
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

export const Gallery: Story = {};
export const Blue: Story = { name: 'Blue on desert', args: { ground: 'desert', color: PLAYER_COLOR_NAMES[1] } };
export const NoShading: Story = { name: 'No shading', args: { shading: false } };
export const OriginalSize: Story = { name: 'Original size', args: { zoom: 1 } };
