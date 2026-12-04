import { TechId } from './techs';

/**
 * Buildings and world wonders – our own selection and values.
 * A world wonder (wonder: true) can exist only once in the whole world.
 * Only append new entries at the end: the indices are stored in save games.
 */
export const BuildingId = {
  Palace: 0,
  Monument: 1,
  Shrine: 2,
  Granary: 3,
  Well: 4,
  Palisade: 5,
  Library: 6,
  Market: 7,
  Harbor: 8,
  Barracks: 9,
  Forge: 10,
  Aqueduct: 11,
  Theater: 12,
  Courthouse: 13,
  University: 14,
  Castle: 15,
  Cathedral: 16,
  Bank: 17,
  EternalFlame: 18,
  TerraceGardens: 19,
  SkyWatch: 20,
  GreatAmphitheater: 21,
  TradersHarbor: 22,
  AncestorsWall: 23,
  SagesAcademy: 24,
  PrintingHouse: 25,
  Laboratory: 26,
  Factory: 27,
  PowerPlant: 28,
  Hospital: 29,
  StockExchange: 30,
  Stadium: 31,
  RadioTower: 32,
  LaunchPad: 33,
  StarDrive: 34,
  HabitatModule: 35,
  WorldFair: 36,
  BeaconOfKnowledge: 37,
  Recycling: 38,
  DataCenter: 39,
  MediaCenter: 40,
  GeneticsLab: 41,
} as const;

export interface BuildingType {
  key: string;
  name: string;
  icon: string;
  cost: number;
  /** false = cannot be built (e.g. the palace comes with the first city). */
  buildable: boolean;
  /** Required technology (null = none). */
  tech: number | null;
  /** Required building in the same city. */
  requires?: number;
  /** Only in cities by the sea. */
  coastal?: boolean;
  wonder?: boolean;
  culture: number;
  /** Additional content citizens in this city. */
  mood: number;
  /** Additional supplied citizens in this city. */
  supply: number;
  /** Share of the food store that is kept after growth. */
  keepFood: number;
  /** Defense bonus in percent (effective from M5 on). */
  defense: number;
  /** Percentage bonuses of this city. */
  researchPct?: number;
  goldPct?: number;
  prodPct?: number;
  /** Flat trade/research bonus of this city. */
  trade?: number;
  research?: number;
  /** +food on worked water tiles. */
  waterFood?: number;
  /** City does not count towards city upkeep. */
  noUpkeep?: boolean;
  /** Part of the grand project (once per player; all parts = project victory). */
  project?: boolean;
  /** Pollution per turn (negative = relief). */
  pollution?: number;
  /** Applies in all of the owner's cities (wonders). */
  all?: { mood?: number; supply?: number; specialistTrade?: number; coastalTrade?: number; defense?: number };
  description: string;
}

const B = (b: Omit<BuildingType, 'buildable' | 'culture' | 'mood' | 'supply' | 'keepFood' | 'defense'> &
  Partial<Pick<BuildingType, 'buildable' | 'culture' | 'mood' | 'supply' | 'keepFood' | 'defense'>>): BuildingType => ({
  buildable: true,
  culture: 0,
  mood: 0,
  supply: 0,
  keepFood: 0,
  defense: 0,
  ...b,
});

const T = TechId;

