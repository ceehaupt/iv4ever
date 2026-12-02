import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import type { NewGameOptions } from '../protocol';
import { Hud } from '../ui/hud';
import { fromIndex, stage } from './helpers';

interface Args {
  onNewMap: (options: NewGameOptions) => void;
  onDialogClosed: () => void;
}

const meta: Meta<Args> = {
  title: 'Menus/New game',
  args: { onNewMap: fn(), onDialogClosed: fn() },
  render: (a, ctx) => {
    // Hud also binds the header bar (opener, statistics) and the tile info.
    const root = stage(ctx, fromIndex('topbar', 'newgame', 'info'));
    const hud = new Hud();
    hud.onNewMap = a.onNewMap;
    hud.onDialogClosed = a.onDialogClosed;
    hud.openDialog();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
