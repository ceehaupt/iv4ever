import type { BuildItem, CityReport, TurnEvent } from './sim/city';
import type { Command, Economy, MoveEvent } from './sim/game';
import type { GameMap, MAP_FIELDS } from './sim/map';
import type { Climate, Elimination, MapScript, SeaLevel } from './sim/mapgen';
import type { JobKind } from './sim/rules/improvements';
import type { Difficulty, SeatChoice } from './sim/rules/leaders';

export type { SeatChoice };
import type { CombatEvent } from './sim/war';
import type { Progress, Victory } from './sim/victory';
import type { SaveMeta } from './sim/save';

export interface NewGameOptions {
  width: number;
  height: number;
  seed: number;
  players: number;
  script: MapScript;
  seaLevel: SeaLevel;
  climate: Climate;
  difficulty: Difficulty;
  /** Wann ein Volk ausscheidet (fehlt in älteren Spielständen = 'cities'). */
  elimination?: Elimination;
  /** Gewähltes Volk des ersten Menschen (Index in PERSONAS), fehlt = nach Seed. */
  leader?: number;
  /** Selbst gewählter Herrscher- und Volksname des ersten Menschen. */
  leaderName?: string;
  peopleName?: string;
  /** Gewählte Farbe des ersten Menschen (Platz in der Spielerpalette). */
  color?: number;
  /** Spielmodus; Hotseat/Online mit mehreren Menschen. */
  mode?: GameMode;
  /** Anzahl menschlicher Spieler (Sitze 0 … humans−1). */
  humans?: number;
  /** Online (Server): Wahl je menschlichem Sitz. */
  seats?: SeatChoice[];
}

export type GameMode = 'single' | 'hotseat' | 'online';

/** Wofür ein Spielstand als Text gebraucht wird. */
export type SnapshotPurpose = 'export';

/** Einheit, wie der menschliche Spieler sie sieht. */
export interface UnitView {
  id: number;
  type: number;
  owner: number;
  tile: number;
  moves: number;
  maxMoves: number;
  orders: number;
  /** Restweg bei Marschbefehl (nur eigene Einheiten). */
  path: number[] | null;
  /** Arbeiterauftrag mit Fortschritt (nur eigene Einheiten). */
  job: { kind: JobKind; progress: number; turns: number } | null;
  hp: number;
  xp: number;
  /** Rang 0–3 (Rekrut … Legende, rules/veterancy.ts). */
  rank: number;
  awards: number[];
  /** Erfahrung für die nächste Stufe. */
  xpNext: number;
  /** Wählbare Auszeichnungen (leer = derzeit keine; nur eigene Einheiten). */
  awardChoices: number[];
  /** Offene Wahl, für die noch keine Auszeichnung verdient ist (nur eigene Einheiten). */
  picks: number;
  /** Fortschritt zu weiteren Auszeichnungen (nur eigene Einheiten). */
  progress: { award: number; have: number; need: number }[];
  /** An Bord dieses Schiffes. */
  carriedBy: number | null;
  /** Arbeiter im Automatikmodus (nur eigene Einheiten). */
  auto: boolean;
}

export interface ResearchView {
  known: number[];
  goal: number;
  current: number;
  progress: number;
  /** Forschung pro Runde (nach Unterhalt nicht bereinigt). */
  perTurn: number;
}

/** Veränderliche Kartenebenen (Verbesserungen, Straßen, Bewuchs), nur für erkundete Felder aktuell. */
export interface ReligionView {
  faith: number;
  faithPerTurn: number;
  /** null = Gründen möglich, sonst Grund. */
  foundBlocker: string | null;
  /** Staatsreligion (Name) oder null. */
  state: string | null;
  religions: { id: number; name: string; founder: string; tenet: string; cities: number; own: boolean }[];
}

/**
 * Alle Kartenfelder (wie GameMap), aber nur erkundete mit echtem Stand – unbekannte sind 0. Neu erkundete Felder
 * kommen so mit jeder Sicht an; Gelände kann sich auch später ändern (Klimawandel, Rodung, Straßen).
 */
export type MapLayers = Record<(typeof MAP_FIELDS)[number], Uint8Array>;

export interface PlayerView {
  id: number;
  name: string;
  human: boolean;
  barbarian: boolean;
  alive: boolean;
  /** Herrscher (Computerspieler; Menschen nur mit selbst gewähltem Namen). */
  leader?: string;
  /** Platz des Volks; fehlt in älteren Spielständen. */
  slot?: number;
  /** Farbe (Platz in der Spielerpalette); fehlt in älteren Spielständen → Platz des Volks. */
  color?: number;
}

