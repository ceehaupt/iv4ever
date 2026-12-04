import { TechId } from './techs';
import { AwardId, AWARDS } from './veterancy';

/**
 * Unit types – our own values.
 * Movement points are multiplied internally by MOVE_SCALE so roads
 * (fractions of a point) work without floating point.
 * Only append new entries at the end: the indices are stored in save games.
 */
export const MOVE_SCALE = 12;

export const UnitTypeId = {
  Settler: 0,
  Worker: 1,
  Scout: 2,
  Warrior: 3,
  Spearman: 4,
  Archer: 5,
  Horseman: 6,
  Swordsman: 7,
  Catapult: 8,
  Longbowman: 9,
  Pikeman: 10,
  Knight: 11,
  Trebuchet: 12,
  Galley: 13,
  WarGalley: 14,
  Caravel: 15,
  Merchant: 16,
  Musketeer: 17,
  Cannon: 18,
  Cavalry: 19,
  Frigate: 20,
  Rifleman: 21,
  Artillery: 22,
  Ironclad: 23,
  Infantry: 24,
  Tank: 25,
  Destroyer: 26,
  Transport: 27,
  Fighter: 28,
  Bomber: 29,
  AntiAir: 30,
  Carrier: 31,
  Missionary: 32,
  // Unique units of the civilizations (replace a standard unit, see `replaces`).
  Legionary: 33,
  Hoplite: 34,
  Chariot: 35,
  Immortal: 36,
  Crossbowman: 37,
  Samurai: 38,
  WarElephant: 39,
  JaguarWarrior: 40,
  TerraceBuilder: 41,
  Longship: 42,
  HorseArcher: 43,
  Janissary: 44,
  Gendarme: 45,
  Arquebusier: 46,
  EastIndiaman: 47,
  Almogavar: 48,
  Bandeirante: 49,
  Iklwa: 50,
  WorkBoat: 51,
  Drone: 52,
  CombatRobot: 53,
} as const;

/** Unit classes – determine bonuses and counters. */
export type UnitClass = 'civil' | 'recon' | 'melee' | 'ranged' | 'mounted' | 'siege' | 'naval' | 'air';

export const CLASS_NAMES: Record<UnitClass, string> = {
  civil: 'Civilian', recon: 'Recon', melee: 'Melee', ranged: 'Ranged', mounted: 'Mounted', siege: 'Siege',
  naval: 'Naval', air: 'Air',
};

export interface UnitType {
  key: string;
  name: string;
  /** Placeholder symbol until we have our own artwork (M9). */
  icon: string;
  cls: UnitClass;
  moves: number;
  /** Melee and defense strength. */
  strength: number;
  /** Ranged strength (0 = no ranged attack). */
  ranged: number;
  /** Ranged attack range in tiles. */
  range: number;
  sight: number;
  canFound: boolean;
  canWork: boolean;
  /** Production cost. */
  cost: number;
  /** Population removed when built (settlers). */
  popCost: number;
  tech: number | null;
  /** Required strategic resources (keys from rules/resources.ts), connected within own territory. */
  resources: readonly string[];
  /** Percentage bonuses against classes or against cities (when attacking). */
  vs?: Partial<Record<UnitClass, number>>;
  vsCity?: number;
  /** Defense bonus in cities. */
  cityDefense?: number;
  /** Ship: moves on water. */
  naval?: boolean;
  /** Ship may also sail inland lakes (work boat; built in cities on a lake too). */
  lakes?: boolean;
  /** Ship may also enter the ocean (otherwise coastal waters only). */
  ocean?: boolean;
  /** Transport slots for land units. */
  cargo?: number;
  /** Can establish trade routes. */
  trade?: boolean;
  /** Aircraft: based in a city or on a carrier; `range` = operational radius, one mission per turn. */
  air?: boolean;
  /** Intercepts enemy air strikes within its operational radius (fighter). */
  interceptor?: boolean;
  /** Anti-air: fires at attacking aircraft within this radius (tiles). */
  antiAir?: number;
  /** Slots for aircraft (carrier). */
  airCargo?: number;
  /** Spreads the state religion (missionary). */
  missionary?: boolean;
  /** Unique unit of a civilization: replaces this standard unit (buildable only by that civilization). */
  replaces?: number;
  /** Awards the unit starts with (rules/veterancy.ts). */
  startAwards?: readonly number[];
  /** Minimum rank when raised (1 = Veteran). */
  startRank?: number;
  /** Work speed (1 = normal). */
  workRate?: number;
}

const U = (u: Omit<UnitType, 'ranged' | 'range' | 'canFound' | 'canWork' | 'popCost' | 'tech' | 'resources'> &
  Partial<Pick<UnitType, 'ranged' | 'range' | 'canFound' | 'canWork' | 'popCost' | 'tech' | 'resources'>>): UnitType => ({
  ranged: 0,
  range: 0,
  canFound: false,
  canWork: false,
  popCost: 0,
  tech: null,
  resources: [],
  ...u,
});

