/** Kinds of players: civilizations (can win), city-states (one city, courted with influence) and the raiders. */

interface Kind {
  barbarian?: boolean;
  cityState?: unknown;
}

/** A civilization: plays for victory (not raiders, not a city-state). */
export function isMajor(p: Kind | undefined): boolean {
  return !!p && !p.barbarian && !p.cityState;
}

export function isCityState(p: Kind | undefined): boolean {
  return !!p && !!p.cityState;
}
