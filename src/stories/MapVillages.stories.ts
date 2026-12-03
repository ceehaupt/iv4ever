import type { Meta, StoryObj } from '@storybook/html-vite';
import type { CityView } from '../protocol';
import { tilesAround } from '../sim/hex';
import { isWater, Relief } from '../sim/rules/terrain';
import { ownCity, ownership, world } from './fixtures';
import { pixiStage } from './helpers';

interface Args {
  detailed: boolean;
  showCamp: boolean;
  seed: number;
}

/** Tribal villages next to a city (and a raider camp for comparison) – drawn by the real game renderer. */
const meta: Meta<Args> = {
  title: 'Map/Villages',
  args: { detailed: false, showCamp: true, seed: 7 },
  argTypes: { seed: { control: { type: 'number' } } },
  render: (a, ctx) => {
    const { map, starts } = world(a.seed);
    const home = starts[0];
    const cities: CityView[] = [ownCity({ tile: home, size: 3 })];
    // Walkable land in the second and third ring around the city.
    const land = [...tilesAround(map, home, 3)].filter(
      (t) => t !== home && !isWater(map.terrain[t]) && map.relief[t] !== Relief.Mountain,
    );
    const villages = land.filter((_, i) => i % 7 === 0).slice(0, 3);
    const camps = a.showCamp ? land.filter((t) => !villages.includes(t)).slice(-1) : [];
    return pixiStage(ctx, map, (r) => {
      r.setCities(cities, ownership(map, cities), camps, villages);
      r.centerOnTile(home);
    }, { detailed: a.detailed });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const SimpleView: Story = { name: 'Simple view' };
export const DetailedView: Story = { name: 'Detailed view', args: { detailed: true } };
