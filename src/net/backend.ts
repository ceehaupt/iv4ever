import { t } from '../i18n';
import { NO_PLAYERS, render } from '../i18n/render';
import type { Msg } from '../i18n/types';
import {
  type ChatLine, type ClientMsg, type FromWorker, type GameAction, type GameSummary, type GameView, type LobbyView,
  PROTOCOL_VERSION, type SeatKey, type ServerMsg,
} from '../protocol';
import { applyViewDelta } from './viewDelta';
import { decodeWire, encodeWire } from './wire';

/**
 * Host of a game from the UI's point of view: the local worker (single player, hotseat) or the game server.
 * Both deliver the same messages (FromWorker: map, views, notices) and accept the same game actions.
 */
export interface GameBackend {
  readonly kind: 'local' | 'server';
  act(a: GameAction): void;
}

/** Local worker: game actions go directly to the simulation in the browser. */
export class LocalBackend implements GameBackend {
  readonly kind = 'local';

  constructor(private readonly worker: Worker) {}

  act(a: GameAction): void {
    if (a.type === 'command') this.worker.postMessage({ type: 'command', command: a.command });
    else if (a.type === 'endTurn') this.worker.postMessage({ type: 'endTurn' });
  }
}

export interface ServerHandlers {
  /** Map, views, session state, notices – like from the worker. */
  onHost(msg: FromWorker): void;
  onGameList(games: GameSummary[]): void;
  onJoined(key: SeatKey): void;
  onLobby(lobby: LobbyView): void;
  onChat(line: ChatLine): void;
  onChatLog(lines: ChatLine[]): void;
  /** Game closed by the server (resigned, internal error). */
  onClosed(reason: Msg): void;
  onError(code: Extract<ServerMsg, { t: 'error' }>['code'], msg: Msg): void;
  /** Connection: 'open' after a successful login, 'lost' on disconnect (it reconnects). */
  onConnection(state: 'open' | 'lost'): void;
}

/** Waiting times until the next connection attempt (ms). */
const RETRY_MS = [1000, 2000, 5000, 10_000];

/**
 * Connection to the game server (WebSocket at /ws of the same origin). Assembles views from differences,
 * reconnects after disconnects and then reopens the last opened game.
 */
export class ServerBackend implements GameBackend {
  readonly kind = 'server';
  private ws: WebSocket | null = null;
  private lastView: GameView | null = null;
  /** Opened game (to reopen it after a disconnect). */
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

  /** Connect and log in; resolves as soon as the server has confirmed the login. */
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
          // After a disconnect reopen the open game; then send what is queued.
          if (this.current) ws.send(encodeWire({ t: 'open', ...this.current }));
          for (const m of this.queue.splice(0)) ws.send(encodeWire(m));
          this.h.onConnection('open');
          resolve();
          return;
        }
        if (msg.t === 'error' && msg.code === 'version') {
          this.stopped = true;
          reject(new Error(render(msg.msg, NO_PLAYERS)));
        }
        this.receive(msg);
      };
      ws.onclose = () => {
        const was = this.ready;
        this.ready = false;
        this.ws = null;
        this.connecting = null;
        if (!welcomed) reject(new Error(t('online.noConnection')));
        if (this.stopped) return;
        if (was) this.h.onConnection('lost');
        // Only reconnect if it was connected before or a game is open.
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

  /** Open an own game (seat key from identity.ts). */
  open(key: SeatKey): void {
    this.current = key;
    this.lastView = null;
    this.send({ t: 'open', ...key });
  }

  /** Leave the game (the connection stays open, e.g. for "My games"). */
  leave(): void {
    this.current = null;
    this.lastView = null;
    if (this.ready) this.send({ t: 'close' });
  }

  /** End the connection (local game started). */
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
        this.h.onHost({ type: 'notice', msg: msg.msg, level: msg.level });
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
        // No access anymore (resigned, game cleaned up): do not keep retrying.
        if (msg.code === 'auth' || msg.code === 'notFound') this.current = null;
        this.h.onError(msg.code, msg.msg);
        break;
      case 'welcome':
        break;
    }
  }
}
