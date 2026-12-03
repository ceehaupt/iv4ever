import type { Meta, StoryObj } from '@storybook/html-vite';
import type { CityView } from '../protocol';
import { UNIT_TYPES } from '../sim/rules/units';
import { ownCity, ownership, world } from './fixtures';
import { pixiStage } from './helpers';

interface Args {
  detailed: boolean;
  size: number;
  growth: 'growing' | 'stagnant' | 'starving';
  item: string;
  cost: number;
  prodStored: number;
  turnsToBuild: number | null;
  noQueue: boolean;
  showForeign: boolean;
  focused: boolean;
  seed: number;
}

/** City plates and production display on the map – drawn by the real game renderer (Pixi). */
const meta: Meta<Args> = {
  title: 'Map/Cities',
  args: {
    detailed: false,
    size: 4,
    growth: 'growing',
    item: 'Settler',
    cost: 35,
    prodStored: 12,
    turnsToBuild: 6,
    noQueue: false,
    showForeign: true,
    focused: false,
    seed: 7,
  },
  argTypes: {
    prodStored: { control: { type: 'range', min: 0, max: 60 } },
    size: { control: { type: 'range', min: 1, max: 20 } },
    growth: { control: 'select', options: ['growing', 'stagnant', 'starving'] },
    seed: { control: { type: 'number' } },
  },
  render: (a, ctx) => {
    const { map, starts } = world(a.seed);
    const mine = ownCity(
      { tile: starts[0], size: a.size },
      a.noQueue
        ? { queue: [], producing: null, turnsToBuild: null }
        : { prodStored: a.prodStored, producing: { item: { kind: 'unit', id: Math.max(0, UNIT_TYPES.findIndex((u) => u.name === a.item)) }, cost: a.cost }, turnsToBuild: a.turnsToBuild },
    );
    if (mine.own && a.growth !== 'growing') {
      mine.own.turnsToGrow = null;
      mine.own.report.surplus = a.growth === 'starving' ? -1 : 0;
    }
    const cities: CityView[] = [mine];
    // Foreign city: without own – the fog doesn't reveal what it builds.
    if (a.showForeign && starts[1] !== undefined) {
      cities.push({ ...ownCity({ id: 2, owner: 1, name: 'Thebes', tile: starts[1], capital: true, size: 2 }), own: undefined });
    }
    return pixiStage(ctx, map, (r) => {
      r.setCities(cities, ownership(map, cities));
      if (a.focused) r.setCityFocus(mine);
      r.centerOnTile(mine.tile);
    }, { detailed: a.detailed });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const SimpleView: Story = { name: 'Simple view' };
export const DetailedView: Story = { args: { detailed: true } };
export const NothingToBuild: Story = { name: 'Nothing to build', args: { noQueue: true } };
export const CityOpen: Story = { name: 'City open (plate hidden)', args: { focused: true } };
