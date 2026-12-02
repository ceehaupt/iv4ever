import { type TraitFx, type TraitKey, traitFx } from './traits';
import { UNIT_TYPES, UnitTypeId } from './units';

/**
 * Historische Völker mit Spezialeinheit, Städtenamen und mehreren Herrschern. Jeder Herrscher bringt eigene
 * Eigenschaften und eine eigene KI-Persönlichkeit mit; die Spezialeinheit gehört dem Volk.
 * Herrscher sind historische Personen (frei änderbar); Werte und Eigenschaften sind eigene Entwürfe.
 * Reihenfolge der Völker = Platz (bestimmt auch die Grundfarbe), Reihenfolge der Herrscher = Index im Spielstand –
 * jeweils nur hinten anhängen. Der erste Herrscher ist der aus Spielständen vor der Herrscherwahl.
 */

/** Persönlichkeitswerte 0–1, sie steuern die KI. */
export interface Personality {
  /** Neigung zu Krieg und Militär. */
  aggression: number;
  /** Wunsch nach vielen Städten. */
  expansion: number;
  /** Gewicht auf Forschung und Bibliotheken. */
  science: number;
  /** Gewicht auf Wunder und Kultur. */
  builder: number;
}

export interface Leader extends Personality {
  name: string;
  traits: readonly TraitKey[];
}

/** KI-Persönlichkeit eines Spielers (steht so im Spielstand): Herrscher, Volk und Persönlichkeitswerte. */
export interface Persona extends Personality {
  leader: string;
  people: string;
}

export interface People {
  people: string;
  /** Spezialeinheit (UnitTypeId); sie ersetzt UNIT_TYPES[unique].replaces. */
  unique: number;
  /** Herrscher zur Wahl (mindestens einer). */
  leaders: readonly Leader[];
  /** Städtenamen in Gründungsreihenfolge (die erste ist die Hauptstadt). */
  cities: readonly string[];
}

const U = UnitTypeId;
const L = (name: string, traits: TraitKey[], aggression: number, expansion: number, science: number, builder: number): Leader =>
  ({ name, traits, aggression, expansion, science, builder });

