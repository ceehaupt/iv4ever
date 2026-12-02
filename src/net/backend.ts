import {
  type ChatLine, type ClientMsg, type FromWorker, type GameAction, type GameSummary, type GameView, type LobbyView,
  PROTOCOL_VERSION, type SeatKey, type ServerMsg,
} from '../protocol';
import { applyViewDelta } from './viewDelta';
import { decodeWire, encodeWire } from './wire';

/**
 * Gastgeber eines Spiels aus Sicht der Oberfläche: der lokale Worker (Einzelspiel, Hotseat) oder der Spielserver.
 * Beide liefern dieselben Nachrichten (FromWorker: Karte, Sichten, Hinweise) und nehmen dieselben Spielaktionen an.
 */
export interface GameBackend {
  readonly kind: 'local' | 'server';
  act(a: GameAction): void;
}

/** Lokaler Worker: Spielaktionen gehen direkt an die Simulation im Browser. */
export class LocalBackend implements GameBackend {
  readonly kind = 'local';

  constructor(private readonly worker: Worker) {}

  act(a: GameAction): void {
    if (a.type === 'command') this.worker.postMessage({ type: 'command', command: a.command });
    else if (a.type === 'endTurn') this.worker.postMessage({ type: 'endTurn' });
  }
}

export interface ServerHandlers {
  /** Karte, Sichten, Sitzungsstand, Hinweise – wie vom Worker. */
  onHost(msg: FromWorker): void;
  onGameList(games: GameSummary[]): void;
  onJoined(key: SeatKey): void;
  onLobby(lobby: LobbyView): void;
  onChat(line: ChatLine): void;
  onChatLog(lines: ChatLine[]): void;
  /** Spiel vom Server geschlossen (aufgegeben, interner Fehler). */
  onClosed(reason: string): void;
  onError(code: Extract<ServerMsg, { t: 'error' }>['code'], text: string): void;
  /** Verbindung: 'open' nach erfolgreicher Anmeldung, 'lost' bei Abbruch (es wird neu verbunden). */
  onConnection(state: 'open' | 'lost'): void;
}

/** Wartezeiten bis zum nächsten Verbindungsversuch (ms). */
const RETRY_MS = [1000, 2000, 5000, 10_000];

/**
 * Verbindung zum Spielserver (WebSocket unter /ws desselben Ursprungs). Setzt Sichten aus Unterschieden zusammen,
 * verbindet sich nach Abbrüchen neu und öffnet dann das zuletzt geöffnete Spiel wieder.
 */
export class ServerBackend implements GameBackend {
  readonly kind = 'server';
  private ws: WebSocket | null = null;
  private lastView: GameView | null = null;
  /** Geöffnetes Spiel (zum Wiederöffnen nach einem Verbindungsabbruch). */
  current: SeatKey | null = null;
  private ready = false;
  private queue: ClientMsg[] = [];
  private retry = 0;
  private stopped = false;
  private connecting: Promise<void> | null = null;

  constructor(private readonly url: string, private readonly h: ServerHandlers, private readonly version: string) {}

  static defaultUrl(): string {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  get connected(): boolean {
    return this.ready;
  }

  /** Verbinden und anmelden; löst auf, sobald der Server die Anmeldung bestätigt hat. */
  connect(): Promise<void> {
    this.stopped = false;
    if (this.ready) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.connecting = new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let welcomed = false;
      ws.onopen = () => ws.send(encodeWire({ t: 'hello', protocol: PROTOCOL_VERSION, version: this.version }));
      ws.onmessage = (e) => {
        const msg = decodeWire<ServerMsg>(String(e.data));
        if (msg.t === 'welcome') {
          welcomed = true;
          this.ready = true;
          this.retry = 0;
          this.connecting = null;
          // Nach einem Abbruch das offene Spiel wieder öffnen; dann Wartendes senden.
          if (this.current) ws.send(encodeWire({ t: 'open', ...this.current }));
          for (const m of this.queue.splice(0)) ws.send(encodeWire(m));
          this.h.onConnection('open');
          resolve();
          return;
        }
        if (msg.t === 'error' && msg.code === 'version') {
          this.stopped = true;
          reject(new Error(msg.text));
        }
        this.receive(msg);
      };
      ws.onclose = () => {
        const was = this.ready;
        this.ready = false;
        this.ws = null;
        this.connecting = null;
        if (!welcomed) reject(new Error('Keine Verbindung zum Spielserver'));
        if (this.stopped) return;
        if (was) this.h.onConnection('lost');
        // Nur neu verbinden, wenn schon einmal verbunden war oder ein Spiel offen ist.
        if (was || this.current) {
          const wait = RETRY_MS[Math.min(this.retry++, RETRY_MS.length - 1)];
          setTimeout(() => {
            if (!this.stopped) this.connect().catch(() => undefined);
          }, wait);
        }
      };
    });
    return this.connecting;
  }

  send(msg: ClientMsg): void {
    if (this.ready && this.ws) this.ws.send(encodeWire(msg));
    else {
      this.queue.push(msg);
      this.connect().catch(() => undefined);
    }
  }

  act(a: GameAction): void {
    this.send({ t: 'act', action: a });
  }

  /** Eigenes Spiel öffnen (Sitzschlüssel aus identity.ts). */
  open(key: SeatKey): void {
    this.current = key;
    this.lastView = null;
    this.send({ t: 'open', ...key });
  }

  /** Spiel verlassen (Verbindung bleibt offen, z. B. für „Meine Spiele“). */
  leave(): void {
    this.current = null;
    this.lastView = null;
    if (this.ready) this.send({ t: 'close' });
  }

  /** Verbindung beenden (lokales Spiel gestartet). */
  disconnect(): void {
    this.stopped = true;
    this.current = null;
    this.lastView = null;
    this.queue = [];
    this.ws?.close();
    this.ws = null;
    this.ready = false;
  }

  private receive(msg: ServerMsg): void {
    switch (msg.t) {
      case 'map':
        this.lastView = null;
        this.h.onHost({ type: 'mapReady', map: msg.map, options: msg.options, genMs: 0 });
        break;
      case 'view': {
        if (!msg.full && !this.lastView) return;
        const view = msg.full ?? applyViewDelta(this.lastView!, msg.delta!);
        this.lastView = view;
        this.h.onHost({
          type: 'view', view, moves: msg.moves, events: msg.events, combats: msg.combats, reason: msg.reason, foundedCity: msg.foundedCity,
        });
        break;
      }
      case 'session':
        this.h.onHost({ type: 'session', info: msg.info });
        break;
      case 'notice':
        this.h.onHost({ type: 'notice', text: msg.text, level: msg.level });
        break;
      case 'gameList':
        this.h.onGameList(msg.games);
        break;
      case 'joined': {
        const key = { gameId: msg.gameId, seat: msg.seat, token: msg.token };
        this.current = key;
        this.h.onJoined(key);
        break;
      }
      case 'lobby':
        this.h.onLobby(msg.lobby);
        break;
      case 'chat':
        this.h.onChat(msg.line);
        break;
      case 'chatLog':
        this.h.onChatLog(msg.lines);
        break;
      case 'closed':
        this.current = null;
        this.lastView = null;
        this.h.onClosed(msg.reason);
        break;
      case 'error':
        // Kein Zugang mehr (aufgegeben, Spiel aufgeräumt): nicht immer wieder versuchen.
        if (msg.code === 'auth' || msg.code === 'notFound') this.current = null;
        this.h.onError(msg.code, msg.text);
        break;
      case 'welcome':
        break;
    }
  }
}
