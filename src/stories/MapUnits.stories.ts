import type { Meta, StoryObj } from '@storybook/html-vite';
import type { UnitView } from '../protocol';
import { Orders } from '../sim/game';
import { tilesAround } from '../sim/hex';
import { isWater } from '../sim/rules/terrain';
import { unitView, world } from './fixtures';
import { pixiStage } from './helpers';

interface Args {
  style: 'badge' | 'lowpoly';
  detailed: boolean;
  seed: number;
}

const LAND = ['settler', 'warrior', 'spearman', 'archer', 'horseman', 'knight', 'catapult', 'musketeer', 'cannon', 'rifleman', 'tank', 'war_elephant', 'fighter'];
const SEA = ['galley', 'caravel', 'frigate', 'ironclad', 'destroyer', 'carrier'];

/** Einheiten auf der Karte – gezeichnet vom echten Spielrenderer, als Low-Poly-Figuren oder Plaketten. */
const meta: Meta<Args> = {
  title: 'Karte/Einheiten',
  args: { style: 'lowpoly', detailed: false, seed: 7 },
  argTypes: {
    style: { control: 'inline-radio', options: ['lowpoly', 'badge'] },
    seed: { control: { type: 'number' } },
  },
  render: (a, ctx) => {
    const { map, starts } = world(a.seed);
    const around = tilesAround(map, starts[0], 4);
    const land = around.filter((t) => !isWater(map.terrain[t]));
    const sea = around.filter((t) => isWater(map.terrain[t]));
    const units: UnitView[] = [];
    // Zustände zum Prüfen der Zusatzanzeigen: befestigt, Wache, verwundet, Stapel, fremder Besitzer.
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
      r.setUnits(units, 0, []);
      r.centerOnTile(starts[0]);
    }, { detailed: a.detailed });
  },
};
export default meta;

type Story = StoryObj<Args>;

export const LowPoly: Story = { name: 'Low-Poly' };
export const LowPolyDetailansicht: Story = { name: 'Low-Poly (Detailansicht)', args: { detailed: true } };
export const Plaketten: Story = { args: { style: 'badge' } };
