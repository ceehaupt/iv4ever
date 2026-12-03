import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { ProcessId } from '../sim/rules/processes';
import { UnitTypeId } from '../sim/rules/units';
import { CityPanel } from '../ui/cityPanel';
import { cityReport, ownCity } from './fixtures';
import { fromIndex, stage } from './helpers';

interface Args {
  name: string;
  size: number;
  capital: boolean;
  prodStored: number;
  turnsToBuild: number | null;
  foodStored: number;
  surplus: number;
  unhappy: number;
  unrest: boolean;
  noQueue: boolean;
  /** Settler first, then the Research conversion. */
  converting: boolean;
  onClose: () => void;
  onBuild: () => void;
  onUnqueue: () => void;
  onBuy: () => void;
  onSelectUnit: () => void;
}

const meta: Meta<Args> = {
  title: 'UI/City panel',
  args: {
    name: 'Memphis',
    size: 3,
    capital: true,
    prodStored: 9,
    turnsToBuild: 5,
    foodStored: 12,
    surplus: 1,
    unhappy: 0,
    unrest: false,
    noQueue: false,
    converting: false,
    onClose: fn(),
    onBuild: fn(),
    onUnqueue: fn(),
    onBuy: fn(),
    onSelectUnit: fn(),
  },
  argTypes: {
    prodStored: { control: { type: 'range', min: 0, max: 35 } },
    foodStored: { control: { type: 'range', min: 0, max: 20 } },
    surplus: { control: { type: 'range', min: -3, max: 5 } },
    size: { control: { type: 'range', min: 1, max: 20 } },
  },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('citypanel'));
    const panel = new CityPanel({ onClose: a.onClose, onBuild: a.onBuild, onUnqueue: a.onUnqueue, onBuy: a.onBuy, onSelectUnit: a.onSelectUnit });
    panel.show(
      ownCity(
        { name: a.name, size: a.size, capital: a.capital },
        {
          prodStored: a.prodStored,
          turnsToBuild: a.turnsToBuild,
          foodStored: a.foodStored,
          turnsToGrow: a.surplus > 0 ? Math.ceil((20 - a.foodStored) / a.surplus) : null,
          report: cityReport({ surplus: a.surplus, unhappy: a.unhappy, unrest: a.unrest, efficiency: 1 - a.unhappy * 0.1 }),
          ...(a.noQueue ? { queue: [], producing: null, turnsToBuild: null } : {}),
          ...(a.converting ? { queue: [{ kind: 'unit', id: UnitTypeId.Settler }, { kind: 'process', id: ProcessId.Research }] } : {}),
        },
      ),
      [],
    );
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const Converting: Story = { name: 'With a conversion', args: { converting: true } };
export const NothingToBuild: Story = { name: 'Nothing to build', args: { noQueue: true } };
export const Starving: Story = { args: { surplus: -2, foodStored: 3 } };
export const Unrest: Story = { args: { unhappy: 2, unrest: true } };
