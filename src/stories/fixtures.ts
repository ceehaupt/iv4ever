import type { CityView, ResearchView, UnitView } from '../protocol';
import type { BuildItem, CityReport } from '../sim/city';
import { tilesAround } from '../sim/hex';
import type { GameMap } from '../sim/map';
import { generateWorld } from '../sim/mapgen';
import type { SaveMeta } from '../sim/save';
import { BuildingId } from '../sim/rules/buildings';
import { TECHS } from '../sim/rules/techs';
import { UNIT_TYPES, UnitTypeId } from '../sim/rules/units';

// Beispieldaten für Stories – Namen und IDs aus den echten Regeltabellen, Zahlen frei gewählt.

export const unit = (id: number): BuildItem => ({ kind: 'unit', id });
export const building = (id: number): BuildItem => ({ kind: 'building', id });

export function cityReport(over: Partial<CityReport> = {}): CityReport {
  return {
    yields: { food: 5, prod: 4, trade: 3 },
    research: 2,
    gold: 1,
    culture: 3,
    foodUpkeep: 4,
    surplus: 1,
    foodToGrow: 20,
    specialists: 0,
    moodLimit: 5,
    unhappy: 0,
    unrest: false,
    supplyLimit: 8,
    supplyDeficit: 0,
    efficiency: 1,
    radius: 1,
    connected: true,
    coastal: false,
    ...over,
  };
}

type Own = NonNullable<CityView['own']>;

/** Eigene Stadt mit sinnvollen Standardwerten; `own` wird flach überschrieben. */
export function ownCity(over: Partial<Omit<CityView, 'own'>> = {}, own: Partial<Own> = {}): CityView {
  return {
    id: 1,
    owner: 0,
    name: 'Memphis',
    tile: 0,
    size: 3,
    capital: true,
    defense: 0,
    religion: null,
    holy: false,
    era: 0,
    ...over,
    own: {
      foodStored: 12,
      pollution: 0,
      prodStored: 9,
      culture: 27,
      cultureToNext: 23,
      queue: [unit(UnitTypeId.Settler)],
      buildings: [BuildingId.Palace],
      worked: [],
      locked: [],
      workable: [],
      available: [
        unit(UnitTypeId.Settler), unit(UnitTypeId.Worker), unit(UnitTypeId.Warrior), unit(UnitTypeId.Archer),
        building(BuildingId.Monument), building(BuildingId.Granary), building(BuildingId.Palisade),
      ],
      lockedUnits: [{ id: UnitTypeId.Horseman, reason: 'braucht Pferde' }],
      report: cityReport(),
      turnsToGrow: 8,
      turnsToBuild: 5,
      producing: { name: 'Siedler', cost: 35 },
      routes: [],
      ...own,
    },
  };
}

/** Technologie-Index über den Schlüssel (robust gegen neue Einträge). */
export function tech(key: string): number {
  const i = TECHS.findIndex((t) => t.key === key);
  if (i < 0) throw new Error(`Technologie ${key} unbekannt`);
  return i;
}

export function research(over: Partial<ResearchView> = {}): ResearchView {
  return { known: [], goal: -1, current: -1, progress: 0, perTurn: 4, ...over };
}

/** Kleine erzeugte Welt (feste Saat) für Pixi-Stories – einmal je Saat berechnet. */
const worlds = new Map<number, { map: GameMap; starts: number[] }>();
export function world(seed = 7): { map: GameMap; starts: number[] } {
  let w = worlds.get(seed);
  if (!w) {
    w = generateWorld({ width: 28, height: 18, seed, players: 3 });
    worlds.set(seed, w);
  }
  return w;
}

/** Besitzfelder rund um Städte (Radius 2) für Grenzen. */
export function ownership(map: GameMap, cities: readonly CityView[]): Int16Array {
  const owner = new Int16Array(map.width * map.height).fill(-1);
  for (const c of cities) for (const t of tilesAround(map, c.tile, 2)) owner[t] = c.owner;
  return owner;
}

const SAVE_SAMPLES: readonly Omit<SaveMeta, 'slot' | 'savedAt'>[] = [
  { label: 'Ägypter', turn: 87, mapLabel: 'Kontinente · Standard', people: 0, color: 0 },
  { label: 'Autosave', turn: 142, mapLabel: 'Inselwelt · Groß', people: 3, color: 5 },
  { label: 'Hotseat mit Lea', turn: 23, mapLabel: 'Pangäa · Klein', people: 6, color: 2 },
  { label: 'Szenario: Mittelmeer', turn: 1, mapLabel: 'Mittelmeer' },
  { label: 'Babylonier', turn: 210, mapLabel: 'Kontinente · Riesig', people: 1, color: 1 },
];

/** `count` Speicherstände, der erste ist der neueste (feste Zeitpunkte, damit Stories stabil bleiben). */
export function saveList(count: number): SaveMeta[] {
  const base = Date.UTC(2026, 10, 30, 18, 0);
  return Array.from({ length: count }, (_, i) => ({
    ...SAVE_SAMPLES[i % SAVE_SAMPLES.length],
    slot: `slot-${i}`,
    savedAt: base - i * 26 * 3600_000,
  }));
}

/** Einheit für Karten-Stories; Typ per Schlüssel aus den Regeltabellen. */
export function unitView(key: string, over: Partial<UnitView> = {}): UnitView {
  const type = UNIT_TYPES.findIndex((t) => t.key === key);
  if (type < 0) throw new Error(`Einheitentyp ${key} unbekannt`);
  return {
    id: 1, type, owner: 0, tile: 0, moves: UNIT_TYPES[type].moves, maxMoves: UNIT_TYPES[type].moves, orders: 0,
    path: null, job: null, hp: 100, xp: 0, rank: 0, awards: [], xpNext: 10, awardChoices: [], picks: 0, progress: [],
    carriedBy: null, auto: false,
    ...over,
  };
}
