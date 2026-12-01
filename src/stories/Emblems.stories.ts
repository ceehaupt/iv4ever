import type { Meta, StoryObj } from '@storybook/html-vite';
import { emblemUrl } from '../render/emblems';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';

interface Args {
  /** „Volksfarbe“ = Farbe des Palettenplatzes des Volks, sonst eine feste Farbe für alle. */
  color: string;
  size: number;
}

/** Wappen aller Völker – zum Begutachten in Volksfarbe oder einheitlich in jeder Spielerfarbe. */
const meta: Meta<Args> = {
  title: 'Karte/Wappen',
  args: { color: 'Volksfarbe', size: 96 },
  argTypes: {
    color: { control: 'select', options: ['Volksfarbe', ...PLAYER_COLOR_NAMES] },
    size: { control: { type: 'range', min: 24, max: 192, step: 8 } },
  },
  render: (a) => {
    const root = document.createElement('div');
    root.style.cssText = 'display:flex;flex-wrap:wrap;gap:16px;padding:16px;background:#0a1020;min-height:100vh;align-content:flex-start';
    PERSONAS.forEach((p, i) => {
      const color = a.color === 'Volksfarbe' ? PLAYER_COLORS[i % PLAYER_COLORS.length] : PLAYER_COLORS[PLAYER_COLOR_NAMES.indexOf(a.color)];
      const fig = document.createElement('figure');
      fig.style.cssText = `margin:0;display:flex;flex-direction:column;align-items:center;gap:4px;width:${Math.max(110, a.size + 8)}px`;
      fig.innerHTML = `<img alt="" width="${a.size}" height="${a.size}" src="${emblemUrl(i, color, a.size * 2)}">
        <figcaption style="font-size:12px;color:#e8edf5">${p.people}</figcaption>`;
      root.append(fig);
    });
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Volksfarben: Story = {};
export const Weiss: Story = { name: 'Alle in Weiß', args: { color: 'Weiß' } };
export const Klein: Story = { args: { size: 32 } };
