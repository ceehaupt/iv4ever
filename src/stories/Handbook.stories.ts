import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { QUALITY_LEVEL } from '../render/quality';
import { openHandbook } from '../ui/handbook';
import { fromIndex, stage } from './helpers';

const TABS = ['basics', 'peoples', 'traits', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'] as const;

interface Args {
  tab: (typeof TABS)[number];
  unitStyle: 'badge' | 'lowpoly';
  color: string;
  query: string;
  map: 'simple' | 'low' | 'medium' | 'high';
}

const meta: Meta<Args> = {
  title: 'Menus/Handbook',
  args: { tab: 'basics', unitStyle: 'badge', color: PLAYER_COLOR_NAMES[0], query: '', map: 'high' },
  argTypes: {
    tab: { control: 'select', options: TABS },
    unitStyle: { control: 'inline-radio', options: ['lowpoly', 'badge'] },
    color: { control: 'select', options: PLAYER_COLOR_NAMES },
    map: { control: 'inline-radio', options: ['simple', 'low', 'medium', 'high'] },
  },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('handbook'));
    const el = root.querySelector<HTMLElement>('#handbook')!;
    openHandbook(el, { unitStyle: a.unitStyle, color: PLAYER_COLORS[Math.max(0, PLAYER_COLOR_NAMES.indexOf(a.color))],
      tileStyle: a.map === 'simple' ? 'simple' : QUALITY_LEVEL[a.map] });
    // Select the tab as if clicked (the handbook remembers the selection itself).
    el.querySelector<HTMLElement>(`[data-tab="${a.tab}"]`)?.click();
    if (a.query) {
      const search = el.querySelector<HTMLInputElement>('#hb-search')!;
      search.value = a.query;
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Basics: Story = {};
export const Units: Story = { args: { tab: 'units' } };
export const UnitsLowPoly: Story = { name: 'Units (low-poly)', args: { tab: 'units', unitStyle: 'lowpoly', color: PLAYER_COLOR_NAMES[2] } };
export const Technologies: Story = { args: { tab: 'techs' } };
export const Terrain: Story = { args: { tab: 'terrain' } };
export const TerrainSimple: Story = { name: 'Terrain (simple map)', args: { tab: 'terrain', map: 'simple' } };
export const LeaderTraits: Story = { name: 'Leader traits', args: { tab: 'traits' } };
export const SearchResults: Story = { args: { query: 'Navigation' } };
export const NoResults: Story = { args: { query: 'Unknown discovery' } };
