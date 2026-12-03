import { Feature, isWater, Relief, Terrain, type Yields } from './terrain';
import { TechId } from './techs';

/**
 * Terrain improvements built by workers. A tile has at most one improvement;
 * roads live on a separate layer and come on top.
 */
export const Improvement = {
  None: 0,
  Farm: 1,
  Mine: 2,
  Pasture: 3,
  Camp: 4,
  Plantation: 5,
  Lumbermill: 6,
  Quarry: 7,
  FishingBoats: 8,
} as const;

/** Worker jobs: improvements plus road and clearing. */
export type JobKind = 'farm' | 'mine' | 'pasture' | 'camp' | 'plantation' | 'lumbermill' | 'quarry' | 'fishingboats' | 'road' | 'clear' | 'cleanup';

export interface ImprovementType {
  key: string;
  job: JobKind;
  name: string;
  icon: string;
  tech: number;
  /** Worker turns. */
  turns: number;
  delta: Yields;
  /** Allowed on this terrain (resource requirement: see resourceImprovement). */
  allowed: (terrain: number, relief: number, feature: number, resourceKey: string | null) => boolean;
}

const y = (food: number, prod: number, trade: number): Yields => ({ food, prod, trade });
const T = Terrain;
const flatOpen = (t: number, r: number, f: number) =>
  r === Relief.Flat && (f === Feature.None || f === Feature.Floodplain) && t !== T.Snow;

/** Resources whose bonus needs a specific improvement (water resources: fishing boats, built by work boats). */
export const RESOURCE_IMPROVEMENT: Record<string, number> = {
  wheat: Improvement.Farm,
  rice: Improvement.Farm,
  cattle: Improvement.Pasture,
  sheep: Improvement.Pasture,
  horses: Improvement.Pasture,
  game: Improvement.Camp,
  furs: Improvement.Camp,
  stone: Improvement.Quarry,
  copper: Improvement.Mine,
  iron: Improvement.Mine,
  gems: Improvement.Mine,
  gold: Improvement.Mine,
  salt: Improvement.Mine,
  dates: Improvement.Plantation,
  wine: Improvement.Plantation,
  spices: Improvement.Plantation,
  silk: Improvement.Plantation,
  fish: Improvement.FishingBoats,
  pearls: Improvement.FishingBoats,
};

/** Index = improvement ID; 0 = none. */
export const IMPROVEMENTS: readonly (ImprovementType | null)[] = [
  null,
  {
    key: 'farm', job: 'farm', name: 'Farm', icon: '🌱', tech: TechId.Agriculture, turns: 5, delta: y(1, 0, 0),
    allowed: (t, r, f) => flatOpen(t, r, f) && (t !== T.Desert || f === Feature.Floodplain),
  },
  {
    key: 'mine', job: 'mine', name: 'Mine', icon: '⛏️', tech: TechId.Mining, turns: 6, delta: y(0, 2, 0),
    allowed: (_t, r, f, res) => (r === Relief.Hill && f !== Feature.Jungle) || (res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.Mine),
  },
  {
    key: 'pasture', job: 'pasture', name: 'Pasture', icon: '🐂', tech: TechId.AnimalHusbandry, turns: 4, delta: y(0, 1, 0),
    allowed: (_t, _r, _f, res) => res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.Pasture,
  },
  {
    key: 'camp', job: 'camp', name: 'Hunting Camp', icon: '🏕️', tech: TechId.Hunting, turns: 4, delta: y(0, 0, 1),
    allowed: (_t, _r, _f, res) => res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.Camp,
  },
  {
    key: 'plantation', job: 'plantation', name: 'Plantation', icon: '🌿', tech: TechId.Calendar, turns: 5, delta: y(0, 0, 1),
    allowed: (_t, _r, _f, res) => res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.Plantation,
  },
  {
    key: 'lumbermill', job: 'lumbermill', name: 'Lumber Mill', icon: '🪵', tech: TechId.Woodworking, turns: 5, delta: y(0, 1, 1),
    allowed: (_t, _r, f, res) => f === Feature.Forest && (res === null || RESOURCE_IMPROVEMENT[res] !== Improvement.Camp),
  },
  {
    key: 'quarry', job: 'quarry', name: 'Quarry', icon: '🧱', tech: TechId.Masonry, turns: 5, delta: y(0, 1, 0),
    allowed: (_t, _r, _f, res) => res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.Quarry,
  },
  // On water: only work boats build it (work.ts, jobsFor).
  {
    key: 'fishingboats', job: 'fishingboats', name: 'Fishing Boats', icon: '🎣', tech: TechId.Fishing, turns: 4, delta: y(0, 1, 0),
    allowed: (t, _r, _f, res) => isWater(t) && res !== null && RESOURCE_IMPROVEMENT[res] === Improvement.FishingBoats,
  },
];

export const ROAD_TECH = TechId.Wheel;
export const ROAD_TURNS = 2;
export const CLEAR_TECH = TechId.BronzeWorking;
export const CLEAR_TURNS = 4;
/** Cleaning up polluted tiles. */
export const CLEANUP_TECH = TechId.Industrialization;
export const CLEANUP_TURNS = 4;

export function improvementForJob(job: JobKind): number {
  return IMPROVEMENTS.findIndex((i) => i?.job === job);
}

export const JOB_NAMES: Record<JobKind, string> = {
  farm: 'Farm', mine: 'Mine', pasture: 'Pasture', camp: 'Hunting Camp', plantation: 'Plantation',
  lumbermill: 'Lumber Mill', quarry: 'Quarry', fishingboats: 'Fishing Boats', road: 'Road', clear: 'Clear', cleanup: 'Clean Up',
};

export const JOB_ICONS: Record<JobKind, string> = {
  farm: '🌱', mine: '⛏️', pasture: '🐂', camp: '🏕️', plantation: '🌿',
  lumbermill: '🪵', quarry: '🧱', fishingboats: '🎣', road: '🛤️', clear: '🪓', cleanup: '🧹',
};
