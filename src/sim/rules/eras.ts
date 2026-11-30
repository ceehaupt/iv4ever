import { TECHS } from './techs';

/**
 * Zeitalter eines Volks – abgeleitet aus der höchsten erforschten Technologiestufe.
 * Bisher nur für die Darstellung (Aussehen der Städte in der Detailansicht).
 */
export interface EraType {
  key: string;
  name: string;
  /** Ab dieser Technologiestufe (tier) beginnt das Zeitalter. */
  minTier: number;
}

export const ERAS: readonly EraType[] = [
  { key: 'antiquity', name: 'Antike', minTier: 1 },
  { key: 'middle_ages', name: 'Mittelalter', minTier: 6 },
  { key: 'enlightenment', name: 'Aufklärung', minTier: 8 },
  { key: 'industrial', name: 'Industrialisierung', minTier: 10 },
  { key: 'modern', name: 'Moderne', minTier: 12 },
  { key: 'robotics', name: 'Robotikzeitalter', minTier: 14 },
];

/** Index des Zeitalters zu den bekannten Technologien (techs[id] = 1 bekannt). */
export function eraOfTechs(techs: ArrayLike<number>): number {
  let tier = 0;
  for (let id = 0; id < TECHS.length; id++) if (techs[id] && TECHS[id].tier > tier) tier = TECHS[id].tier;
  let era = 0;
  for (let e = 0; e < ERAS.length; e++) if (tier >= ERAS[e].minTier) era = e;
  return era;
}
