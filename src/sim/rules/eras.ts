import { TECHS } from './techs';

/**
 * A civilization's era – derived from the highest researched technology tier.
 * So far used only for rendering (city appearance in the detailed view).
 */
export interface EraType {
  key: string;
  name: string;
  /** The era starts at this technology tier. */
  minTier: number;
}

export const ERAS: readonly EraType[] = [
  { key: 'antiquity', name: 'Antiquity', minTier: 1 },
  { key: 'middle_ages', name: 'Middle Ages', minTier: 6 },
  { key: 'enlightenment', name: 'Enlightenment', minTier: 8 },
  { key: 'industrial', name: 'Industrial Age', minTier: 10 },
  { key: 'modern', name: 'Modern Age', minTier: 12 },
  { key: 'robotics', name: 'Robotics Age', minTier: 14 },
];

/** Era index for the known technologies (techs[id] = 1 means known). */
export function eraOfTechs(techs: ArrayLike<number>): number {
  let tier = 0;
  for (let id = 0; id < TECHS.length; id++) if (techs[id] && TECHS[id].tier > tier) tier = TECHS[id].tier;
  let era = 0;
  for (let e = 0; e < ERAS.length; e++) if (tier >= ERAS[e].minTier) era = e;
  return era;
}
