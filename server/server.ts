import { type Msg, msg as message } from '../src/i18n/msg';
import { createHash, timingSafeEqual } from 'node:crypto';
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
  /** Storage of the games (games/<id>/…, crash/…). */
  dataDir: string;
  /** Built browser part (dist/); missing = only WebSocket and /healthz. */
  staticDir?: string;
  /** Clock (tests). */
  now?: () => number;
  /** Version browsers must have (default: __APP_VERSION__). */
  version?: string;
  limits?: Partial<RegistryLimits>;
  /** Behind a reverse proxy: sender IP from X-Forwarded-For. */
  trustProxy?: boolean;
  /** HTTP basic auth for page, API and WebSocket (/healthz stays open); missing = no login. */
  basicAuth?: BasicAuth;
  /** Interval of the periodic check (deadlines, unloading, cleanup); 0 = none (tests call tick). */
  tickMs?: number;
  log?: (text: string) => void;
}

export interface BasicAuth {
  user: string;
  password: string;
}

export interface RunningServer {
  port: number;
  registry: GameRegistry;
  tick(): Promise<void>;
  close(): Promise<void>;
}

/** Messages per connection: bucket with 40 tokens, 20 are refilled per second. */
const RATE_BURST = 40;
const RATE_PER_SEC = 20;
/** Chat: at most 5 lines per 10 seconds. */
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

/** Game server: serves the browser part and runs the games (WebSocket at /ws). */
export async function startServer(opts: ServerOptions): Promise<RunningServer> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((t: string) => console.log(`[${new Date().toISOString()}] ${t}`));
  const version = opts.version ?? __APP_VERSION__;
  const store = new GameStore(opts.dataDir);
  const registry = new GameRegistry(store, { ...DEFAULT_LIMITS, ...opts.limits }, { now, log, appVersion: version });
  await registry.init();

  const allowed = opts.basicAuth ? basicAuthCheck(opts.basicAuth) : () => true;
  const http = createServer((req, res) => {
    if (!allowed(req) && new URL(req.url ?? '/', 'http://x').pathname !== '/healthz') {
      res.writeHead(401, { 'www-authenticate': 'Basic realm="iv4ever", charset="UTF-8"', 'content-type': 'text/plain' }).end('Login required');
      return;
    }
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
    if (!allowed(req)) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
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
    // Messages of one connection strictly in order (loading a game is asynchronous).
    let chain = Promise.resolve();
    ws.on('message', (data, isBinary) => {
      if (isBinary) return ws.close(1003, 'binary');
      if (!bucket.take()) {
        conn.send({ t: 'error', code: 'rate', msg: message('server.rate') });
        return;
      }
      let msg: ClientMsg;
      try {
        msg = decodeWire<ClientMsg>(String(data));
      } catch {
        conn.send({ t: 'error', code: 'invalid', msg: message('server.unreadable') });
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      if (msg.t === 'chat' && !chatBucket.take()) {
        conn.send({ t: 'error', code: 'rate', msg: message('server.writeSlower') });
        return;
      }
      chain = chain.then(() => handle(msg)).catch((e: unknown) => log(`Error in ${msg.t}: ${e instanceof Error ? e.stack : String(e)}`));
    });
    ws.on('close', () => {
      chain = chain.then(() => conn.room?.detach(conn));
    });

    async function handle(msg: ClientMsg): Promise<void> {
      const error = (code: Extract<ServerMsg, { t: 'error' }>['code'], m: Msg) => conn.send({ t: 'error', code, msg: m });
      if (!hello) {
        if (msg.t !== 'hello') return error('state', message('server.helloFirst'));
        if (msg.protocol !== PROTOCOL_VERSION || !compatibleVersion(msg.version, version)) {
          error('version', message('server.version'));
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
          if (!name || !options || turnSeconds === null || !choice) return error('invalid', message('server.invalidSettings'));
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
          if (!gameId || !name) return error('invalid', message('server.invalidCode'));
          const room = await registry.getRoom(gameId);
          if (!room) return error('notFound', message('server.noGameWithCode'));
          const key = registry.join(room, name);
          if ('error' in key) return error('full', key.error);
          conn.room?.detach(conn);
          conn.send({ t: 'joined', ...key });
          room.attach(conn, key.seat);
          return;
        }
        case 'open': {
          if (!validKey(msg) || !registry.checkSeat(msg)) return error('auth', message('server.noSeatAccess'));
          const room = await registry.getRoom(msg.gameId);
          if (!room) return error('notFound', message('server.gameNotFound'));
          conn.room?.detach(conn);
          room.attach(conn, msg.seat);
          return;
        }
        case 'close':
          conn.room?.detach(conn);
          return;
        default:
          if (!conn.room) return error('state', message('server.noGameOpen'));
          conn.room.handle(conn, msg);
      }
    }
  }

  await new Promise<void>((ok) => http.listen(opts.port, ok));
  const port = (http.address() as AddressInfo).port;
  log(`Game server on port ${port} (version ${version}${opts.basicAuth ? ', login required' : ''})`);

  const tickMs = opts.tickMs ?? 30_000;
  const timer = tickMs > 0 ? setInterval(() => void registry.tick().catch((e) => log(`tick: ${String(e)}`)), tickMs) : null;
  timer?.unref?.();
  // Keep idle connections open (reverse proxies otherwise disconnect after about a minute).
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

/**
 * Browser and server must be the same build – an old tab after an update is asked to reload. Exception: pages from the
 * Vite dev server (`…+dev`, scripts/version.mjs), whose version is fixed at its start and would otherwise stop matching
 * after every commit; for them the protocol version alone decides.
 */
function compatibleVersion(client: unknown, server: string): boolean {
  return client === server || (typeof client === 'string' && client.endsWith('+dev'));
}

function validKey(x: unknown): x is SeatKey {
  const k = x as SeatKey;
  return !!k && validGameId(k.gameId) !== null && Number.isInteger(k.seat) && k.seat >= 0 && k.seat < 16 && validToken(k.token) !== null;
}

/** Checks the Authorization header against the configured login (constant time). */
function basicAuthCheck(auth: BasicAuth): (req: IncomingMessage) => boolean {
  const digest = (v: string) => createHash('sha256').update(v, 'utf8').digest();
  const user = digest(auth.user);
  const password = digest(auth.password);
  return (req) => {
    const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(req.headers.authorization ?? '');
    if (!m) return false;
    const decoded = Buffer.from(m[1], 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    if (i < 0) return false;
    // Compare both parts, so the time does not reveal which one was wrong.
    const userOk = timingSafeEqual(digest(decoded.slice(0, i)), user);
    const passwordOk = timingSafeEqual(digest(decoded.slice(i + 1)), password);
    return userOk && passwordOk;
  };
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
  // Only files below the serving folder.
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not a file');
  } catch {
    res.writeHead(404).end();
    return;
  }
  const body = await readFile(file);
  // Files with a content hash in the name (assets/) never change; always revalidate pages.
  const immutable = rel.startsWith('/assets/');
  res.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}
