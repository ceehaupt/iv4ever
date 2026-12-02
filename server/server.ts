import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { type ClientMsg, PROTOCOL_VERSION, type SeatKey, type ServerMsg } from '../src/protocol';
import { decodeWire, encodeWire } from '../src/net/wire';
import { type Conn } from './room';
import { DEFAULT_LIMITS, GameRegistry, type RegistryLimits } from './registry';
import { GameStore } from './store';
import { validGameId, validName, validOptions, validSeatChoice, validToken, validTurnSeconds } from './validate';

export interface ServerOptions {
  port: number;
  /** Ablage der Spiele (games/<id>/…, crash/…). */
  dataDir: string;
  /** Gebauter Browser-Teil (dist/); fehlt = nur WebSocket und /healthz. */
  staticDir?: string;
  /** Uhr (Tests). */
  now?: () => number;
  /** Version, die Browser haben müssen (Standard: __APP_VERSION__). */
  version?: string;
  limits?: Partial<RegistryLimits>;
  /** Hinter einem Reverse Proxy: Absender-IP aus X-Forwarded-For. */
  trustProxy?: boolean;
  /** Abstand der regelmäßigen Prüfung (Fristen, Entladen, Aufräumen); 0 = keine (Tests rufen tick). */
  tickMs?: number;
  log?: (text: string) => void;
}

export interface RunningServer {
  port: number;
  registry: GameRegistry;
  tick(): Promise<void>;
  close(): Promise<void>;
}

/** Nachrichten je Verbindung: Eimer mit 40 Marken, 20 kommen je Sekunde nach. */
const RATE_BURST = 40;
const RATE_PER_SEC = 20;
/** Chat: höchstens 5 Zeilen je 10 Sekunden. */
const CHAT_BURST = 5;
const CHAT_PER_SEC = 0.5;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

class Bucket {
  private tokens: number;
  private at: number;

  constructor(private readonly burst: number, private readonly perSec: number, private readonly now: () => number) {
    this.tokens = burst;
    this.at = now();
  }

  take(): boolean {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.at) / 1000) * this.perSec);
    this.at = t;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

