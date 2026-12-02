import { type TraitFx, type TraitKey, traitFx } from './traits';
import { UNIT_TYPES, UnitTypeId } from './units';

/**
 * Historische Völker mit eigenen Eigenschaften, einer Spezialeinheit und Städtenamen.
 * Herrscher sind historische Personen (frei änderbar); Werte und Eigenschaften sind eigene Entwürfe.
 * Persönlichkeitswerte 0–1 steuern die KI. Reihenfolge = Platz (bestimmt auch die Grundfarbe) – nur hinten anhängen.
 */
export interface Persona {
  leader: string;
  people: string;
  /** Neigung zu Krieg und Militär. */
  aggression: number;
  /** Wunsch nach vielen Städten. */
  expansion: number;
  /** Gewicht auf Forschung und Bibliotheken. */
  science: number;
  /** Gewicht auf Wunder und Kultur. */
  builder: number;
}

export interface People extends Persona {
  traits: readonly TraitKey[];
  /** Spezialeinheit (UnitTypeId); sie ersetzt UNIT_TYPES[unique].replaces. */
  unique: number;
  /** Städtenamen in Gründungsreihenfolge (die erste ist die Hauptstadt). */
  cities: readonly string[];
}

const U = UnitTypeId;

export const PERSONAS: readonly People[] = [
  { people: 'Römer', leader: 'Augustus', aggression: 0.7, expansion: 0.8, science: 0.4, builder: 0.6,
    traits: ['martial', 'builder'], unique: U.Legionary,
    cities: ['Rom', 'Ostia', 'Capua', 'Ravenna', 'Mediolanum', 'Aquileia', 'Verona', 'Neapolis', 'Brundisium', 'Pompeji', 'Ariminum', 'Tarraco', 'Lugdunum', 'Londinium'] },
  { people: 'Griechen', leader: 'Perikles', aggression: 0.3, expansion: 0.75, science: 0.9, builder: 0.6,
    traits: ['scholarly', 'seafaring'], unique: U.Hoplite,
    cities: ['Athen', 'Sparta', 'Korinth', 'Theben', 'Argos', 'Delphi', 'Milet', 'Ephesos', 'Rhodos', 'Syrakus', 'Olympia', 'Megara', 'Massalia', 'Byzantion'] },
  { people: 'Ägypter', leader: 'Hatschepsut', aggression: 0.3, expansion: 0.5, science: 0.4, builder: 0.95,
    traits: ['builder', 'devout'], unique: U.Chariot,
    cities: ['Memphis', 'Waset', 'Alexandria', 'Gizeh', 'Abydos', 'Heliopolis', 'Assuan', 'Edfu', 'Sais', 'Tanis', 'Amarna', 'Bubastis', 'Elephantine', 'Hermopolis'] },
  { people: 'Perser', leader: 'Kyros II.', aggression: 0.5, expansion: 0.8, science: 0.5, builder: 0.5,
    traits: ['trader', 'expansive'], unique: U.Immortal,
    cities: ['Pasargadae', 'Persepolis', 'Susa', 'Ekbatana', 'Isfahan', 'Schiras', 'Tabriz', 'Rey', 'Hamadan', 'Kerman', 'Yazd', 'Merw', 'Baktra', 'Sardes'] },
  { people: 'Azteken', leader: 'Itzcóatl', aggression: 0.9, expansion: 0.6, science: 0.3, builder: 0.4,
    traits: ['martial', 'devout'], unique: U.JaguarWarrior,
    cities: ['Tenochtitlan', 'Texcoco', 'Tlacopan', 'Tlatelolco', 'Xochimilco', 'Cholula', 'Coyoacán', 'Chalco', 'Azcapotzalco', 'Tula', 'Culhuacán', 'Tepeyac', 'Iztapalapa', 'Malinalco'] },
  { people: 'Inder', leader: 'Chandragupta', aggression: 0.2, expansion: 0.6, science: 0.6, builder: 0.7,
    traits: ['devout', 'trader'], unique: U.WarElephant,
    cities: ['Pataliputra', 'Ujjain', 'Taxila', 'Varanasi', 'Mathura', 'Kannauj', 'Delhi', 'Agra', 'Madurai', 'Vijayanagara', 'Kanchipuram', 'Ayodhya', 'Nalanda', 'Pratishthana'] },
  { people: 'Osmanen', leader: 'Mehmed II.', aggression: 0.6, expansion: 0.6, science: 0.5, builder: 0.6,
    traits: ['trader', 'defensive'], unique: U.Janissary,
    cities: ['Istanbul', 'Bursa', 'Edirne', 'Konya', 'Izmir', 'Ankara', 'Trabzon', 'Sinop', 'Amasya', 'Kayseri', 'Selanik', 'Iznik', 'Sivas', 'Antalya'] },
  { people: 'Inka', leader: 'Túpac Yupanqui', aggression: 0.4, expansion: 0.7, science: 0.4, builder: 0.7,
    traits: ['agrarian', 'defensive'], unique: U.TerraceBuilder,
    cities: ['Cusco', 'Machu Picchu', 'Quito', 'Cajamarca', 'Vilcabamba', 'Ollantaytambo', 'Pisac', 'Huánuco', 'Tumbes', 'Chan Chan', 'Vilcashuamán', 'Tiwanaku', 'Jauja', 'Tomebamba'] },
  { people: 'Japaner', leader: 'Tokugawa Ieyasu', aggression: 0.8, expansion: 0.4, science: 0.4, builder: 0.4,
    traits: ['martial', 'defensive'], unique: U.Samurai,
    cities: ['Kyoto', 'Nara', 'Edo', 'Osaka', 'Kamakura', 'Nagasaki', 'Sendai', 'Kanazawa', 'Hiroshima', 'Nagoya', 'Sakai', 'Hakata', 'Himeji', 'Kagoshima'] },
  { people: 'Mongolen', leader: 'Kublai Khan', aggression: 0.95, expansion: 0.8, science: 0.2, builder: 0.1,
    traits: ['martial', 'expansive'], unique: U.HorseArcher,
    cities: ['Karakorum', 'Avarga', 'Shangdu', 'Khanbaliq', 'Sarai', 'Almalyk', 'Kara-Khoto', 'Khovd', 'Uliastai', 'Tsetserleg', 'Otrar', 'Kharkhorum'] },
  { people: 'Chinesen', leader: 'Kangxi', aggression: 0.3, expansion: 0.6, science: 0.8, builder: 0.6,
    traits: ['scholarly', 'agrarian'], unique: U.Crossbowman,
    cities: ['Changan', 'Luoyang', 'Peking', 'Nanjing', 'Kaifeng', 'Hangzhou', 'Chengdu', 'Xianyang', 'Guangzhou', 'Suzhou', 'Datong', 'Anyang', 'Yangzhou', 'Wuchang'] },
  { people: 'Nordmänner', leader: 'Harald Schönhaar', aggression: 0.8, expansion: 0.7, science: 0.3, builder: 0.2,
    traits: ['seafaring', 'expansive'], unique: U.Longship,
    cities: ['Trondheim', 'Bergen', 'Uppsala', 'Birka', 'Haithabu', 'Ribe', 'Roskilde', 'Kaupang', 'Sigtuna', 'Oslo', 'Jelling', 'Stavanger', 'Tønsberg', 'Lund'] },
  // [01.12.2026] Mittel- und westeuropäische Völker. Herrscher bewusst nicht die naheliegendsten aus bekannten
  // Genre-Titeln; Spezialeinheiten eigene Entwürfe (siehe docs/OFFENE-PUNKTE.md → Rechtliches).
  { people: 'Franzosen', leader: 'Heinrich IV.', aggression: 0.5, expansion: 0.6, science: 0.5, builder: 0.75,
    traits: ['builder', 'agrarian'], unique: U.Gendarme,
    cities: ['Paris', 'Orléans', 'Reims', 'Lyon', 'Bordeaux', 'Marseille', 'Rouen', 'Tours', 'Toulouse', 'Chartres', 'Amiens', 'Avignon', 'Nantes', 'Dijon'] },
  { people: 'Deutsche', leader: 'Otto I.', aggression: 0.5, expansion: 0.75, science: 0.8, builder: 0.6,
    traits: ['scholarly', 'defensive'], unique: U.Arquebusier,
    cities: ['Aachen', 'Magdeburg', 'Köln', 'Mainz', 'Regensburg', 'Nürnberg', 'Lübeck', 'Frankfurt', 'Augsburg', 'Hamburg', 'Worms', 'Quedlinburg', 'Erfurt', 'Bremen'] },
  { people: 'Engländer', leader: 'Alfred der Große', aggression: 0.5, expansion: 0.65, science: 0.45, builder: 0.5,
    traits: ['seafaring', 'trader'], unique: U.EastIndiaman,
    cities: ['Winchester', 'London', 'York', 'Canterbury', 'Bristol', 'Oxford', 'Norwich', 'Exeter', 'Lincoln', 'Chester', 'Plymouth', 'Southampton', 'Durham', 'Cambridge'] },
  { people: 'Spanier', leader: 'Karl V.', aggression: 0.7, expansion: 0.85, science: 0.4, builder: 0.6,
    traits: ['devout', 'expansive'], unique: U.Almogavar,
    cities: ['Toledo', 'Madrid', 'Sevilla', 'Granada', 'Córdoba', 'Valladolid', 'Burgos', 'Salamanca', 'Saragossa', 'Valencia', 'Barcelona', 'Cádiz', 'León', 'Santiago de Compostela'] },
  { people: 'Portugiesen', leader: 'Manuel I.', aggression: 0.4, expansion: 0.8, science: 0.55, builder: 0.55,
    traits: ['seafaring', 'devout'], unique: U.Bandeirante,
    cities: ['Lissabon', 'Porto', 'Coimbra', 'Braga', 'Évora', 'Guimarães', 'Sagres', 'Lagos', 'Faro', 'Setúbal', 'Tomar', 'Aveiro', 'Viseu', 'Funchal'] },
];