const T = TechId;

const BASE_UNITS: readonly UnitType[] = [
  U({ key: 'settler', name: 'Settler', icon: '⛺', cls: 'civil', moves: 1, strength: 0, sight: 1, canFound: true, cost: 35, popCost: 1 }),
  U({ key: 'worker', name: 'Worker', icon: '⛏️', cls: 'civil', moves: 1, strength: 0, sight: 1, canWork: true, cost: 25 }),
  U({ key: 'scout', name: 'Scout', icon: '🧭', cls: 'recon', moves: 2, strength: 1, sight: 2, cost: 15 }),
  U({ key: 'warrior', name: 'Warrior', icon: '🪓', cls: 'melee', moves: 1, strength: 2, sight: 1, cost: 12 }),
  U({ key: 'spearman', name: 'Spearman', icon: '🔱', cls: 'melee', moves: 1, strength: 4, sight: 1, cost: 25,
    tech: T.BronzeWorking, resources: ['copper'], vs: { mounted: 100 } }),
  U({ key: 'archer', name: 'Archer', icon: '🏹', cls: 'ranged', moves: 1, strength: 2, ranged: 3, range: 2, sight: 1, cost: 22,
    tech: T.Hunting, cityDefense: 25 }),
  U({ key: 'horseman', name: 'Horseman', icon: '🐎', cls: 'mounted', moves: 2, strength: 4, sight: 1, cost: 30,
    tech: T.AnimalHusbandry, resources: ['horses'] }),
  U({ key: 'swordsman', name: 'Swordsman', icon: '⚔️', cls: 'melee', moves: 1, strength: 6, sight: 1, cost: 40,
    tech: T.IronWorking, resources: ['iron'], vsCity: 25 }),
  U({ key: 'catapult', name: 'Catapult', icon: '🪨', cls: 'siege', moves: 1, strength: 2, ranged: 6, range: 2, sight: 1, cost: 45,
    tech: T.Mathematics, vsCity: 100 }),
  U({ key: 'longbow', name: 'Longbowman', icon: '🎯', cls: 'ranged', moves: 1, strength: 4, ranged: 5, range: 2, sight: 1, cost: 45,
    tech: T.Architecture, cityDefense: 50 }),
  U({ key: 'pikeman', name: 'Pikeman', icon: '🗡️', cls: 'melee', moves: 1, strength: 7, sight: 1, cost: 50,
    tech: T.Feudalism, resources: ['iron'], vs: { mounted: 100 } }),
  U({ key: 'knight', name: 'Knight', icon: '🏇', cls: 'mounted', moves: 2, strength: 10, sight: 1, cost: 70,
    tech: T.Feudalism, resources: ['horses', 'iron'] }),
  U({ key: 'trebuchet', name: 'Trebuchet', icon: '🏗️', cls: 'siege', moves: 1, strength: 3, ranged: 9, range: 2, sight: 1, cost: 70,
    tech: T.Fortification, vsCity: 100 }),
  U({ key: 'galley', name: 'Galley', icon: '🛶', cls: 'naval', moves: 3, strength: 1, sight: 2, cost: 35,
    tech: T.Sailing, naval: true, cargo: 2 }),
  U({ key: 'war_galley', name: 'War Galley', icon: '⛵', cls: 'naval', moves: 3, strength: 3, sight: 2, cost: 40,
    tech: T.Seafaring, naval: true }),
  U({ key: 'caravel', name: 'Caravel', icon: '🚢', cls: 'naval', moves: 4, strength: 2, sight: 2, cost: 55,
    tech: T.Astronomy, naval: true, ocean: true, cargo: 3 }),
  // --- Early modern and modern era (M8) ---
  U({ key: 'merchant', name: 'Merchant', icon: '🐪', cls: 'civil', moves: 2, strength: 0, sight: 1, cost: 40,
    tech: T.Currency, trade: true }),
  U({ key: 'musketeer', name: 'Musketeer', icon: '💂', cls: 'melee', moves: 1, strength: 9, sight: 1, cost: 60,
    tech: T.Gunpowder }),
  U({ key: 'cannon', name: 'Cannon', icon: '💣', cls: 'siege', moves: 1, strength: 4, ranged: 12, range: 2, sight: 1, cost: 80,
    tech: T.Metallurgy, vsCity: 75 }),
  U({ key: 'cavalry', name: 'Cavalry', icon: '🐴', cls: 'mounted', moves: 3, strength: 13, sight: 1, cost: 85,
    tech: T.MilitaryTradition, resources: ['horses'] }),
  U({ key: 'frigate', name: 'Frigate', icon: '⛴️', cls: 'naval', moves: 5, strength: 7, sight: 2, cost: 75,
    tech: T.Navigation, naval: true, ocean: true, cargo: 2 }),
  U({ key: 'rifleman', name: 'Rifleman', icon: '🎖️', cls: 'melee', moves: 1, strength: 16, sight: 1, cost: 100,
    tech: T.Rifling }),
  U({ key: 'artillery', name: 'Artillery', icon: '🎇', cls: 'siege', moves: 1, strength: 6, ranged: 22, range: 2, sight: 1, cost: 120,
    tech: T.Electricity, vsCity: 50 }),
  U({ key: 'ironclad', name: 'Ironclad', icon: '🛳️', cls: 'naval', moves: 4, strength: 14, sight: 2, cost: 110,
    tech: T.SteamPower, naval: true, ocean: true, resources: ['iron'] }),
  U({ key: 'infantry', name: 'Infantry', icon: '🪖', cls: 'melee', moves: 1, strength: 24, sight: 1, cost: 140,
    tech: T.Motorization }),
  U({ key: 'tank', name: 'Tank', icon: '🛡', cls: 'mounted', moves: 3, strength: 32, sight: 1, cost: 180,
    tech: T.Motorization, resources: ['iron'] }),
  U({ key: 'destroyer', name: 'Destroyer', icon: '🚤', cls: 'naval', moves: 7, strength: 24, sight: 3, cost: 140,
    tech: T.Combustion, naval: true, ocean: true }),
  U({ key: 'transport', name: 'Transport', icon: '🚛', cls: 'naval', moves: 6, strength: 6, sight: 2, cost: 110,
    tech: T.Combustion, naval: true, ocean: true, cargo: 4 }),
  // --- Aviation ---
  U({ key: 'fighter', name: 'Fighter', icon: '✈️', cls: 'air', moves: 1, strength: 20, ranged: 12, range: 6, sight: 4, cost: 150,
    tech: T.Aviation, air: true, interceptor: true }),
  U({ key: 'bomber', name: 'Bomber', icon: '🛩️', cls: 'air', moves: 1, strength: 10, ranged: 34, range: 8, sight: 3, cost: 200,
    tech: T.Aviation, air: true, vsCity: 25, vs: { naval: 50 } }),
  U({ key: 'flak', name: 'Anti-Air', icon: '🎯', cls: 'melee', moves: 1, strength: 20, sight: 2, cost: 110,
    tech: T.Aviation, antiAir: 2 }),
  U({ key: 'carrier', name: 'Carrier', icon: '🚢', cls: 'naval', moves: 5, strength: 14, sight: 3, cost: 180,
    tech: T.Aviation, naval: true, ocean: true, airCargo: 3 }),
  U({ key: 'missionary', name: 'Missionary', icon: '📿', cls: 'civil', moves: 2, strength: 0, sight: 1, cost: 50,
    tech: T.Theology, missionary: true }),
];

