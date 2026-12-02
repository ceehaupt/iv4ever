import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { openHandbook } from '../ui/handbook';
import { fromIndex, stage } from './helpers';

const TABS = ['basics', 'peoples', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'] as const;

interface Args {
  tab: (typeof TABS)[number];
  unitStyle: 'badge' | 'lowpoly';
  color: string;
}

const meta: Meta<Args> = {
  title: 'Menüs/Handbuch',
  args: { tab: 'basics', unitStyle: 'badge', color: PLAYER_COLOR_NAMES[0] },
  argTypes: {
    tab: { control: 'select', options: TABS },
    unitStyle: { control: 'inline-radio', options: ['lowpoly', 'badge'] },
    color: { control: 'select', options: PLAYER_COLOR_NAMES },
  },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('handbook'));
    const el = root.querySelector<HTMLElement>('#handbook')!;
    openHandbook(el, { unitStyle: a.unitStyle, color: PLAYER_COLORS[Math.max(0, PLAYER_COLOR_NAMES.indexOf(a.color))] });
    // Reiter wie per Klick wählen (die Auswahl merkt sich das Handbuch selbst).
    el.querySelector<HTMLElement>(`[data-tab="${a.tab}"]`)?.click();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Grundlagen: Story = {};
export const Einheiten: Story = { args: { tab: 'units' } };
export const EinheitenLowPoly: Story = { name: 'Einheiten (Low-Poly)', args: { tab: 'units', unitStyle: 'lowpoly', color: PLAYER_COLOR_NAMES[2] } };
export const Technologien: Story = { args: { tab: 'techs' } };