/** Stadt aus Sicht des Menschen; Details nur für eigene Städte. */
export interface CityView {
  id: number;
  owner: number;
  name: string;
  tile: number;
  size: number;
  capital: boolean;
  /** Verteidigungsbonus der Stadt in % (Gebäude, Wunder) – für die Kampfvorhersage. */
  defense: number;
  /** Religion, der die Stadt folgt (Name), sonst null. */
  religion: string | null;
  holy: boolean;
  /** Zeitalter des Besitzers (rules/eras.ts) – bestimmt das Aussehen der Stadt in der Detailansicht. */
  era: number;
  own?: {
    foodStored: number;
      /** Verschmutzung je Runde (Chance je Punkt 4 %, dass ein Feld verschmutzt). */
      pollution: number;
    prodStored: number;
    culture: number;
    cultureToNext: number | null;
    queue: BuildItem[];
    buildings: number[];
    worked: number[];
    locked: number[];
    workable: number[];
    available: BuildItem[];
    /** Einheiten mit bekannter Technologie, aber fehlender Ressource (ausgegraut, mit Hinweis). */
    lockedUnits: { id: number; reason: string }[];
    report: CityReport;
    /** Runden bis zum Wachstum (null = wächst nicht). */
    turnsToGrow: number | null;
    /** Runden bis zur Fertigstellung des aktuellen Auftrags (null = kein Auftrag / keine Produktion). */
    turnsToBuild: number | null;
    /** Aktueller Auftrag (Name mit Spezialeinheit des Volks, Kosten mit dessen Eigenschaften), null = keiner. */
    producing: { name: string; cost: number } | null;
    /** Handelsrouten dieser Stadt (Beschreibung). */
    routes: string[];
  };
}

export interface EconomyView extends Economy {
  gold: number;
  researchTotal: number;
  rate: number;
}

/** Alles, was der Hauptthread vom Spielzustand sehen darf (Nebel des Krieges!). */
export interface GameView {
  turn: number;
  /** Spieler, dessen Sicht das ist. */
  human: number;
  mode: GameMode;
  humans: number[];
  /** Online: Menschen, die die Runde noch nicht beendet haben. */
  waitingFor: number[];
  /** Je Feld: 0 unbekannt, 1 erkundet (Nebel), 2 sichtbar. */
  fog: Uint8Array;
  units: UnitView[];
  players: PlayerView[];
  cities: CityView[];
  /** Feldbesitzer (nur auf erkundeten Feldern, sonst -1). */
  tileOwner: Int16Array;
  economy: EconomyView;
  research: ResearchView;
  layers: MapLayers;
  /** Bekannte Plündererlager (Felder). */
  camps: number[];
  barbarian: number;
  diplomacy: DiplomacyView;
  victory: VictoryView;
  doctrines: { active: number[]; upheaval: number };
  religion: ReligionView;
}

export interface CivRelationView {
  id: number;
  name: string;
  leader: string;
  war: boolean;
  openBorders: boolean;
  alliance: boolean;
  attitude: number;
  attitudeLabel: string;
  /** Militärische Stärke im Verhältnis zur eigenen (1 = gleich). */
  powerRatio: number;
  gold: number;
  /** Technologien, die man von ihnen bekommen bzw. ihnen geben könnte. */
  techsToGet: number[];
  techsToGive: number[];
}

export interface DiplomacyView {
  civs: CivRelationView[];
  /** Offene Angebote an den Betrachter, mit lesbarem Inhalt. */
  pending: { id: number; from: number; kind: string; text: string }[];
}

export interface VictoryView {
  progress: Progress;
  winner: Victory | null;
  humanAlive: boolean;
  ranking: { id: number; name: string; score: number }[];
  turnLimit: number;
}

/** Anlass einer Sicht; 'update' = ein anderer Spieler hat gehandelt (online, nur auffrischen). */
export type ViewReason = 'new' | 'load' | 'command' | 'turn' | 'handoff' | 'waiting' | 'update';

