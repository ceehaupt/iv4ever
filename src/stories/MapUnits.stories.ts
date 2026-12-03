import type { Meta, StoryObj } from '@storybook/html-vite';
import type { UnitView } from '../protocol';
import { Orders } from '../sim/game';
import { tilesAround } from '../sim/hex';
import { isWater } from '../sim/rules/terrain';
import { unitView, world } from './fixtures';
import { pixiStage } from './helpers';
import { FIGURE_PEOPLES } from '../render/unitFigureStyle';

interface Args {
  people: string;
  era: number;
  style: 'badge' | 'lowpoly' | 'detailed';
  detailed: boolean;
  seed: number;
  /** Camera zoom (0.2–3; from 1.5 on the sharp figure sheets are used). */
  zoom: number;
}

const LAND = ['settler', 'warrior', 'spearman', 'archer', 'horseman', 'knight', 'catapult', 'musketeer', 'cannon', 'rifleman', 'tank', 'war_elephant', 'fighter'];
const SEA = ['work_boat', 'galley', 'caravel', 'frigate', 'ironclad', 'destroyer', 'carrier'];

/** Units on the map – drawn by the real game renderer, as low-poly figures or badges. */
const meta: Meta<Args> = {
  title: 'Map/Units',
  args: { style: 'lowpoly', people: 'Romans', era: 0, detailed: false, seed: 7, zoom: 1 },
  argTypes: {
    people: { control: 'select', options: FIGURE_PEOPLES },
    era: { control: { type: 'range', min: 0, max: 5, step: 1 } },
    style: { control: 'inline-radio', options: ['lowpoly', 'detailed', 'badge'] },
    seed: { control: { type: 'number' } },
    zoom: { control: { type: 'range', min: 0.2, max: 3, step: 0.1 } },
  },
  render: (a, ctx) => {
    const { map, starts } = world(a.seed);
    const around = tilesAround(map, starts[0], 4);
    const land = around.filter((t) => !isWater(map.terrain[t]));
    const sea = around.filter((t) => isWater(map.terrain[t]));
    const units: UnitView[] = [];
    // States for checking the extra indicators: fortified, sentry, wounded, stack, foreign owner.
    LAND.forEach((key, k) => {
      if (k >= land.length) return;
      units.push(unitView(key, {
        id: units.length + 1, tile: land[k], owner: k % 3 === 2 ? 1 : 0,
        orders: k === 1 ? Orders.Fortify : k === 2 ? Orders.Sentry : Orders.None, hp: k === 4 ? 45 : 100, moves: k === 5 ? 0 : 1,
      }));
    });
    if (land[0] !== undefined) units.push(unitView('worker', { id: 90, tile: land[0] }));
    SEA.forEach((key, k) => {
      if (k < sea.length) units.push(unitView(key, { id: 100 + k, tile: sea[k], owner: k % 2 }));
    });
    return pixiStage(ctx, map, (r) => {
      r.setUnitStyle(a.style);
      r.setUnitCultures(new Map([[0, { people: a.people, era: a.era }], [1, { people: 'Japanese', era: a.era }]]));
      r.setUnits(units, 0, []);
      if (units[0]) r.setSelectedUnit(units[0].id, units[0].tile);
      r.camera.zoom = a.zoom;
      r.centerOnTile(starts[0]);
    }, { detailed: a.detailed });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const LowPoly: Story = { name: 'Low-poly' };
export const LowPolyDetailed: Story = { name: 'Low-poly (detailed view)', args: { detailed: true } };
export const Badges: Story = { args: { style: 'badge' } };
export const DetailedFigures: Story = { name: 'Detailed figures', args: { style: 'detailed' } };
export const CloseUp: Story = { name: 'Low-poly close up (zoom 3)', args: { zoom: 3 } };
