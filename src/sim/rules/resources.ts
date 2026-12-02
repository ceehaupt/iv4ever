import { Feature, Relief, Terrain, type Yields } from './terrain';

/**
 * Resources – our own selection and values.
 * Bonus: more yield. Luxury: happiness/trade. Strategic: prerequisite for units.
 */
export const ResourceKind = { Bonus: 0, Luxury: 1, Strategic: 2 } as const;
export type ResourceKindId = (typeof ResourceKind)[keyof typeof ResourceKind];

export interface ResourceInfo {
  key: string;
  name: string;
  kind: ResourceKindId;
  /** Placeholder symbol until we have our own artwork (M9). */
  icon: string;
  delta: Yields;
  terrains: readonly number[];
  reliefs: readonly number[];
  features: readonly number[];
  /** Relative frequency within its own kind. */
  weight: number;
}

const T = Terrain;
const R = Relief;
const F = Feature;
const y = (food: number, prod: number, trade: number): Yields => ({ food, prod, trade });
const LAND_FLAT_HILL = [R.Flat, R.Hill];

/** Index = resource ID; 0 = no resource. */
export const RESOURCES: readonly (ResourceInfo | null)[] = [
  null,
  // Bonus
  { key: 'wheat', name: 'Wheat', kind: 0, icon: '🌾', delta: y(1, 0, 0), terrains: [T.Plains, T.Grassland], reliefs: [R.Flat], features: [F.None, F.Floodplain], weight: 3 },
  { key: 'rice', name: 'Rice', kind: 0, icon: '🍚', delta: y(1, 0, 0), terrains: [T.Grassland], reliefs: [R.Flat], features: [F.None, F.Jungle], weight: 2 },
  { key: 'cattle', name: 'Cattle', kind: 0, icon: '🐄', delta: y(1, 1, 0), terrains: [T.Grassland, T.Plains], reliefs: LAND_FLAT_HILL, features: [F.None], weight: 3 },
  { key: 'sheep', name: 'Sheep', kind: 0, icon: '🐑', delta: y(1, 0, 1), terrains: [T.Grassland, T.Plains, T.Tundra], reliefs: [R.Hill], features: [F.None], weight: 3 },
  { key: 'game', name: 'Game', kind: 0, icon: '🦌', delta: y(1, 0, 0), terrains: [T.Grassland, T.Plains, T.Tundra], reliefs: LAND_FLAT_HILL, features: [F.Forest], weight: 3 },
  { key: 'fish', name: 'Fish', kind: 0, icon: '🐟', delta: y(2, 0, 0), terrains: [T.Coast, T.Lake], reliefs: [R.Flat], features: [F.None], weight: 4 },
  { key: 'stone', name: 'Stone', kind: 0, icon: '🪨', delta: y(0, 2, 0), terrains: [T.Plains, T.Desert, T.Tundra], reliefs: LAND_FLAT_HILL, features: [F.None], weight: 2 },
  { key: 'dates', name: 'Dates', kind: 0, icon: '🌴', delta: y(1, 0, 1), terrains: [T.Desert], reliefs: [R.Flat], features: [F.None, F.Floodplain], weight: 2 },
  // Luxury
  { key: 'wine', name: 'Wine', kind: 1, icon: '🍇', delta: y(0, 0, 2), terrains: [T.Plains, T.Grassland], reliefs: LAND_FLAT_HILL, features: [F.None], weight: 1 },
  { key: 'spices', name: 'Spices', kind: 1, icon: '🌶️', delta: y(0, 0, 2), terrains: [T.Grassland], reliefs: LAND_FLAT_HILL, features: [F.Jungle, F.Forest], weight: 1 },
  { key: 'silk', name: 'Silk', kind: 1, icon: '🧵', delta: y(0, 0, 2), terrains: [T.Grassland, T.Plains], reliefs: LAND_FLAT_HILL, features: [F.Forest], weight: 1 },
  { key: 'salt', name: 'Salt', kind: 1, icon: '🧂', delta: y(0, 1, 1), terrains: [T.Desert, T.Plains], reliefs: [R.Flat], features: [F.None], weight: 1 },
  { key: 'gems', name: 'Gems', kind: 1, icon: '💎', delta: y(0, 0, 3), terrains: [T.Grassland, T.Plains, T.Desert, T.Tundra], reliefs: [R.Hill], features: [F.None, F.Jungle], weight: 1 },
  { key: 'gold', name: 'Gold', kind: 1, icon: '🪙', delta: y(0, 0, 3), terrains: [T.Desert, T.Plains, T.Tundra], reliefs: [R.Hill], features: [F.None], weight: 1 },
  { key: 'furs', name: 'Furs', kind: 1, icon: '🦊', delta: y(0, 0, 2), terrains: [T.Tundra, T.Plains], reliefs: LAND_FLAT_HILL, features: [F.Forest], weight: 1 },
  { key: 'pearls', name: 'Pearls', kind: 1, icon: '🦪', delta: y(0, 0, 2), terrains: [T.Coast], reliefs: [R.Flat], features: [F.None], weight: 1 },
  // Strategic
  { key: 'copper', name: 'Copper', kind: 2, icon: '🥉', delta: y(0, 1, 0), terrains: [T.Grassland, T.Plains, T.Desert, T.Tundra], reliefs: [R.Hill], features: [F.None, F.Forest], weight: 2 },
  { key: 'iron', name: 'Iron', kind: 2, icon: '⛓️', delta: y(0, 1, 0), terrains: [T.Plains, T.Desert, T.Tundra, T.Grassland], reliefs: LAND_FLAT_HILL, features: [F.None], weight: 2 },
  { key: 'horses', name: 'Horses', kind: 2, icon: '🐎', delta: y(0, 1, 0), terrains: [T.Grassland, T.Plains, T.Tundra], reliefs: [R.Flat], features: [F.None], weight: 2 },
];

export const RESOURCE_KIND_NAME = ['Bonus', 'Luxury', 'Strategic'] as const;

export function resourceFits(res: ResourceInfo, terrain: number, relief: number, feature: number): boolean {
  return res.terrains.includes(terrain) && res.reliefs.includes(relief) && res.features.includes(feature);
}

/** IDs of all resources of a kind. */
export function resourcesOfKind(kind: ResourceKindId): number[] {
  const out: number[] = [];
  RESOURCES.forEach((r, id) => {
    if (r && r.kind === kind) out.push(id);
  });
  return out;
}