/** Nachrichten Hauptthread → Simulations-Worker. */
export type ToWorker =
  | { type: 'newGame'; options: NewGameOptions }
  /** Neues Spiel auf einer Szenario-Karte (Datei aus dem Karteneditor). */
  | { type: 'newScenario'; data: string; options: NewGameOptions }
  | { type: 'command'; command: Command }
  | { type: 'endTurn' }
  | { type: 'save'; slot: string; label: string }
  | { type: 'load'; slot: string }
  | { type: 'listSaves' }
  /** Spielstand aus Text laden (Datei-Import). */
  | { type: 'loadData'; data: string }
  /** Spielstand als Text anfordern – aktueller Stand oder ein gespeicherter Platz (`slot`). */
  | { type: 'snapshot'; purpose: SnapshotPurpose; slot?: string }
  /** Nur Entwicklung: Plünderer neben ein Feld setzen. */
  | { type: 'debugRaider'; tile: number }
  /** Nur Entwicklung: Kartenebenen ohne Nebel schicken (Taste X). */
  | { type: 'debugReveal'; on: boolean }
  // Absturzprotokoll (src/diag): Spur des Hauptthreads und sein Lebenszeichen für den Wachhund im Worker
  | { type: 'diagCrumb'; crumb: Crumb }
  | { type: 'diagBeat'; at: number; info: DiagInfo }
  | { type: 'diagReport'; kind: string; title: string; details: string };

/** Ein Schritt der Spur (src/diag/trail.ts): begin/end umklammern eine Arbeit, note ist ein Einzelereignis. */
export interface Crumb {
  at: number;
  name: string;
  phase: 'begin' | 'end' | 'note';
  ms?: number;
}

/** Zustand des Hauptthreads, den der Wachhund in einen Bericht schreibt. */
export interface DiagInfo {
  graphics: string;
  zoom: number;
  memoryMb: number | null;
  openPanels: string;
  selectedUnit: number;
  /** Tab im Hintergrund: Der Browser drosselt dann die Zeitgeber (Lebenszeichen nur noch etwa minütlich). */
  hidden: boolean;
  /** Gezeichnete Bilder in der letzten Sekunde. */
  fps: number;
  /** Grafikkarte, Zeichenfläche, Pixeldichte. */
  gpu: string;
}

/** Nachrichten Simulations-Worker (bzw. Spielserver über src/net/backend.ts) → Hauptthread. */
export type FromWorker =
  | { type: 'mapReady'; map: GameMap; options: NewGameOptions; genMs: number }
  | {
      type: 'view';
      view: GameView;
      moves: MoveEvent[];
      events: TurnEvent[];
      combats: CombatEvent[];
      reason: ViewReason;
      foundedCity?: number;
    }
  | { type: 'saves'; saves: SaveMeta[] }
  | { type: 'snapshot'; purpose: SnapshotPurpose; data: string; turn: number }
  | { type: 'notice'; text: string; level: 'info' | 'error' }
  /** Nur vom Spielserver: Sitze, Zugzeit, wer noch zieht. */
  | { type: 'session'; info: SessionInfo }
  // Spur des Workers für Berichte, die der Hauptthread schreibt (z. B. wenn der Worker nicht mehr antwortet)
  | { type: 'diagCrumb'; crumb: Crumb };

// --- Server-Spiel (server/, src/net/backend.ts) ------------------------------------------------------------------

/** Version des Server-Protokolls; Server und Browser müssen übereinstimmen (sonst Seite neu laden). */
export const PROTOCOL_VERSION = 1;

/** Wählbare Zugzeiten (Sekunden, 0 = ohne): kurze für Partien am Stück, lange für Spiele über Tage. */
export const TURN_TIMES: readonly (readonly [number, string])[] = [
  [0, 'ohne Zeitlimit'], [60, '1 Minute'], [120, '2 Minuten'], [300, '5 Minuten'], [600, '10 Minuten'],
  [3600, '1 Stunde'], [12 * 3600, '12 Stunden'], [24 * 3600, '24 Stunden'], [72 * 3600, '3 Tage'],
];

/** Spielaktion eines Menschen – gleich für den lokalen Worker und den Server. */
export type GameAction =
  | { type: 'command'; command: Command }
  | { type: 'endTurn' }
  /** „Runde beenden“ zurücknehmen, solange andere noch ziehen (nur online). */
  | { type: 'unendTurn' };

/** Sitz in der Lobby bzw. im laufenden Spiel. */
export interface SeatInfo {
  seat: number;
  name: string;
  connected: boolean;
  choice: SeatChoice;
  /** Runde beendet (nur laufendes Spiel). */
  ended?: boolean;
  /** Die KI spielt diesen Platz (aufgegeben oder vom Ersteller übergeben). */
  ai?: boolean;
}

