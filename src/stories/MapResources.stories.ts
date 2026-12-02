import type { Meta, StoryObj } from '@storybook/html-vite';
import { cloneMap } from '../sim/map';
import { RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import { RESOURCES } from '../sim/rules/resources';
import { world } from './fixtures';
import { pixiStage } from './helpers';

interface Args {
  detailed: boolean;
  /** Share of land resources with the matching improvement on them. */
  improvedShare: number;
  seed: number;
}

/** Resource badges: untouched (dark) and developed (filled with ✓) – drawn by the real game renderer. */
const meta: Meta<Args> = {
  title: 'Map/Resources',
  args: { detailed: false, improvedShare: 0.5, seed: 7 },
  argTypes: {
    improvedShare: { control: { type: 'range', min: 0, max: 1, step: 0.1 } },
    seed: { control: { type: 'number' } },
  },
  render: (a, ctx) => {
    const map = cloneMap(world(a.seed).map);
    const land: number[] = [];
    for (let i = 0; i < map.resource.length; i++) {
      const res = RESOURCES[map.resource[i]];
      if (res && RESOURCE_IMPROVEMENT[res.key] !== undefined) land.push(i);
    }
    // Develop every second, third … land resource – evenly spread so both variants lie side by side.
    const n = Math.round(land.length * a.improvedShare);
    land.forEach((i, k) => {
      if (Math.floor(((k + 1) * n) / land.length) > Math.floor((k * n) / land.length)) {
        map.improvement[i] = RESOURCE_IMPROVEMENT[RESOURCES[map.resource[i]]!.key];
      }
    });
    return pixiStage(ctx, map, (r) => r.centerOnTile(land[0] ?? 0), { detailed: a.detailed });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const SimpleView: Story = { name: 'Simple view' };
export const DetailedView: Story = { args: { detailed: true } };
