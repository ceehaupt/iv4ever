import type { Player } from './game';
import { nextStepTowards } from './rules/techs';

/** A player's current research (without access to the full state). */
export function currentResearchOf(p: Player): number {
  return p.goal >= 0 ? nextStepTowards(p.techs, p.goal) : -1;
}
