import { type TraitFx, type TraitKey, traitFx } from './traits';
import { UNIT_TYPES, UnitTypeId } from './units';

/**
 * Historical civilizations with a unique unit, city names and several leaders. Every leader brings their own
 * traits and their own AI personality; the unique unit belongs to the civilization.
 * Leaders are historical figures (freely changeable); values and traits are our own design.
 * Order of the civilizations = slot (also determines the base color), order of the leaders = index in the save game –
 * only ever append at the end. The first leader is the one from save games before the leader choice.
 */

/** Personality values 0–1, they steer the AI. */
export interface Personality {
  /** Inclination towards war and military. */
  aggression: number;
  /** Desire for many cities. */
  expansion: number;
  /** Weight on research and libraries. */
  science: number;
  /** Weight on wonders and culture. */
  builder: number;
}

export interface Leader extends Personality {
  name: string;
  traits: readonly TraitKey[];
}

/** A player's AI personality (stored like this in the save game): leader, civilization and personality values. */
export interface Persona extends Personality {
  leader: string;
  people: string;
}

export interface People {
  people: string;
  /** Unique unit (UnitTypeId); it replaces UNIT_TYPES[unique].replaces. */
  unique: number;
  /** Leaders to choose from (at least one). */
  leaders: readonly Leader[];
  /** City names in founding order (the first is the capital). */
  cities: readonly string[];
}

const U = UnitTypeId;
const L = (name: string, traits: TraitKey[], aggression: number, expansion: number, science: number, builder: number): Leader =>
  ({ name, traits, aggression, expansion, science, builder });

