import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import { showCivBadge } from '../ui/civBadge';
import { GameUi } from '../ui/gameUi';
import { saveList } from './fixtures';
import { fromIndex, stage } from './helpers';

interface Args {
  saves: number;
  onSave: () => void;
  onLoad: (slot: string) => void;
  onDelete: (slot: string, label: string) => void;
  onExport: () => void;
  onImport: (text: string) => void;
}

const meta: Meta<Args> = {
  title: 'Menus/Save games',
  args: { saves: 4, onSave: fn(), onLoad: fn(), onDelete: fn(), onExport: fn(), onImport: fn() },
  argTypes: { saves: { control: { type: 'range', min: 0, max: 12 } } },
  render: (a, ctx) => {
    // Save list in a running game (💾 in the header bar) – GameUi needs the other elements for it as well.
    const root = stage(ctx, fromIndex('topbar', 'saves', 'unitpanel', 'turnpanel', 'log', 'toast'));
    const ui = new GameUi({
      onEndTurn: fn(),
      onOpenTech: fn(),
      onOpenDiplomacy: fn(),
      onRate: fn(),
      onAction: fn(),
      onSelectUnit: fn(),
      onSave: a.onSave,
      onOpenLoad: () => ui.showSaves(saveList(a.saves)),
      onLoad: a.onLoad,
      onDelete: a.onDelete,
      onExport: a.onExport,
      onImport: a.onImport,
      onEventClick: fn(),
      onIdleCity: fn(),
    });
    ui.showSaves(saveList(a.saves));
    // Top bar and turn panel as in a running game (empire badge, leader line).
    showCivBadge({ name: PERSONAS[0].people, slot: 0, ruler: 0, color: slotColor(0) });
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const Empty: Story = { args: { saves: 0 } };
export const ManySaves: Story = { name: 'Many save games', args: { saves: 12 } };
