import { TechId } from './techs';

/**
 * Doctrines – our own policy system: exactly one doctrine applies per category (government, economy, society).
 * Changing one triggers one turn of "upheaval" (no research, no gold).
 */
export type DoctrineCategory = 'gov' | 'econ' | 'society';

export const CATEGORY_NAMES: Record<DoctrineCategory, string> = { gov: 'Government', econ: 'Economy', society: 'Society' };

export interface DoctrineEffects {
  prodPct?: number;
  researchPct?: number;
  goldPct?: number;
  culturePct?: number;
  mood?: number;
  supply?: number;
  /** Additional upkeep-free units per city. */
  freeUnits?: number;
  /** Experience for new combat units. */
  xp?: number;
  /** Mood per city while at war (negative = war weariness). */
  warMood?: number;
  /** Additional trade per trade route. */
  routeTrade?: number;
}

export interface Doctrine {
  key: string;
  name: string;
  category: DoctrineCategory;
  tech: number | null;
  effects: DoctrineEffects;
  description: string;
}

const T = TechId;

/** Index = doctrine ID. The first option per category is the default state. */
export const DOCTRINES: readonly Doctrine[] = [
  { key: 'council', name: 'Tribal Council', category: 'gov', tech: null, effects: {}, description: 'Default state without special effects.' },
  { key: 'monarchy', name: 'Hereditary Monarchy', category: 'gov', tech: T.Mysticism, effects: { mood: 1, freeUnits: 1 },
    description: '+1 mood per city, +1 free unit per city.' },
  { key: 'republic', name: 'Civic Republic', category: 'gov', tech: T.Law, effects: { researchPct: 10, goldPct: 10, warMood: -1 },
    description: '+10% research and gold, −1 mood per city while at war.' },
  { key: 'democracy', name: 'Rule of the People', category: 'gov', tech: T.Constitution, effects: { researchPct: 15, goldPct: 20, warMood: -2 },
    description: '+15% research, +20% gold, −2 mood per city while at war.' },
  { key: 'autocracy', name: 'Power State', category: 'gov', tech: T.Ideologies, effects: { prodPct: 15, xp: 5, mood: -1 },
    description: '+15% production, new combat units +5 experience, −1 mood.' },
  { key: 'barter', name: 'Barter Economy', category: 'econ', tech: null, effects: {}, description: 'Default state without special effects.' },
  { key: 'guilds', name: 'Guild System', category: 'econ', tech: T.Currency, effects: { prodPct: 10, goldPct: -5 },
    description: '+10% production, −5% gold.' },
  { key: 'mercantile', name: 'Merchant Rule', category: 'econ', tech: T.Banking, effects: { goldPct: 20, researchPct: -5 },
    description: '+20% gold, −5% research.' },
  { key: 'free_market', name: 'Free Market', category: 'econ', tech: T.Economics, effects: { goldPct: 15, routeTrade: 2 },
    description: '+15% gold, +2 trade per trade route.' },
  { key: 'planned', name: 'Planned Economy', category: 'econ', tech: T.Industrialization, effects: { prodPct: 20, mood: -1 },
    description: '+20% production, −1 mood.' },
  { key: 'ancestors', name: 'Ancestor Worship', category: 'society', tech: null, effects: {}, description: 'Default state without special effects.' },
  { key: 'temple_duty', name: 'Temple Duty', category: 'society', tech: T.Theology, effects: { mood: 2, culturePct: 10 },
    description: '+2 mood, +10% culture.' },
  { key: 'scholarship', name: 'Ideal of Learning', category: 'society', tech: T.Education, effects: { researchPct: 15 },
    description: '+15% research.' },
  { key: 'liberty', name: 'Civil Liberties', category: 'society', tech: T.Constitution, effects: { mood: 1, culturePct: 25 },
    description: '+1 mood, +25% culture.' },
  { key: 'welfare', name: 'Welfare State', category: 'society', tech: T.Medicine, effects: { supply: 2, mood: 1, goldPct: -10 },
    description: '+2 supply, +1 mood, −10% gold.' },
];

export const DEFAULT_DOCTRINES: Record<DoctrineCategory, number> = { gov: 0, econ: 5, society: 10 };

export function sumEffects(ids: readonly number[]): Required<DoctrineEffects> {
  const out: Required<DoctrineEffects> = {
    prodPct: 0, researchPct: 0, goldPct: 0, culturePct: 0, mood: 0, supply: 0, freeUnits: 0, xp: 0, warMood: 0, routeTrade: 0,
  };
  for (const id of ids) {
    const e = DOCTRINES[id].effects;
    for (const k of Object.keys(out) as (keyof DoctrineEffects)[]) out[k] += e[k] ?? 0;
  }
  return out;
}