export const PERSONAS: readonly People[] = [
  { people: 'Römer', unique: U.Legionary,
    leaders: [L('Augustus', ['martial', 'builder'], 0.7, 0.8, 0.4, 0.6), L('Hadrian', ['defensive', 'trader'], 0.4, 0.5, 0.5, 0.8)],
    cities: ['Rom', 'Ostia', 'Capua', 'Ravenna', 'Mediolanum', 'Aquileia', 'Verona', 'Neapolis', 'Brundisium', 'Pompeji', 'Ariminum', 'Tarraco', 'Lugdunum', 'Londinium'] },
  { people: 'Griechen', unique: U.Hoplite,
    leaders: [L('Perikles', ['scholarly', 'seafaring'], 0.3, 0.75, 0.9, 0.6), L('Themistokles', ['seafaring', 'martial'], 0.6, 0.7, 0.5, 0.4)],
    cities: ['Athen', 'Sparta', 'Korinth', 'Theben', 'Argos', 'Delphi', 'Milet', 'Ephesos', 'Rhodos', 'Syrakus', 'Olympia', 'Megara', 'Massalia', 'Byzantion'] },
  { people: 'Ägypter', unique: U.Chariot,
    leaders: [L('Hatschepsut', ['builder', 'devout'], 0.3, 0.5, 0.4, 0.95), L('Thutmosis III.', ['martial', 'expansive'], 0.7, 0.7, 0.3, 0.5)],
    cities: ['Memphis', 'Waset', 'Alexandria', 'Gizeh', 'Abydos', 'Heliopolis', 'Assuan', 'Edfu', 'Sais', 'Tanis', 'Amarna', 'Bubastis', 'Elephantine', 'Hermopolis'] },
  { people: 'Perser', unique: U.Immortal,
    leaders: [L('Kyros II.', ['trader', 'expansive'], 0.5, 0.8, 0.5, 0.5), L('Schapur I.', ['martial', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Pasargadae', 'Persepolis', 'Susa', 'Ekbatana', 'Isfahan', 'Schiras', 'Tabriz', 'Rey', 'Hamadan', 'Kerman', 'Yazd', 'Merw', 'Baktra', 'Sardes'] },
  { people: 'Azteken', unique: U.JaguarWarrior,
    leaders: [L('Itzcóatl', ['martial', 'devout'], 0.9, 0.6, 0.3, 0.4), L('Ahuitzotl', ['expansive', 'builder'], 0.7, 0.8, 0.3, 0.6)],
    cities: ['Tenochtitlan', 'Texcoco', 'Tlacopan', 'Tlatelolco', 'Xochimilco', 'Cholula', 'Coyoacán', 'Chalco', 'Azcapotzalco', 'Tula', 'Culhuacán', 'Tepeyac', 'Iztapalapa', 'Malinalco'] },
  { people: 'Inder', unique: U.WarElephant,
    leaders: [L('Chandragupta', ['devout', 'trader'], 0.2, 0.6, 0.6, 0.7), L('Harsha', ['scholarly', 'devout'], 0.2, 0.5, 0.8, 0.6)],
    cities: ['Pataliputra', 'Ujjain', 'Taxila', 'Varanasi', 'Mathura', 'Kannauj', 'Delhi', 'Agra', 'Madurai', 'Vijayanagara', 'Kanchipuram', 'Ayodhya', 'Nalanda', 'Pratishthana'] },
  { people: 'Osmanen', unique: U.Janissary,
    leaders: [L('Mehmed II.', ['trader', 'defensive'], 0.6, 0.6, 0.5, 0.6), L('Murad II.', ['martial', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Istanbul', 'Bursa', 'Edirne', 'Konya', 'Izmir', 'Ankara', 'Trabzon', 'Sinop', 'Amasya', 'Kayseri', 'Selanik', 'Iznik', 'Sivas', 'Antalya'] },
  { people: 'Inka', unique: U.TerraceBuilder,
    leaders: [L('Túpac Yupanqui', ['agrarian', 'defensive'], 0.4, 0.7, 0.4, 0.7), L('Viracocha Inca', ['expansive', 'builder'], 0.5, 0.8, 0.3, 0.7)],
    cities: ['Cusco', 'Machu Picchu', 'Quito', 'Cajamarca', 'Vilcabamba', 'Ollantaytambo', 'Pisac', 'Huánuco', 'Tumbes', 'Chan Chan', 'Vilcashuamán', 'Tiwanaku', 'Jauja', 'Tomebamba'] },
  { people: 'Japaner', unique: U.Samurai,
    leaders: [L('Tokugawa Ieyasu', ['martial', 'defensive'], 0.8, 0.4, 0.4, 0.4), L('Toyotomi Hideyoshi', ['trader', 'builder'], 0.7, 0.6, 0.4, 0.6)],
    cities: ['Kyoto', 'Nara', 'Edo', 'Osaka', 'Kamakura', 'Nagasaki', 'Sendai', 'Kanazawa', 'Hiroshima', 'Nagoya', 'Sakai', 'Hakata', 'Himeji', 'Kagoshima'] },
  { people: 'Mongolen', unique: U.HorseArcher,
    leaders: [L('Kublai Khan', ['martial', 'expansive'], 0.95, 0.8, 0.2, 0.1), L('Möngke Khan', ['trader', 'martial'], 0.8, 0.7, 0.3, 0.2)],
    cities: ['Karakorum', 'Avarga', 'Shangdu', 'Khanbaliq', 'Sarai', 'Almalyk', 'Kara-Khoto', 'Khovd', 'Uliastai', 'Tsetserleg', 'Otrar', 'Kharkhorum'] },
  { people: 'Chinesen', unique: U.Crossbowman,
    leaders: [L('Kangxi', ['scholarly', 'agrarian'], 0.3, 0.6, 0.8, 0.6), L('Tang Taizong', ['expansive', 'trader'], 0.5, 0.8, 0.6, 0.5)],
    cities: ['Changan', 'Luoyang', 'Peking', 'Nanjing', 'Kaifeng', 'Hangzhou', 'Chengdu', 'Xianyang', 'Guangzhou', 'Suzhou', 'Datong', 'Anyang', 'Yangzhou', 'Wuchang'] },
  { people: 'Nordmänner', unique: U.Longship,
    leaders: [L('Harald Schönhaar', ['seafaring', 'expansive'], 0.8, 0.7, 0.3, 0.2), L('Knut der Große', ['trader', 'martial'], 0.6, 0.6, 0.4, 0.3)],
    cities: ['Trondheim', 'Bergen', 'Uppsala', 'Birka', 'Haithabu', 'Ribe', 'Roskilde', 'Kaupang', 'Sigtuna', 'Oslo', 'Jelling', 'Stavanger', 'Tønsberg', 'Lund'] },
  // [01.12.2026] Mittel- und westeuropäische Völker. Herrscher bewusst nicht die naheliegendsten aus bekannten
  // Genre-Titeln; Spezialeinheiten eigene Entwürfe (siehe docs/OFFENE-PUNKTE.md → Rechtliches).
  { people: 'Franzosen', unique: U.Gendarme,
    leaders: [L('Heinrich IV.', ['builder', 'agrarian'], 0.5, 0.6, 0.5, 0.75), L('Ludwig IX.', ['devout', 'defensive'], 0.4, 0.5, 0.5, 0.7)],
    cities: ['Paris', 'Orléans', 'Reims', 'Lyon', 'Bordeaux', 'Marseille', 'Rouen', 'Tours', 'Toulouse', 'Chartres', 'Amiens', 'Avignon', 'Nantes', 'Dijon'] },
  { people: 'Deutsche', unique: U.Arquebusier,
    leaders: [L('Otto I.', ['scholarly', 'defensive'], 0.5, 0.75, 0.8, 0.6), L('Karl IV.', ['builder', 'trader'], 0.3, 0.6, 0.7, 0.7)],
    cities: ['Aachen', 'Magdeburg', 'Köln', 'Mainz', 'Regensburg', 'Nürnberg', 'Lübeck', 'Frankfurt', 'Augsburg', 'Hamburg', 'Worms', 'Quedlinburg', 'Erfurt', 'Bremen'] },
  { people: 'Engländer', unique: U.EastIndiaman,
    leaders: [L('Alfred der Große', ['seafaring', 'trader'], 0.5, 0.65, 0.45, 0.5), L('Heinrich II.', ['agrarian', 'defensive'], 0.6, 0.7, 0.4, 0.5)],
    cities: ['Winchester', 'London', 'York', 'Canterbury', 'Bristol', 'Oxford', 'Norwich', 'Exeter', 'Lincoln', 'Chester', 'Plymouth', 'Southampton', 'Durham', 'Cambridge'] },
  { people: 'Spanier', unique: U.Almogavar,
    leaders: [L('Karl V.', ['devout', 'expansive'], 0.7, 0.85, 0.4, 0.6), L('Ferdinand III.', ['martial', 'devout'], 0.8, 0.8, 0.3, 0.5)],
    cities: ['Toledo', 'Madrid', 'Sevilla', 'Granada', 'Córdoba', 'Valladolid', 'Burgos', 'Salamanca', 'Saragossa', 'Valencia', 'Barcelona', 'Cádiz', 'León', 'Santiago de Compostela'] },
  { people: 'Portugiesen', unique: U.Bandeirante,
    leaders: [L('Manuel I.', ['seafaring', 'devout'], 0.4, 0.8, 0.55, 0.55), L('Johann II.', ['seafaring', 'scholarly'], 0.4, 0.75, 0.7, 0.5)],
    cities: ['Lissabon', 'Porto', 'Coimbra', 'Braga', 'Évora', 'Guimarães', 'Sagres', 'Lagos', 'Faro', 'Setúbal', 'Tomar', 'Aveiro', 'Viseu', 'Funchal'] },
];

/** Volk eines Spielers (über seinen Platz), sonst undefined (Plünderer, sehr alte Spielstände). */
export function peopleOf(p: { slot?: number; barbarian?: boolean }): People | undefined {
  return p.barbarian || p.slot === undefined ? undefined : PERSONAS[p.slot];
}

/** Herrscher eines Spielers (Index `ruler` im Volk; fehlt in älteren Spielständen → erster Herrscher). */
export function leaderOf(p: { slot?: number; ruler?: number; barbarian?: boolean }): Leader | undefined {
  const people = peopleOf(p);
  return people ? (people.leaders[p.ruler ?? 0] ?? people.leaders[0]) : undefined;
}

/** Gebündelte Eigenschaften eines Spielers – sie gehören zum Herrscher (keine für Plünderer). */
export function playerTraits(p: { slot?: number; ruler?: number; barbarian?: boolean }): TraitFx {
  return traitFx(leaderOf(p)?.traits);
}

const personaCache = new Map<string, Persona>();

/** KI-Persönlichkeit aus Volk und Herrscher (gleiche Eingabe → dasselbe Objekt). */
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

/** Herrscher für einen Platz, wenn niemand wählt (Computerspieler, Zufall): deterministisch je Seed. */
export function rulerFor(seed: number, slot: number): number {
  const n = PERSONAS[slot]?.leaders.length ?? 1;
  return (Math.floor(seed / PERSONAS.length) + slot) % n;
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
 * Platz in PERSONAS (Volk, Farbe) je Spieler, deterministisch je Seed und ohne Wiederholung.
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

/** Platz (Volk) für Spieler-Index nach Seed, ohne Wiederholung (reine KI-Partien). */
export function slotFor(seed: number, index: number): number {
  return ((seed % PERSONAS.length) + index) % PERSONAS.length;
}

/** Persönlichkeit für Spieler-Index (deterministisch je Seed, ohne Wiederholung). */
export function personaFor(seed: number, index: number): Persona {
  const slot = slotFor(seed, index);
  return personaOf(slot, rulerFor(seed, slot));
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