export const PERSONAS: readonly People[] = [
  { people: 'Romans', unique: U.Legionary,
    leaders: [L('Augustus', ['martial', 'builder'], 0.7, 0.8, 0.4, 0.6), L('Hadrian', ['defensive', 'trader'], 0.4, 0.5, 0.5, 0.8)],
    cities: ['Rome', 'Ostia', 'Capua', 'Ravenna', 'Mediolanum', 'Aquileia', 'Verona', 'Neapolis', 'Brundisium', 'Pompeii', 'Ariminum', 'Tarraco', 'Lugdunum', 'Londinium'] },
  { people: 'Greeks', unique: U.Hoplite,
    leaders: [L('Pericles', ['scholarly', 'seafaring'], 0.3, 0.75, 0.9, 0.6), L('Themistocles', ['seafaring', 'martial'], 0.6, 0.7, 0.5, 0.4)],
    cities: ['Athens', 'Sparta', 'Corinth', 'Thebes', 'Argos', 'Delphi', 'Miletus', 'Ephesus', 'Rhodes', 'Syracuse', 'Olympia', 'Megara', 'Massalia', 'Byzantion'] },
  { people: 'Egyptians', unique: U.Chariot,
    leaders: [L('Hatshepsut', ['builder', 'devout'], 0.3, 0.5, 0.4, 0.95), L('Thutmose III', ['martial', 'expansive'], 0.7, 0.7, 0.3, 0.5)],
    cities: ['Memphis', 'Waset', 'Alexandria', 'Giza', 'Abydos', 'Heliopolis', 'Aswan', 'Edfu', 'Sais', 'Tanis', 'Amarna', 'Bubastis', 'Elephantine', 'Hermopolis'] },
  { people: 'Persians', unique: U.Immortal,
    leaders: [L('Cyrus II', ['trader', 'expansive'], 0.5, 0.8, 0.5, 0.5), L('Shapur I', ['martial', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Pasargadae', 'Persepolis', 'Susa', 'Ekbatana', 'Isfahan', 'Shiraz', 'Tabriz', 'Rey', 'Hamadan', 'Kerman', 'Yazd', 'Merv', 'Bactra', 'Sardis'] },
  { people: 'Aztecs', unique: U.JaguarWarrior,
    leaders: [L('Itzcóatl', ['martial', 'devout'], 0.9, 0.6, 0.3, 0.4), L('Ahuitzotl', ['expansive', 'builder'], 0.7, 0.8, 0.3, 0.6)],
    cities: ['Tenochtitlan', 'Texcoco', 'Tlacopan', 'Tlatelolco', 'Xochimilco', 'Cholula', 'Coyoacán', 'Chalco', 'Azcapotzalco', 'Tula', 'Culhuacán', 'Tepeyac', 'Iztapalapa', 'Malinalco'] },
  { people: 'Indians', unique: U.WarElephant,
    leaders: [L('Chandragupta', ['devout', 'trader'], 0.2, 0.6, 0.6, 0.7), L('Harsha', ['scholarly', 'devout'], 0.2, 0.5, 0.8, 0.6)],
    cities: ['Pataliputra', 'Ujjain', 'Taxila', 'Varanasi', 'Mathura', 'Kannauj', 'Delhi', 'Agra', 'Madurai', 'Vijayanagara', 'Kanchipuram', 'Ayodhya', 'Nalanda', 'Pratishthana'] },
  { people: 'Ottomans', unique: U.Janissary,
    leaders: [L('Mehmed II', ['trader', 'defensive'], 0.6, 0.6, 0.5, 0.6), L('Murad II', ['martial', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Istanbul', 'Bursa', 'Edirne', 'Konya', 'Izmir', 'Ankara', 'Trabzon', 'Sinop', 'Amasya', 'Kayseri', 'Selanik', 'Iznik', 'Sivas', 'Antalya'] },
  { people: 'Inca', unique: U.TerraceBuilder,
    leaders: [L('Túpac Yupanqui', ['agrarian', 'defensive'], 0.4, 0.7, 0.4, 0.7), L('Viracocha Inca', ['expansive', 'builder'], 0.5, 0.8, 0.3, 0.7)],
    cities: ['Cusco', 'Machu Picchu', 'Quito', 'Cajamarca', 'Vilcabamba', 'Ollantaytambo', 'Pisac', 'Huánuco', 'Tumbes', 'Chan Chan', 'Vilcashuamán', 'Tiwanaku', 'Jauja', 'Tomebamba'] },
  { people: 'Japanese', unique: U.Samurai,
    leaders: [L('Tokugawa Ieyasu', ['martial', 'defensive'], 0.8, 0.4, 0.4, 0.4), L('Toyotomi Hideyoshi', ['trader', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Kyoto', 'Nara', 'Edo', 'Osaka', 'Kamakura', 'Nagasaki', 'Sendai', 'Kanazawa', 'Hiroshima', 'Nagoya', 'Sakai', 'Hakata', 'Himeji', 'Kagoshima'] },
  { people: 'Mongols', unique: U.HorseArcher,
    leaders: [L('Kublai Khan', ['martial', 'expansive'], 0.95, 0.8, 0.2, 0.1), L('Möngke Khan', ['trader', 'martial'], 0.8, 0.7, 0.3, 0.2)],
    cities: ['Karakorum', 'Avarga', 'Shangdu', 'Khanbaliq', 'Sarai', 'Almalyk', 'Kara-Khoto', 'Khovd', 'Uliastai', 'Tsetserleg', 'Otrar', 'Kharkhorum'] },
  { people: 'Chinese', unique: U.Crossbowman,
    leaders: [L('Kangxi', ['scholarly', 'agrarian'], 0.3, 0.6, 0.8, 0.6), L('Tang Taizong', ['expansive', 'trader'], 0.5, 0.8, 0.6, 0.5)],
    cities: ['Changan', 'Luoyang', 'Beijing', 'Nanjing', 'Kaifeng', 'Hangzhou', 'Chengdu', 'Xianyang', 'Guangzhou', 'Suzhou', 'Datong', 'Anyang', 'Yangzhou', 'Wuchang'] },
  { people: 'Norsemen', unique: U.Longship,
    leaders: [L('Harald Fairhair', ['seafaring', 'expansive'], 0.8, 0.7, 0.3, 0.2), L('Cnut the Great', ['trader', 'martial'], 0.6, 0.6, 0.4, 0.3)],
    cities: ['Trondheim', 'Bergen', 'Uppsala', 'Birka', 'Hedeby', 'Ribe', 'Roskilde', 'Kaupang', 'Sigtuna', 'Oslo', 'Jelling', 'Stavanger', 'Tønsberg', 'Lund'] },
  // [2026-12-01] Central and Western European civilizations. Leaders deliberately not the most obvious ones from
  // well-known genre titles; unique units are our own design (see docs/OPEN-ISSUES.md → Legal).
  { people: 'French', unique: U.Gendarme,
    leaders: [L('Henry IV', ['builder', 'agrarian'], 0.5, 0.6, 0.5, 0.75), L('Louis IX', ['devout', 'defensive'], 0.4, 0.5, 0.5, 0.7)],
    cities: ['Paris', 'Orléans', 'Reims', 'Lyon', 'Bordeaux', 'Marseille', 'Rouen', 'Tours', 'Toulouse', 'Chartres', 'Amiens', 'Avignon', 'Nantes', 'Dijon'] },
  { people: 'Germans', unique: U.Arquebusier,
    leaders: [L('Otto I', ['scholarly', 'defensive'], 0.5, 0.75, 0.8, 0.6), L('Charles IV', ['builder', 'trader'], 0.3, 0.6, 0.7, 0.7)],
    cities: ['Aachen', 'Magdeburg', 'Cologne', 'Mainz', 'Regensburg', 'Nuremberg', 'Lübeck', 'Frankfurt', 'Augsburg', 'Hamburg', 'Worms', 'Quedlinburg', 'Erfurt', 'Bremen'] },
  { people: 'English', unique: U.EastIndiaman,
    leaders: [L('Alfred the Great', ['seafaring', 'trader'], 0.5, 0.65, 0.45, 0.5), L('Henry II', ['agrarian', 'defensive'], 0.6, 0.7, 0.4, 0.5)],
    cities: ['Winchester', 'London', 'York', 'Canterbury', 'Bristol', 'Oxford', 'Norwich', 'Exeter', 'Lincoln', 'Chester', 'Plymouth', 'Southampton', 'Durham', 'Cambridge'] },
  { people: 'Spanish', unique: U.Almogavar,
    leaders: [L('Charles V', ['devout', 'expansive'], 0.7, 0.85, 0.4, 0.6), L('Ferdinand III', ['martial', 'devout'], 0.8, 0.8, 0.3, 0.5)],
    cities: ['Toledo', 'Madrid', 'Seville', 'Granada', 'Córdoba', 'Valladolid', 'Burgos', 'Salamanca', 'Zaragoza', 'Valencia', 'Barcelona', 'Cádiz', 'León', 'Santiago de Compostela'] },
  { people: 'Portuguese', unique: U.Bandeirante,
    leaders: [L('Manuel I', ['seafaring', 'devout'], 0.4, 0.8, 0.55, 0.55), L('John II', ['seafaring', 'scholarly'], 0.4, 0.75, 0.7, 0.5)],
    cities: ['Lisbon', 'Porto', 'Coimbra', 'Braga', 'Évora', 'Guimarães', 'Sagres', 'Lagos', 'Faro', 'Setúbal', 'Tomar', 'Aveiro', 'Viseu', 'Funchal'] },
  // Zulu: a single leader. Unique unit is our own design (not taken from other games).
  { people: 'Zulu', unique: U.Iklwa,
    leaders: [L('Shaka', ['martial', 'agrarian'], 0.95, 0.7, 0.2, 0.2)],
    cities: ['KwaBulawayo', 'Dukuza', 'Mgungundlovu', 'oNdini', 'Nobamba', 'Mahlabathini', 'Eshowe', 'Nongoma', 'Nkandla', 'Babanango', 'Esikhawini', 'Hlobane', 'Isandlwana', 'Mtubatuba'] },
];

/** A player's civilization (via their slot), otherwise undefined (raiders, very old save games). */
export function peopleOf(p: { slot?: number; barbarian?: boolean }): People | undefined {
  return p.barbarian || p.slot === undefined ? undefined : PERSONAS[p.slot];
}

/** A player's leader (index `ruler` within the civilization; missing in older save games → first leader). */
export function leaderOf(p: { slot?: number; ruler?: number; barbarian?: boolean }): Leader | undefined {
  const people = peopleOf(p);
  return people ? (people.leaders[p.ruler ?? 0] ?? people.leaders[0]) : undefined;
}

/** A player's bundled traits – they belong to the leader (none for raiders). */
export function playerTraits(p: { slot?: number; ruler?: number; barbarian?: boolean }): TraitFx {
  return traitFx(leaderOf(p)?.traits);
}

const personaCache = new Map<string, Persona>();

/** AI personality from civilization and leader (same input → same object). */
export function personaOf(slot: number, ruler: number): Persona {
  const key = `${slot}:${ruler}`;
  let p = personaCache.get(key);
  if (!p) {
    const people = PERSONAS[slot];
    const l = people.leaders[ruler] ?? people.leaders[0];
    p = { leader: l.name, people: people.people, aggression: l.aggression, expansion: l.expansion, science: l.science, builder: l.builder };
    personaCache.set(key, p);
  }
  return p;
}

/** Leader for a slot when nobody chooses (computer players, random): deterministic per seed. */
export function rulerFor(seed: number, slot: number): number {
  const n = PERSONAS[slot]?.leaders.length ?? 1;
  return (Math.floor(seed / PERSONAS.length) + slot) % n;
}

/** Unit a civilization gets instead of `type` (its unique unit), otherwise `type`. */
export function unitForPeople(people: People | undefined, type: number): number {
  return people !== undefined && UNIT_TYPES[people.unique].replaces === type ? people.unique : type;
}

/** Number of player colors (palettes in render/palette.ts have exactly this many entries). */
export const PLAYER_COLOR_COUNT = 18;
/** Maximum length of custom names (leader, civilization). */
export const MAX_NAME_LENGTH = 24;

/** Choice of a human seat in an online game (civilization, color, names); missing values are assigned by seed. */
export interface SeatChoice {
  /** Civilization (index in PERSONAS). */
  leader?: number;
  /** Leader within the civilization (index in its leaders). */
  ruler?: number;
  /** Color (slot in the player palette). */
  color?: number;
  leaderName?: string;
  peopleName?: string;
  /** Name of the player in the lobby. */
  user?: string;
}

/** Sanitize a custom name: no HTML special characters, whitespace collapsed, truncated; empty = undefined. */
export function cleanName(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
  return s || undefined;
}

/**
 * Color (palette slot) per player: colors chosen by humans first, everyone else takes their civilization's color
 * or – if already taken – the next free one. That way no two civilizations look alike.
 */
export function assignColors(slots: readonly number[], chosen: readonly (number | undefined)[]): number[] {
  const n = PLAYER_COLOR_COUNT;
  const used = new Set<number>();
  const colors = slots.map((_, i) => {
    const c = chosen[i];
    if (c !== undefined && Number.isInteger(c) && c >= 0 && c < n && !used.has(c)) {
      used.add(c);
      return c;
    }
    return -1;
  });
  return colors.map((c, i) => {
    if (c >= 0) return c;
    let k = slots[i] % n;
    for (let tries = 0; used.has(k) && tries < n; tries++) k = (k + 1) % n;
    used.add(k);
    return k;
  });
}

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert',
};

/** AI yield factor on production, research and growth. */
export const AI_BONUS: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.25, expert: 1.5 };

/**
 * Slot in PERSONAS (civilization, color) per player, deterministic per seed and without repetition.
 * chosen[i] = slot chosen by a human (or undefined). Computer players get the slots in order starting at the
 * seed offset – like personaFor, but skipping the chosen ones – then humans without a choice get the rest.
 */
export function assignSlots(seed: number, human: readonly boolean[], chosen: readonly (number | undefined)[]): number[] {
  const n = PERSONAS.length;
  const valid = (x: number | undefined): x is number => x !== undefined && Number.isInteger(x) && x >= 0 && x < n;
  const used = new Set<number>();
  const slots = human.map((_, i) => {
    const c = chosen[i];
    if (human[i] && valid(c) && !used.has(c)) {
      used.add(c);
      return c;
    }
    return -1;
  });
  const offset = seed % n;
  let k = 0;
  const next = () => {
    while (used.has((offset + k) % n) && k < 10 * n) k++;
    const s = (offset + k++) % n;
    used.add(s);
    return s;
  };
  // More players than civilizations: slots repeat (as personaFor always did).
  const take = () => (used.size >= n ? (offset + k++) % n : next());
  human.forEach((h, i) => { if (!h && slots[i] < 0) slots[i] = take(); });
  human.forEach((h, i) => { if (h && slots[i] < 0) slots[i] = take(); });
  return slots;
}

/** Slot (civilization) for a player index by seed, without repetition (AI-only games). */
export function slotFor(seed: number, index: number): number {
  return ((seed % PERSONAS.length) + index) % PERSONAS.length;
}

/** Personality for a player index (deterministic per seed, without repetition). */
export function personaFor(seed: number, index: number): Persona {
  const slot = slotFor(seed, index);
  return personaOf(slot, rulerFor(seed, slot));
}

/** AI behavior per difficulty (in addition to the yield factor AI_BONUS). */
export interface Tactics {
  /** Minimum win chance for an attack. */
  attackOdds: number;
  /** Minimum size of an attacking army (units). */
  armySize: number;
  /** Earliest turn for declarations of war. */
  warTurn: number;
  /** Army size relative to the number of cities. */
  armyFactor: number;
}

export const AI_TACTICS: Record<Difficulty, Tactics> = {
  easy: { attackOdds: 0.7, armySize: 6, warTurn: 80, armyFactor: 0.7 },
  normal: { attackOdds: 0.55, armySize: 4, warTurn: 35, armyFactor: 1 },
  hard: { attackOdds: 0.5, armySize: 4, warTurn: 30, armyFactor: 1.2 },
  expert: { attackOdds: 0.45, armySize: 5, warTurn: 25, armyFactor: 1.4 },
};