/** Spielserver: liefert den Browser-Teil aus und führt die Spiele (WebSocket unter /ws). */
export async function startServer(opts: ServerOptions): Promise<RunningServer> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((t: string) => console.log(`[${new Date().toISOString()}] ${t}`));
  const version = opts.version ?? __APP_VERSION__;
  const store = new GameStore(opts.dataDir);
  const registry = new GameRegistry(store, { ...DEFAULT_LIMITS, ...opts.limits }, { now, log, appVersion: version });
  await registry.init();

  const http = createServer((req, res) => {
    void serveHttp(req, res, opts.staticDir, version).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024, perMessageDeflate: { threshold: 1024 } });
  http.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws, clientIp(req, !!opts.trustProxy)));
  });

  let nextConn = 1;
  function onSocket(ws: WebSocket, ip: string): void {
    const conn: Conn = {
      id: nextConn++,
      seat: -1,
      room: null,
      lastView: null,
      send: (msg: ServerMsg) => {
        if (ws.readyState === ws.OPEN) ws.send(encodeWire(msg));
      },
    };
    const bucket = new Bucket(RATE_BURST, RATE_PER_SEC, now);
    const chatBucket = new Bucket(CHAT_BURST, CHAT_PER_SEC, now);
    let hello = false;
    // Nachrichten einer Verbindung strikt nacheinander (Laden eines Spiels ist asynchron).
    let chain = Promise.resolve();
    ws.on('message', (data, isBinary) => {
      if (isBinary) return ws.close(1003, 'binary');
      if (!bucket.take()) {
        conn.send({ t: 'error', code: 'rate', text: 'Zu viele Nachrichten' });
        return;
      }
      let msg: ClientMsg;
      try {
        msg = decodeWire<ClientMsg>(String(data));
      } catch {
        conn.send({ t: 'error', code: 'invalid', text: 'Unlesbare Nachricht' });
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      if (msg.t === 'chat' && !chatBucket.take()) {
        conn.send({ t: 'error', code: 'rate', text: 'Bitte langsamer schreiben' });
        return;
      }
      chain = chain.then(() => handle(msg)).catch((e: unknown) => log(`Fehler bei ${msg.t}: ${e instanceof Error ? e.stack : String(e)}`));
    });
    ws.on('close', () => {
      chain = chain.then(() => conn.room?.detach(conn));
    });

    async function handle(msg: ClientMsg): Promise<void> {
      const error = (code: Extract<ServerMsg, { t: 'error' }>['code'], text: string) => conn.send({ t: 'error', code, text });
      if (!hello) {
        if (msg.t !== 'hello') return error('state', 'Erst anmelden (hello)');
        if (msg.protocol !== PROTOCOL_VERSION || msg.version !== version) {
          error('version', 'Neue Spielversion auf dem Server – bitte die Seite neu laden');
          ws.close(4000, 'version');
          return;
        }
        hello = true;
        conn.send({ t: 'welcome', protocol: PROTOCOL_VERSION, version });
        return;
      }
      switch (msg.t) {
        case 'hello':
          return;
        case 'games': {
          const keys = Array.isArray(msg.seats) ? msg.seats.filter(validKey) : [];
          conn.send({ t: 'gameList', games: registry.summaries(keys) });
          return;
        }
        case 'create': {
          const name = validName(msg.name);
          const options = validOptions(msg.options);
          const turnSeconds = validTurnSeconds(msg.turnSeconds);
          const choice = validSeatChoice(msg.choice ?? {});
          if (!name || !options || turnSeconds === null || !choice) return error('invalid', 'Ungültige Einstellungen');
          const res = registry.create(ip, name, options, turnSeconds, choice);
          if ('error' in res) return error('limit', res.error);
          conn.room?.detach(conn);
          conn.send({ t: 'joined', ...res.key });
          res.room.attach(conn, 0);
          return;
        }
        case 'join': {
          const gameId = validGameId(typeof msg.gameId === 'string' ? msg.gameId.toUpperCase() : null);
          const name = validName(msg.name);
          if (!gameId || !name) return error('invalid', 'Ungültiger Code oder Name');
          const room = await registry.getRoom(gameId);
          if (!room) return error('notFound', 'Kein Spiel mit diesem Code');
          const key = registry.join(room, name);
          if ('error' in key) return error('full', key.error);
          conn.room?.detach(conn);
          conn.send({ t: 'joined', ...key });
          room.attach(conn, key.seat);
          return;
        }
        case 'open': {
          if (!validKey(msg) || !registry.checkSeat(msg)) return error('auth', 'Kein Zugang zu diesem Platz');
          const room = await registry.getRoom(msg.gameId);
          if (!room) return error('notFound', 'Spiel nicht gefunden');
          conn.room?.detach(conn);
          room.attach(conn, msg.seat);
          return;
        }
        case 'close':
          conn.room?.detach(conn);
          return;
        default:
          if (!conn.room) return error('state', 'Kein Spiel geöffnet');
          conn.room.handle(conn, msg);
      }
    }
  }

  await new Promise<void>((ok) => http.listen(opts.port, ok));
  const port = (http.address() as AddressInfo).port;
  log(`Spielserver auf Port ${port} (Version ${version})`);

  const tickMs = opts.tickMs ?? 30_000;
  const timer = tickMs > 0 ? setInterval(() => void registry.tick().catch((e) => log(`tick: ${String(e)}`)), tickMs) : null;
  timer?.unref?.();
  // Ruhende Verbindungen offen halten (Reverse Proxies trennen sonst nach etwa einer Minute).
  const ping = setInterval(() => {
    for (const ws of wss.clients) ws.ping();
  }, 30_000);
  ping.unref?.();

  return {
    port,
    registry,
    tick: () => registry.tick(),
    async close() {
      if (timer) clearInterval(timer);
      clearInterval(ping);
      for (const ws of wss.clients) ws.close(1012, 'restart');
      await registry.close();
      wss.close();
      await new Promise<void>((ok) => http.close(() => ok()));
      http.closeAllConnections?.();
    },
  };
}

function validKey(x: unknown): x is SeatKey {
  const k = x as SeatKey;
  return !!k && validGameId(k.gameId) !== null && Number.isInteger(k.seat) && k.seat >= 0 && k.seat < 16 && validToken(k.token) !== null;
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const fwd = req.headers['x-forwarded-for'];
  if (trustProxy && typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress ?? '?';
}

async function serveHttp(req: IncomingMessage, res: ServerResponse, staticDir: string | undefined, version: string): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    return;
  }
  if (url.pathname === '/api/info') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ version, protocol: PROTOCOL_VERSION }));
    return;
  }
  if (!staticDir || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404).end();
    return;
  }
  const root = resolve(staticDir);
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = resolve(join(root, normalize(rel)));
  // Nur Dateien unterhalb des Auslieferungsordners.
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('kein File');
  } catch {
    res.writeHead(404).end();
    return;
  }
  const body = await readFile(file);
  // Dateien mit Inhaltskennung im Namen (assets/) ändern sich nie; Seiten immer neu prüfen.
  const immutable = rel.startsWith('/assets/');
  res.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}