/** Lobby vor dem Start, wie sie ein Sitz sieht. */
export interface LobbyView {
  gameId: string;
  /** Eigener Sitz. */
  seat: number;
  /** Ersteller (Sitz 0) darf Einstellungen ändern und starten. */
  creator: boolean;
  options: NewGameOptions;
  turnSeconds: number;
  seats: SeatInfo[];
}

/** Laufendes Server-Spiel: Sitze, Zugzeit, wer noch zieht. */
export interface SessionInfo {
  gameId: string;
  seat: number;
  creator: boolean;
  turnSeconds: number;
  /** Ende der Zugzeit (ms seit 1970), 0 = keine. */
  deadline: number;
  seats: SeatInfo[];
}

/** Eintrag in „Meine Spiele“. */
export interface GameSummary {
  gameId: string;
  seat: number;
  status: 'lobby' | 'running' | 'finished';
  turn: number;
  /** Der eigene Sitz muss noch ziehen. */
  yourTurn: boolean;
  /** Namen der Spieler, auf die gewartet wird. */
  waitingFor: string[];
  deadline: number;
  lastActivity: number;
  players: string[];
}

export interface ChatLine {
  seat: number;
  name: string;
  text: string;
  at: number;
}

/** Zugangsdaten eines Sitzes (bleiben im Browser, siehe src/net/identity.ts). */
export interface SeatKey {
  gameId: string;
  seat: number;
  token: string;
}

/** Nachrichten Browser → Server. */
export type ClientMsg =
  | { t: 'hello'; protocol: number; version: string }
  | { t: 'games'; seats: SeatKey[] }
  | { t: 'create'; name: string; options: NewGameOptions; turnSeconds: number; choice: SeatChoice }
  | { t: 'join'; gameId: string; name: string }
  | ({ t: 'open' } & SeatKey)
  /** Spiel verlassen (Verbindung bleibt, z. B. zurück zu „Meine Spiele“). */
  | { t: 'close' }
  /** Lobby: eigener Name und Wahl; der Ersteller auch Einstellungen. */
  | { t: 'seat'; name?: string; choice: SeatChoice }
  | { t: 'settings'; options: NewGameOptions; turnSeconds: number }
  | { t: 'start' }
  | { t: 'act'; action: GameAction }
  | { t: 'chat'; text: string }
  /** Platz endgültig der KI überlassen. */
  | { t: 'resign' }
  /** Ersteller: abwesenden Sitz der KI übergeben (der Spieler kann zurückkehren). */
  | { t: 'handOver'; seat: number };

/** Unterschied zweier Sichten: typisierte Arrays als geänderte Stellen, der Rest vollständig. */
export interface ViewDelta {
  /** Pfad (z. B. "fog", "layers.road") → [Stellen, Werte]. */
  arrays: Record<string, [number[], number[]]>;
  rest: Omit<GameView, 'fog' | 'tileOwner' | 'layers'>;
}

/** Nachrichten Server → Browser. */
export type ServerMsg =
  | { t: 'welcome'; protocol: number; version: string }
  | { t: 'gameList'; games: GameSummary[] }
  /** Sitz zugeteilt (nach create/join) – Zugangsdaten im Browser speichern. */
  | ({ t: 'joined' } & SeatKey)
  | { t: 'lobby'; lobby: LobbyView }
  | { t: 'map'; map: GameMap; options: NewGameOptions }
  | {
      t: 'view';
      /** Vollständige Sicht (erste nach map) oder Unterschied zur vorigen. */
      full?: GameView;
      delta?: ViewDelta;
      moves: MoveEvent[];
      events: TurnEvent[];
      combats: CombatEvent[];
      reason: ViewReason;
      foundedCity?: number;
    }
  | { t: 'session'; info: SessionInfo }
  | { t: 'chat'; line: ChatLine }
  | { t: 'chatLog'; lines: ChatLine[] }
  | { t: 'notice'; text: string; level: 'info' | 'error' }
  /** Spiel geschlossen (Ende, aufgegeben, Fehler) – zurück zur Übersicht. */
  | { t: 'closed'; reason: string }
  | { t: 'error'; code: 'version' | 'auth' | 'notFound' | 'full' | 'rate' | 'invalid' | 'state' | 'limit'; text: string };

