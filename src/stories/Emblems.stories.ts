import type { Meta, StoryObj } from '@storybook/html-vite';
import { emblemUrl } from '../render/emblems';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';

interface Args {
  /** "Civilization colors" = the color of the civilization's palette slot, otherwise one fixed color for all. */
  color: string;
  size: number;
}

/** Emblems of all civilizations – for reviewing in civilization colors or uniformly in any player color. */
const meta: Meta<Args> = {
  title: 'Map/Emblems',
  args: { color: 'Civilization colors', size: 96 },
  argTypes: {
    color: { control: 'select', options: ['Civilization colors', ...PLAYER_COLOR_NAMES] },
    size: { control: { type: 'range', min: 24, max: 192, step: 8 } },
  },
  render: (a) => {
    const root = document.createElement('div');
    root.style.cssText = 'display:flex;flex-wrap:wrap;gap:16px;padding:16px;background:#0a1020;min-height:100vh;align-content:flex-start';
    PERSONAS.forEach((p, i) => {
      const color = a.color === 'Civilization colors' ? PLAYER_COLORS[i % PLAYER_COLORS.length] : PLAYER_COLORS[PLAYER_COLOR_NAMES.indexOf(a.color)];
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

export const CivilizationColors: Story = {};
export const White: Story = { name: 'All in white', args: { color: 'White' } };
export const Small: Story = { args: { size: 32 } };