/** Unique unit: inherits stats, tech and resources of the replaced unit unless stated otherwise. */
const like = (base: number, u: Partial<UnitType> & Pick<UnitType, 'key' | 'name'>): UnitType => ({
  ...BASE_UNITS[base], replaces: base, ...u,
});
const UT = {
  Warrior: 3, Spearman: 4, Archer: 5, Horseman: 6, Swordsman: 7, Longbowman: 9, Pikeman: 10, Knight: 11, WarGalley: 14,
  Musketeer: 17, Worker: 1, Scout: 2, Frigate: 20,
} as const;
export const UNIT_TYPES: readonly UnitType[] = [
  ...BASE_UNITS,
  like(UT.Swordsman, { key: 'legionary', name: 'Legionary', icon: '🛡️', strength: 7 }),
  like(UT.Spearman, { key: 'hoplite', name: 'Hoplite', icon: '🏺', strength: 5 }),
  like(UT.Horseman, { key: 'chariot', name: 'Chariot', icon: '🛞', strength: 5 }),
  like(UT.Spearman, { key: 'immortal', name: 'Immortal', icon: '🌙', startAwards: [AwardId.Tenacious] }),
  like(UT.Longbowman, { key: 'crossbowman', name: 'Crossbowman', icon: '🏹', strength: 5, ranged: 6 }),
  like(UT.Pikeman, { key: 'samurai', name: 'Samurai', icon: '🎎', startRank: 1 }),
  like(UT.Knight, { key: 'war_elephant', name: 'War Elephant', icon: '🐘', strength: 13, moves: 1 }),
  like(UT.Warrior, { key: 'jaguar', name: 'Jaguar Warrior', icon: '🐆', strength: 3, startAwards: [AwardId.Woodsman] }),
  like(UT.Worker, { key: 'terrace_builder', name: 'Terrace Builder', icon: '⛰️', workRate: 1.25 }),
  like(UT.WarGalley, { key: 'longship', name: 'Longship', icon: '🐉', moves: 4 }),
  like(UT.Archer, { key: 'horse_archer', name: 'Horse Archer', icon: '🏇', moves: 2 }),
  like(UT.Musketeer, { key: 'janissary', name: 'Janissary', icon: '🪖', strength: 10 }),
  like(UT.Knight, { key: 'gendarme', name: 'Gendarme', icon: '🐎', strength: 12 }),
  like(UT.Musketeer, { key: 'arquebusier', name: 'Arquebusier', icon: '🎯', cityDefense: 25 }),
  like(UT.Frigate, { key: 'east_indiaman', name: 'East Indiaman', icon: '🚢', cargo: 3, trade: true }),
  like(UT.Swordsman, { key: 'almogavar', name: 'Almogávar', icon: '🗡️', moves: 2 }),
  like(UT.Scout, { key: 'bandeirante', name: 'Bandeirante', icon: '🧗', strength: 3, sight: 3 }),
  // Zulu: short stabbing spear (iklwa) and fast marches – a spearman with two moves (own design)
  like(UT.Spearman, { key: 'iklwa', name: 'Iklwa Warrior', icon: '🐂', moves: 2 }),
  // Standard unit appended after the unique units (indices are stored in save games).
  U({ key: 'work_boat', name: 'Work Boat', icon: '🎣', cls: 'civil', moves: 2, strength: 0, sight: 1, canWork: true, cost: 30,
    tech: T.Fishing, naval: true, lakes: true }),
  // --- Robotics age ---
  U({ key: 'drone', name: 'Drone', icon: '🛸', cls: 'air', moves: 1, strength: 6, ranged: 16, range: 5, sight: 5, cost: 80,
    tech: T.Drones, air: true }),
  U({ key: 'combat_robot', name: 'Combat Robot', icon: '🤖', cls: 'melee', moves: 2, strength: 40, sight: 2, cost: 240,
    tech: T.AutonomousWeapons, resources: ['iron'] }),
];

