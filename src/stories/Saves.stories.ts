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
  onExport: () => void;
  onImport: (text: string) => void;
}

const meta: Meta<Args> = {
  title: 'Menüs/Spielstände',
  args: { saves: 4, onSave: fn(), onLoad: fn(), onExport: fn(), onImport: fn() },
  argTypes: { saves: { control: { type: 'range', min: 0, max: 12 } } },
  render: (a, ctx) => {
    // Speicherliste im laufenden Spiel (💾 in der Kopfleiste) – GameUi braucht dafür auch die übrigen Felder.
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
      onExport: a.onExport,
      onImport: a.onImport,
      onEventClick: fn(),
      onIdleCity: fn(),
    });
    ui.showSaves(saveList(a.saves));
    // Kopfleiste und Rundenfeld wie im laufenden Spiel (Reichsplakette, Herrscherzeile).
    showCivBadge({ name: PERSONAS[0].people, slot: 0, ruler: 0, color: slotColor(0) });
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const Leer: Story = { args: { saves: 0 } };
export const VieleSpielstaende: Story = { name: 'Viele Spielstände', args: { saves: 12 } };
