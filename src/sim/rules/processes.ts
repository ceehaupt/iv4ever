import { TechId } from './techs';

/**
 * Conversions: instead of a unit or building, a city turns its production into research, gold or culture
 * (1 production → 1 of the output, after all production bonuses). Our own selection of technologies.
 * A conversion never finishes; in the build list it always stands last and runs while nothing else is queued.
 * Only append indices at the end – they are stored in save games.
 */
export const ProcessId = { Research: 0, Wealth: 1, Festivals: 2 } as const;

export interface ProcessInfo {
  key: string;
  name: string;
  icon: string;
  tech: number;
  /** What the production becomes. */
  output: 'research' | 'gold' | 'culture';
  description: string;
}

export const PROCESSES: readonly ProcessInfo[] = [
  { key: 'research', name: 'Research', icon: '🔬', tech: TechId.Writing, output: 'research', description: 'Turns the city\'s production into research (1 : 1).' },
  { key: 'wealth', name: 'Wealth', icon: '💰', tech: TechId.Currency, output: 'gold', description: 'Turns the city\'s production into gold (1 : 1).' },
  { key: 'festivals', name: 'Festivals', icon: '🎭', tech: TechId.Drama, output: 'culture', description: 'Turns the city\'s production into culture (1 : 1).' },
];