/**
 * Upgrade lines: successor of a standard unit (unique units follow the line of the unit they replace, see `upgradeOf`).
 * A unit whose successor can be built is outdated (no longer buildable) and can be upgraded for gold (sim/upgrade.ts).
 * Every step stays within its class, so the unit's awards keep applying.
 */
const UPGRADES: Partial<Record<number, number>> = {
  [UnitTypeId.Warrior]: UnitTypeId.Swordsman,
  [UnitTypeId.Swordsman]: UnitTypeId.Musketeer,
  [UnitTypeId.Spearman]: UnitTypeId.Pikeman,
  [UnitTypeId.Pikeman]: UnitTypeId.Musketeer,
  [UnitTypeId.Musketeer]: UnitTypeId.Rifleman,
  [UnitTypeId.Rifleman]: UnitTypeId.Infantry,
  [UnitTypeId.Infantry]: UnitTypeId.CombatRobot,
  [UnitTypeId.Archer]: UnitTypeId.Longbowman,
  [UnitTypeId.Horseman]: UnitTypeId.Knight,
  [UnitTypeId.Knight]: UnitTypeId.Cavalry,
  [UnitTypeId.Cavalry]: UnitTypeId.Tank,
  [UnitTypeId.Catapult]: UnitTypeId.Trebuchet,
  [UnitTypeId.Trebuchet]: UnitTypeId.Cannon,
  [UnitTypeId.Cannon]: UnitTypeId.Artillery,
  [UnitTypeId.Galley]: UnitTypeId.Caravel,
  [UnitTypeId.Caravel]: UnitTypeId.Transport,
  [UnitTypeId.WarGalley]: UnitTypeId.Frigate,
  [UnitTypeId.Frigate]: UnitTypeId.Ironclad,
  [UnitTypeId.Ironclad]: UnitTypeId.Destroyer,
};

/** Direct successor of a unit type (standard unit; unique units use the line of the unit they replace) – or undefined. */
export function upgradeOf(type: number): number | undefined {
  return UPGRADES[UNIT_TYPES[type].replaces ?? type];
}

export function isAir(type: number): boolean {
  return UNIT_TYPES[type].air === true;
}

export function isNaval(type: number): boolean {
  return UNIT_TYPES[type].naval === true;
}

/** Units every civilization starts with. */
export const START_UNITS: readonly number[] = [UnitTypeId.Settler, UnitTypeId.Warrior, UnitTypeId.Scout];

export function maxMoves(type: number): number {
  return UNIT_TYPES[type].moves * MOVE_SCALE;
}

export function isCombat(type: number): boolean {
  return UNIT_TYPES[type].strength > 0;
}

export function unitMaxMoves(type: number, awards: readonly number[]): number {
  let m = UNIT_TYPES[type].moves;
  for (const a of awards) m += AWARDS[a].moves ?? 0;
  return m * MOVE_SCALE;
}
