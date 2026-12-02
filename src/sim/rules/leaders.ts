import { type TraitFx, type TraitKey, traitFx } from './traits';
import { UNIT_TYPES, UnitTypeId } from './units';

/**
 * Historical civilizations with their own traits, a unique unit and city names.
 * Leaders are historical figures (freely changeable); values and traits are our own design.
 * Personality values 0–1 steer the AI. Order = slot (also determines the base color) – only append at the end.
 */
export interface Persona {
  leader: string;
  people: string;
  /** Inclination towards war and military. */
  aggression: number;
  /** Desire for many cities. */
  expansion: number;
  /** Weight on research and libraries. */
  science: number;
  /** Weight on wonders and culture. */
  builder: number;
}

export interface People extends Persona {
  traits: readonly TraitKey[];
  /** Unique unit (UnitTypeId); it replaces UNIT_TYPES[unique].replaces. */
  unique: number;
  /** City names in founding order (the first is the capital). */
  cities: readonly string[];
}

const U = UnitTypeId;

export const PERSONAS: readonly People[] = [
  { people: 'Romans', leader: 'Augustus', aggression: 0.7, expansion: 0.8, science: 0.4, builder: 0.6,
    traits: ['martial', 'builder'], unique: U.Legionary,
    cities: ['Rome', 'Ostia', 'Capua', 'Ravenna', 'Mediolanum', 'Aquileia', 'Verona', 'Neapolis', 'Brundisium', 'Pompeii', 'Ariminum', 'Tarraco', 'Lugdunum', 'Londinium'] },
  { people: 'Greeks', leader: 'Pericles', aggression: 0.3, expansion: 0.75, science: 0.9, builder: 0.6,
    traits: ['scholarly', 'seafaring'], unique: U.Hoplite,
    cities: ['Athens', 'Sparta', 'Corinth', 'Thebes', 'Argos', 'Delphi', 'Miletus', 'Ephesus', 'Rhodes', 'Syracuse', 'Olympia', 'Megara', 'Massalia', 'Byzantion'] },
  { people: 'Egyptians', leader: 'Hatshepsut', aggression: 0.3, expansion: 0.5, science: 0.4, builder: 0.95,
    traits: ['builder', 'devout'], unique: U.Chariot,
    cities: ['Memphis', 'Waset', 'Alexandria', 'Giza', 'Abydos', 'Heliopolis', 'Aswan', 'Edfu', 'Sais', 'Tanis', 'Amarna', 'Bubastis', 'Elephantine', 'Hermopolis'] },
  { people: 'Persians', leader: 'Cyrus II', aggression: 0.5, expansion: 0.8, science: 0.5, builder: 0.5,
    traits: ['trader', 'expansive'], unique: U.Immortal,
    cities: ['Pasargadae', 'Persepolis', 'Susa', 'Ekbatana', 'Isfahan', 'Shiraz', 'Tabriz', 'Rey', 'Hamadan', 'Kerman', 'Yazd', 'Merv', 'Bactra', 'Sardis'] },
  { people: 'Aztecs', leader: 'Itzcóatl', aggression: 0.9, expansion: 0.6, science: 0.3, builder: 0.4,
    traits: ['martial', 'devout'], unique: U.JaguarWarrior,
    cities: ['Tenochtitlan', 'Texcoco', 'Tlacopan', 'Tlatelolco', 'Xochimilco', 'Cholula', 'Coyoacán', 'Chalco', 'Azcapotzalco', 'Tula', 'Culhuacán', 'Tepeyac', 'Iztapalapa', 'Malinalco'] },
  { people: 'Indians', leader: 'Chandragupta', aggression: 0.2, expansion: 0.6, science: 0.6, builder: 0.7,
    traits: ['devout', 'trader'], unique: U.WarElephant,
    cities: ['Pataliputra', 'Ujjain', 'Taxila', 'Varanasi', 'Mathura', 'Kannauj', 'Delhi', 'Agra', 'Madurai', 'Vijayanagara', 'Kanchipuram', 'Ayodhya', 'Nalanda', 'Pratishthana'] },
  { people: 'Ottomans', leader: 'Mehmed II', aggression: 0.6, expansion: 0.6, science: 0.5, builder: 0.6,
    traits: ['trader', 'defensive'], unique: U.Janissary,
    cities: ['Istanbul', 'Bursa', 'Edirne', 'Konya', 'Izmir', 'Ankara', 'Trabzon', 'Sinop', 'Amasya', 'Kayseri', 'Selanik', 'Iznik', 'Sivas', 'Antalya'] },
  { people: 'Inca', leader: 'Túpac Yupanqui', aggression: 0.4, expansion: 0.7, science: 0.4, builder: 0.7,
    traits: ['agrarian', 'defensive'], unique: U.TerraceBuilder,
    cities: ['Cusco', 'Machu Picchu', 'Quito', 'Cajamarca', 'Vilcabamba', 'Ollantaytambo', 'Pisac', 'Huánuco', 'Tumbes', 'Chan Chan', 'Vilcashuamán', 'Tiwanaku', 'Jauja', 'Tomebamba'] },
  { people: 'Japanese', leader: 'Tokugawa Ieyasu', aggression: 0.8, expansion: 0.4, science: 0.4, builder: 0.4,
    traits: ['martial', 'defensive'], unique: U.Samurai,
    cities: ['Kyoto', 'Nara', 'Edo', 'Osaka', 'Kamakura', 'Nagasaki', 'Sendai', 'Kanazawa', 'Hiroshima', 'Nagoya', 'Sakai', 'Hakata', 'Himeji', 'Kagoshima'] },
  { people: 'Mongols', leader: 'Kublai Khan', aggression: 0.95, expansion: 0.8, science: 0.2, builder: 0.1,
    traits: ['martial', 'expansive'], unique: U.HorseArcher,
    cities: ['Karakorum', 'Avarga', 'Shangdu', 'Khanbaliq', 'Sarai', 'Almalyk', 'Kara-Khoto', 'Khovd', 'Uliastai', 'Tsetserleg', 'Otrar', 'Kharkhorum'] },
  { people: 'Chinese', leader: 'Kangxi', aggression: 0.3, expansion: 0.6, science: 0.8, builder: 0.6,
    traits: ['scholarly', 'agrarian'], unique: U.Crossbowman,
    cities: ['Changan', 'Luoyang', 'Beijing', 'Nanjing', 'Kaifeng', 'Hangzhou', 'Chengdu', 'Xianyang', 'Guangzhou', 'Suzhou', 'Datong', 'Anyang', 'Yangzhou', 'Wuchang'] },
  { people: 'Norsemen', leader: 'Harald Fairhair', aggression: 0.8, expansion: 0.7, science: 0.3, builder: 0.2,
    traits: ['seafaring', 'expansive'], unique: U.Longship,
    cities: ['Trondheim', 'Bergen', 'Uppsala', 'Birka', 'Hedeby', 'Ribe', 'Roskilde', 'Kaupang', 'Sigtuna', 'Oslo', 'Jelling', 'Stavanger', 'Tønsberg', 'Lund'] },
  // [2026-12-01] Central and Western European civilizations. Leaders deliberately not the most obvious ones from
  // well-known genre titles; unique units are our own design (see docs/OPEN-ISSUES.md → Legal).
  { people: 'French', leader: 'Henry IV', aggression: 0.5, expansion: 0.6, science: 0.5, builder: 0.75,
    traits: ['builder', 'agrarian'], unique: U.Gendarme,
    cities: ['Paris', 'Orléans', 'Reims', 'Lyon', 'Bordeaux', 'Marseille', 'Rouen', 'Tours', 'Toulouse', 'Chartres', 'Amiens', 'Avignon', 'Nantes', 'Dijon'] },
  { people: 'Germans', leader: 'Otto I', aggression: 0.5, expansion: 0.75, science: 0.8, builder: 0.6,
    traits: ['scholarly', 'defensive'], unique: U.Arquebusier,
    cities: ['Aachen', 'Magdeburg', 'Cologne', 'Mainz', 'Regensburg', 'Nuremberg', 'Lübeck', 'Frankfurt', 'Augsburg', 'Hamburg', 'Worms', 'Quedlinburg', 'Erfurt', 'Bremen'] },
  { people: 'English', leader: 'Alfred the Great', aggression: 0.5, expansion: 0.65, science: 0.45, builder: 0.5,
    traits: ['seafaring', 'trader'], unique: U.EastIndiaman,
    cities: ['Winchester', 'London', 'York', 'Canterbury', 'Bristol', 'Oxford', 'Norwich', 'Exeter', 'Lincoln', 'Chester', 'Plymouth', 'Southampton', 'Durham', 'Cambridge'] },
  { people: 'Spanish', leader: 'Charles V', aggression: 0.7, expansion: 0.85, science: 0.4, builder: 0.6,
    traits: ['devout', 'expansive'], unique: U.Almogavar,
    cities: ['Toledo', 'Madrid', 'Seville', 'Granada', 'Córdoba', 'Valladolid', 'Burgos', 'Salamanca', 'Zaragoza', 'Valencia', 'Barcelona', 'Cádiz', 'León', 'Santiago de Compostela'] },
  { people: 'Portuguese', leader: 'Manuel I', aggression: 0.4, expansion: 0.8, science: 0.55, builder: 0.55,
    traits: ['seafaring', 'devout'], unique: U.Bandeirante,
    cities: ['Lisbon', 'Porto', 'Coimbra', 'Braga', 'Évora', 'Guimarães', 'Sagres', 'Lagos', 'Faro', 'Setúbal', 'Tomar', 'Aveiro', 'Viseu', 'Funchal'] },
];

/** A player's civilization (via their slot), otherwise undefined (raiders, very old save games). */
export function peopleOf(p: { slot?: number; barbarian?: boolean }): People | undefined {
  return p.barbarian || p.slot === undefined ? undefined : PERSONAS[p.slot];
}

/** A player's bundled traits (none for raiders). */
export function playerTraits(p: { slot?: number; barbarian?: boolean }): TraitFx {
  return traitFx(peopleOf(p)?.traits);
}

/** Unit a civilization gets instead of `type` (its unique unit), otherwise `type`. */
export function unitForPeople(people: People | undefined, type: number): number {
  return people !== undefined && UNIT_TYPES[people.unique].replaces === type ? people.unique : type;
}

/** Number of player colors (palettes in render/palette.ts have exactly this many entries). */
export const PLAYER_COLOR_COUNT = 18;
/** Maximum length of custom names (leader, civilization). */
export const MAX_NAME_LENGTH = 24;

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
 * Slot in PERSONAS (leader, civilization, color) per player, deterministic per seed and without repetition.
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

/** Personality for a player index (deterministic per seed, without repetition). */
export function personaFor(seed: number, index: number): People {
  const offset = seed % PERSONAS.length;
  return PERSONAS[(offset + index) % PERSONAS.length];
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