export const BUILDINGS: readonly BuildingType[] = [
  B({ key: 'palace', name: 'Palace', icon: '🏛️', cost: 0, buildable: false, tech: null, culture: 2, mood: 1, research: 3,
    description: 'Seat of government. +3 research, +2 culture, +1 mood. Other cities connect to it via the trade network.' }),
  B({ key: 'monument', name: 'Monument', icon: '🗿', cost: 25, tech: null, culture: 2,
    description: '+2 culture – borders grow faster.' }),
  B({ key: 'shrine', name: 'Shrine', icon: '⛩️', cost: 35, tech: T.Mysticism, culture: 1, mood: 2,
    description: '+2 mood, +1 culture.' }),
  B({ key: 'granary', name: 'Granary', icon: '🌾', cost: 45, tech: T.Pottery, keepFood: 0.4,
    description: 'After growth, 40% of the food stays in store.' }),
  B({ key: 'well', name: 'Well', icon: '⛲', cost: 30, tech: null, supply: 2,
    description: '+2 supply.' }),
  B({ key: 'palisade', name: 'Palisade', icon: '🪵', cost: 40, tech: null, defense: 50,
    description: '+50% city defense.' }),
  B({ key: 'library', name: 'Library', icon: '📚', cost: 60, tech: T.Writing, culture: 1, researchPct: 50,
    description: '+50% research in this city, +1 culture.' }),
  B({ key: 'market', name: 'Market', icon: '🏪', cost: 60, tech: T.Currency, goldPct: 50, mood: 1,
    description: '+50% gold in this city, +1 mood.' }),
  B({ key: 'harbor', name: 'Harbor', icon: '⚓', cost: 55, tech: T.Sailing, coastal: true, waterFood: 1,
    description: '+1 food on worked water tiles.' }),
  B({ key: 'barracks', name: 'Barracks', icon: '🛡️', cost: 40, tech: T.BronzeWorking,
    description: 'New units start with experience.' }),
  B({ key: 'forge', name: 'Forge', icon: '⚒️', cost: 80, tech: T.IronWorking, prodPct: 25,
    description: '+25% production.' }),
  B({ key: 'aqueduct', name: 'Aqueduct', icon: '🚰', cost: 90, tech: T.Engineering, supply: 4,
    description: '+4 supply.' }),
  B({ key: 'theater', name: 'Theater', icon: '🎭', cost: 70, tech: T.Drama, culture: 2, mood: 2,
    description: '+2 mood, +2 culture.' }),
  B({ key: 'courthouse', name: 'Courthouse', icon: '⚖️', cost: 60, tech: T.Law, noUpkeep: true, mood: 1,
    description: 'City costs no upkeep, +1 mood.' }),
  B({ key: 'university', name: 'University', icon: '🎓', cost: 130, tech: T.Scholarship, requires: 6, culture: 1, researchPct: 50,
    description: '+50% research (on top of the library), +1 culture.' }),
  B({ key: 'castle', name: 'Castle', icon: '🏰', cost: 100, tech: T.Fortification, requires: 5, defense: 100,
    description: '+100% defense.' }),
  B({ key: 'cathedral', name: 'Cathedral', icon: '⛪', cost: 120, tech: T.Theology, culture: 3, mood: 3,
    description: '+3 mood, +3 culture.' }),
  B({ key: 'bank', name: 'Bank', icon: '🏦', cost: 110, tech: T.Banking, requires: 7, goldPct: 50,
    description: '+50% gold (on top of the market).' }),
  // --- World wonders ---
  B({ key: 'eternal_flame', name: 'Eternal Flame', icon: '🔥', cost: 90, tech: T.Mysticism, wonder: true, culture: 3, all: { mood: 1 },
    description: 'World wonder: +3 culture, +1 mood in all your cities.' }),
  B({ key: 'terrace_gardens', name: 'Terrace Gardens', icon: '🪴', cost: 120, tech: T.Irrigation, wonder: true, culture: 2, all: { supply: 2 },
    description: 'World wonder: +2 supply in all your cities, +2 culture.' }),
  B({ key: 'sky_watch', name: 'Sky Watch', icon: '🔭', cost: 150, tech: T.Astronomy, wonder: true, culture: 2, research: 3, researchPct: 50,
    description: 'World wonder: +3 research and +50% research in this city, +2 culture.' }),
  B({ key: 'great_amphitheater', name: 'Great Amphitheater', icon: '🏟️', cost: 140, tech: T.Drama, wonder: true, culture: 3, all: { mood: 1 }, mood: 2,
    description: 'World wonder: +1 mood in all your cities, +2 here, +3 culture.' }),
  B({ key: 'traders_harbor', name: 'Traders\' Harbor', icon: '⛵', cost: 130, tech: T.Seafaring, wonder: true, coastal: true, culture: 2, trade: 4, all: { coastalTrade: 1 },
    description: 'World wonder: +4 trade here, +1 trade in all your coastal cities.' }),
  B({ key: 'ancestors_wall', name: 'Wall of the Ancestors', icon: '🧱', cost: 170, tech: T.Fortification, wonder: true, culture: 2, all: { defense: 50 },
    description: 'World wonder: +50% defense in all your cities.' }),
  B({ key: 'sages_academy', name: 'Academy of Sages', icon: '🦉', cost: 180, tech: T.Philosophy, wonder: true, culture: 3, all: { specialistTrade: 1 },
    description: 'World wonder: specialists in all your cities +1 trade, +3 culture.' }),
  // --- Early modern and modern era (M8) ---
  B({ key: 'printing_house', name: 'Printing House', icon: '🖨️', cost: 110, tech: T.Printing, culture: 2, researchPct: 15,
    description: '+2 culture, +15% research.' }),
  B({ key: 'laboratory', name: 'Laboratory', icon: '🧪', cost: 220, tech: T.Computers, requires: 14, researchPct: 50,
    description: '+50% research (requires University).' }),
  B({ key: 'factory', name: 'Factory', icon: '🏭', cost: 200, tech: T.Industrialization, requires: 10, prodPct: 50, supply: -1, pollution: 2,
    description: '+50% production, −1 supply (requires Forge).' }),
  B({ key: 'power_plant', name: 'Power Plant', icon: '⚡', cost: 220, tech: T.Electricity, requires: 27, prodPct: 25, pollution: 3,
    description: '+25% production (requires Factory).' }),
  B({ key: 'hospital', name: 'Hospital', icon: '🏥', cost: 160, tech: T.Medicine, supply: 4, keepFood: 0.25,
    description: '+4 supply, 25% of food is kept after growth.' }),
  B({ key: 'stock_exchange', name: 'Stock Exchange', icon: '📈', cost: 200, tech: T.Economics, requires: 17, goldPct: 50,
    description: '+50% gold (requires Bank).' }),
  B({ key: 'stadium', name: 'Stadium', icon: '🏟', cost: 180, tech: T.Ideologies, mood: 4,
    description: '+4 mood.' }),
  B({ key: 'radio_tower', name: 'Radio Tower', icon: '📡', cost: 160, tech: T.Radio, culture: 4, mood: 1,
    description: '+4 culture, +1 mood.' }),
  B({ key: 'launch_pad', name: 'Launch Pad', icon: '🚀', cost: 700, tech: T.Rocketry, project: true,
    description: 'Grand project "Departure", part 1 of 3. All three parts = project victory.' }),
  B({ key: 'star_drive', name: 'Star Drive', icon: '☄️', cost: 900, tech: T.Computers, project: true,
    description: 'Grand project "Departure", part 2 of 3.' }),
  B({ key: 'habitat', name: 'Habitat Module', icon: '🛰️', cost: 1100, tech: T.Spaceflight, project: true,
    description: 'Grand project "Departure", part 3 of 3.' }),
  B({ key: 'world_fair', name: 'World Fair', icon: '🎡', cost: 380, tech: T.Industrialization, wonder: true, culture: 6, all: { mood: 1 },
    description: 'World wonder: +6 culture, +1 mood in all your cities.' }),
  B({ key: 'beacon', name: 'Beacon of Knowledge', icon: '💡', cost: 420, tech: T.Education, wonder: true, culture: 4, researchPct: 100,
    description: 'World wonder: +100% research in this city, +4 culture.' }),
  // Appended later (indices are stored in save games).
  B({ key: 'recycling', name: 'Recycling Center', icon: '♻️', cost: 160, tech: T.Ecology, pollution: -3, mood: 1,
    description: '−3 pollution, +1 mood.' }),
  // --- Robotics age ---
  B({ key: 'data_center', name: 'Data Center', icon: '🖥️', cost: 260, tech: T.ArtificialIntelligence, requires: 26, researchPct: 25, prodPct: 15, pollution: 1,
    description: '+25% research, +15% production (requires Laboratory).' }),
  B({ key: 'media_center', name: 'Media Center', icon: '📱', cost: 200, tech: T.SocialMedia, requires: 32, culture: 3, mood: 2,
    description: '+3 culture, +2 mood (requires Radio Tower).' }),
  B({ key: 'genetics_lab', name: 'Genetics Lab', icon: '🧬', cost: 220, tech: T.GeneticEngineering, requires: 29, supply: 3, keepFood: 0.5,
    description: '+3 supply, 50% of food is kept after growth (requires Hospital).' }),
];