/** Volk eines Spielers (über seinen Platz), sonst undefined (Plünderer, sehr alte Spielstände). */
export function peopleOf(p: { slot?: number; barbarian?: boolean }): People | undefined {
  return p.barbarian || p.slot === undefined ? undefined : PERSONAS[p.slot];
}

/** Gebündelte Eigenschaften eines Spielers (keine für Plünderer). */
export function playerTraits(p: { slot?: number; barbarian?: boolean }): TraitFx {
  return traitFx(peopleOf(p)?.traits);
}

/** Einheit, die ein Volk statt `type` erhält (seine Spezialeinheit), sonst `type`. */
export function unitForPeople(people: People | undefined, type: number): number {
  return people !== undefined && UNIT_TYPES[people.unique].replaces === type ? people.unique : type;
}

/** Anzahl der Spielerfarben (Paletten in render/palette.ts haben genau so viele Einträge). */
export const PLAYER_COLOR_COUNT = 18;
/** Höchstlänge selbst gewählter Namen (Herrscher, Volk). */
export const MAX_NAME_LENGTH = 24;

/** Selbst gewählten Namen bereinigen: keine HTML-Sonderzeichen, Leerraum zusammengefasst, gekürzt; leer = undefined. */
/** Wahl eines menschlichen Sitzes im Online-Spiel (Volk, Farbe, Namen); fehlende Angaben werden nach Seed vergeben. */
export interface SeatChoice {
  /** Volk (Index in PERSONAS). */
  leader?: number;
  /** Farbe (Platz in der Spielerpalette). */
  color?: number;
  leaderName?: string;
  peopleName?: string;
  /** Name des Spielers in der Lobby. */
  user?: string;
}

