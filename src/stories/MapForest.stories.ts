import type { Meta, StoryObj } from '@storybook/html-vite';
import { tilesAround } from '../sim/hex';
import type { GameMap } from '../sim/map';
import { Feature, Relief, Terrain } from '../sim/rules/terrain';
import { world } from './fixtures';
import { pixiStage } from './helpers';
import type { QualitySetting } from '../render/quality';

interface Args {
  quality: QualitySetting;
  zoom: number;
  seed: number;
}

/**
 * Forest and jungle in the detailed view side by side: around the start, the western half becomes broadleaf forest,
 * the eastern half jungle (palms on high quality).
 */
function forestPatch(seed: number): { map: GameMap; center: number } {
  const { map: base, starts } = world(seed);
  // Own copy: the shared fixture world stays untouched for the other stories.
  const map: GameMap = {
    ...base, terrain: base.terrain.slice(), relief: base.relief.slice(), feature: base.feature.slice(),
    resource: base.resource.slice(), improvement: base.improvement.slice(), road: base.road.slice(),
  };
  const center = starts[0];
  const cc = center % map.width;
  for (const t of tilesAround(map, center, 3)) {
    map.terrain[t] = Terrain.Grassland;
    map.relief[t] = Relief.Flat;
    map.resource[t] = 0;
    map.improvement[t] = 0;
    map.road[t] = 0;
    const c = t % map.width;
    const east = ((c - cc + map.width) % map.width) < map.width / 2 && c !== cc;
    map.feature[t] = east ? Feature.Jungle : Feature.Forest;
  }
  return { map, center };
}

const meta: Meta<Args> = {
  title: 'Map/Forest and jungle',
  args: { quality: 'high', zoom: 2.5, seed: 7 },
  argTypes: {
    quality: { control: 'inline-radio', options: ['low', 'medium', 'high'] },
    zoom: { control: { type: 'range', min: 0.5, max: 3, step: 0.1 } },
    seed: { control: { type: 'number' } },
  },
  render: (a, ctx) => {
    const { map, center } = forestPatch(a.seed);
    return pixiStage(ctx, map, (r) => {
      r.setQuality(a.quality);
      r.camera.zoom = a.zoom;
      r.centerOnTile(center);
    }, { detailed: true });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const High: Story = { name: 'High quality (single trees, palms)' };
export const Medium: Story = { name: 'Medium quality (canopy pattern)', args: { quality: 'medium' } };
