// City-states: small independent cities (one city, no expansion) that civilizations court with gold and quests.
// Our own design and numbers (see docs/RULES.md → City-states); the mechanic is a genre convention.

/** What a city-state gives its friends and its ally. */
export type CityStateKind = 'seafaring' | 'artisan' | 'martial' | 'merchant';

export const CITY_STATE_KINDS: readonly CityStateKind[] = ['seafaring', 'artisan', 'martial', 'merchant'];

/**
 * Bonus per turn for friends / the ally. food: into the capital's food store (ally: also `allyFoodOthers` into every other city);
 * culture: into the capital; gold: into the treasury; unitEvery: a gifted combat unit every n turns.
 */
export interface CityStateBonus {
  food?: number;
  allyFoodOthers?: number;
  culture?: number;
  gold?: number;
  unitEvery?: number;
}

export const CITY_STATE_BONUS: Record<CityStateKind, { friend: CityStateBonus; ally: CityStateBonus }> = {
  seafaring: { friend: { food: 2 }, ally: { food: 3, allyFoodOthers: 1 } },
  artisan: { friend: { culture: 2 }, ally: { culture: 5 } },
  martial: { friend: { unitEvery: 20 }, ally: { unitEvery: 11 } },
  merchant: { friend: { gold: 3 }, ally: { gold: 7 } },
};

/** Historical city-states and trading cities (not used by the civilizations' city lists). */
export const CITY_STATE_NAMES: readonly string[] = [
  'Ugarit', 'Ebla', 'Mari', 'Lagash', 'Kish', 'Knossos', 'Mycenae', 'Novgorod', 'Timbuktu', 'Kilwa', 'Malacca', 'Aksum',
  'Petra', 'Palmyra', 'Dilmun', 'Tikal', 'Caral', 'Sijilmasa', 'Djenné', 'Gao', 'Mapungubwe', 'Hormuz', 'Gades', 'Visby',
  'Bruges', 'Antioch', 'Calicut', 'Bukhara',
];

/** Choices in the game setup; the default count depends on the world size. */
export const CITY_STATE_COUNTS: readonly number[] = [2, 3, 4, 6, 8, 10, 12];
export const MAX_CITY_STATES = 12;
export function defaultCityStates(players: number): number {
  return players <= 2 ? 2 : players <= 4 ? 4 : players <= 6 ? 6 : players <= 8 ? 8 : 10;
}

/** Influence: friend from FRIEND, ally from ALLY (and the most influence of all). */
export const INFLUENCE_FRIEND = 30;
export const INFLUENCE_ALLY = 60;
export const INFLUENCE_MIN = -60;
export const INFLUENCE_MAX = 150;
/** Influence moves this much per turn towards 0 (faster down when angry? no – the same both ways). */
export const INFLUENCE_DRIFT = 1;
/** Declaring war on a city-state: the others lose trust in the aggressor. */
export const WAR_PENALTY_OTHERS = 15;
/** Conquering a city-state: all others lose this much influence with the conqueror. */
export const CONQUEST_PENALTY = 25;

/** Gold gifts: allowed amounts in the UI; influence falls with the game's progress (gold is worth less later). */
export const GIFT_AMOUNTS: readonly number[] = [50, 100, 250];
export const MIN_GIFT = 25;
export function giftInfluence(gold: number, turn: number): number {
  return Math.floor((gold * 40) / (100 + turn));
}

/** Quests: reward, how long one stays open, pause before the next one. */
export const QUEST_REWARD = 40;
export const QUEST_TURNS = 30;
export const QUEST_PAUSE_MIN = 6;
export const QUEST_PAUSE_MAX = 14;
/** A raider camp counts as "near" within this distance of the city-state. */
export const QUEST_CAMP_RANGE = 8;

/** Defenders a city-state keeps in its city. */
export function cityStateDefenders(size: number, threatened: boolean): number {
  return 2 + (size >= 6 ? 1 : 0) + (threatened ? 1 : 0);
}
