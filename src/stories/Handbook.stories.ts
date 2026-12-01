import type { Meta, StoryObj } from '@storybook/html-vite';
import { openHandbook } from '../ui/handbook';
import { fromIndex, stage } from './helpers';

const TABS = ['basics', 'peoples', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'] as const;

interface Args {
  tab: (typeof TABS)[number];
}

const meta: Meta<Args> = {
  title: 'Menüs/Handbuch',
  args: { tab: 'basics' },
  argTypes: { tab: { control: 'select', options: TABS } },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('handbook'));
    const el = root.querySelector<HTMLElement>('#handbook')!;
    openHandbook(el);
    // Reiter wie per Klick wählen (die Auswahl merkt sich das Handbuch selbst).
    el.querySelector<HTMLElement>(`[data-tab="${a.tab}"]`)?.click();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Grundlagen: Story = {};
export const Einheiten: Story = { args: { tab: 'units' } };
export const Technologien: Story = { args: { tab: 'techs' } };
