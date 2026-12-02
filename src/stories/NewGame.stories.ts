import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import type { NewGameOptions } from '../protocol';
import { Hud } from '../ui/hud';
import { PERSONAS } from '../sim/rules/leaders';
import { fromIndex, stage } from './helpers';

interface Args {
  civilization: number;
  mode: string;
  onNewMap: (options: NewGameOptions) => void;
  onDialogClosed: () => void;
}

const meta: Meta<Args> = {
  title: 'Menus/New game',
  args: { civilization: -1, mode: 'single', onNewMap: fn(), onDialogClosed: fn() },
  argTypes: {
    civilization: { control: 'select', options: [-1, ...PERSONAS.map((_, i) => i)] },
    mode: { control: 'select', options: ['single', 'hotseat2', 'hotseat3', 'hotseat4', 'online'] },
  },
  render: (a, ctx) => {
    // Hud also binds the header bar (opener, statistics) and the tile info.
    const root = stage(ctx, fromIndex('topbar', 'newgame', 'info'));
    const hud = new Hud();
    hud.onNewMap = a.onNewMap;
    hud.onDialogClosed = a.onDialogClosed;
    hud.openDialog();
    root.querySelector<HTMLElement>(`[data-people="${a.civilization}"]`)?.click();
    const mode = root.querySelector<HTMLSelectElement>('#mode')!;
    mode.value = a.mode;
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const Romans: Story = { args: { civilization: 0 } };
export const Egyptians: Story = { args: { civilization: 2 } };
export const Hotseat: Story = { args: { civilization: 1, mode: 'hotseat3' } };
export const Online: Story = { args: { mode: 'online' } };