export function cleanName(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
  return s || undefined;
}

/**
 * Farbe (Palettenplatz) je Spieler: Gewählte Farben der Menschen zuerst, alle anderen nehmen die Farbe ihres Volks
 * bzw. – falls schon vergeben – die nächste freie. So sehen keine zwei Völker gleich aus.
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
  easy: 'Leicht', normal: 'Normal', hard: 'Schwer', expert: 'Sehr schwer',
};

/** Ertragsfaktor der KI auf Produktion, Forschung und Wachstum. */
export const AI_BONUS: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.25, expert: 1.5 };

/**
 * Platz in PERSONAS (Herrscher, Volk, Farbe) je Spieler, deterministisch je Seed und ohne Wiederholung.
 * chosen[i] = vom Menschen gewählter Platz (oder undefined). Computerspieler bekommen der Reihe nach die Plätze
 * ab dem Seed-Versatz – wie personaFor, nur ohne die gewählten –, danach Menschen ohne Wahl die übrigen.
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
  // Mehr Spieler als Völker: dann wiederholen sich Plätze (wie bisher bei personaFor).
  const take = () => (used.size >= n ? (offset + k++) % n : next());
  human.forEach((h, i) => { if (!h && slots[i] < 0) slots[i] = take(); });
  human.forEach((h, i) => { if (h && slots[i] < 0) slots[i] = take(); });
  return slots;
}

/** Persönlichkeit für Spieler-Index (deterministisch je Seed, ohne Wiederholung). */
export function personaFor(seed: number, index: number): People {
  const offset = seed % PERSONAS.length;
  return PERSONAS[(offset + index) % PERSONAS.length];
}

/** Verhalten der KI je Schwierigkeitsgrad (zusätzlich zum Ertragsfaktor AI_BONUS). */
export interface Tactics {
  /** Mindest-Siegchance für einen Angriff. */
  attackOdds: number;
  /** Mindeststärke einer Angriffsarmee (Einheiten). */
  armySize: number;
  /** Frühester Zeitpunkt für Kriegserklärungen. */
  warTurn: number;
  /** Armeegröße im Verhältnis zur Städtezahl. */
  armyFactor: number;
}

export const AI_TACTICS: Record<Difficulty, Tactics> = {
  easy: { attackOdds: 0.7, armySize: 6, warTurn: 80, armyFactor: 0.7 },
  normal: { attackOdds: 0.55, armySize: 4, warTurn: 35, armyFactor: 1 },
  hard: { attackOdds: 0.5, armySize: 4, warTurn: 30, armyFactor: 1.2 },
  expert: { attackOdds: 0.45, armySize: 5, warTurn: 25, armyFactor: 1.4 },
};
