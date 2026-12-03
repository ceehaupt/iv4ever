/// <reference types="node" />
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { type ClientMsg, type GameView, type NewGameOptions, PROTOCOL_VERSION, type SeatKey, type ServerMsg } from '../src/protocol';
import { decodeWire, encodeWire } from '../src/net/wire';
import { applyViewDelta } from '../src/net/viewDelta';
import { MAP_FIELDS } from '../src/sim/map';
import { UnitTypeId } from '../src/sim/rules/units';
import { type RunningServer, startServer, type ServerOptions } from './server';

const V = 'test';
const OPTIONS: NewGameOptions = {
  width: 48, height: 30, seed: 123, players: 2, script: 'continents', seaLevel: 'normal', climate: 'temperate', difficulty: 'normal',
};

let dataDir: string;
let clock: number;
let server: RunningServer;
const clients: Client[] = [];

async function boot(extra: Partial<ServerOptions> = {}): Promise<void> {
  server = await startServer({ port: 0, dataDir, now: () => clock, version: V, tickMs: 0, log: () => undefined, ...extra });
}

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'iv4ever-server-'));
  clock = 1_800_000_000_000;
  await boot();
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.ws.close();
  await server.close();
  await rm(dataDir, { recursive: true, force: true });
});

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

interface Client {
  ws: WebSocket;
  send(m: ClientMsg): void;
  next<T extends ServerMsg['t']>(t: T, pred?: (m: Of<T>) => boolean, timeout?: number): Promise<Of<T>>;
  /** Current view (assembled from full views and differences). */
  view: GameView | null;
  closed: Promise<void>;
}

async function client(hello = true): Promise<Client> {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`);
  const inbox: ServerMsg[] = [];
  const waiters: (() => void)[] = [];
  const c: Client = {
    ws,
    view: null,
    send: (m) => ws.send(encodeWire(m)),
    async next(t, pred, timeout = 4000) {
      const until = Date.now() + timeout;
      for (;;) {
        const i = inbox.findIndex((m) => m.t === t && (!pred || pred(m as never)));
        if (i >= 0) return inbox.splice(i, 1)[0] as never;
        if (Date.now() > until) throw new Error(`No message "${t}" (present: ${inbox.map((m) => m.t).join(', ')})`);
        await Promise.race([new Promise<void>((r) => waiters.push(r)), new Promise((r) => setTimeout(r, 50))]);
      }
    },
    closed: new Promise((r) => ws.once('close', () => r())),
  };
  ws.on('message', (d: WebSocket.RawData) => {
    const m = decodeWire<ServerMsg>(String(d));
    if (m.t === 'view') c.view = m.full ?? applyViewDelta(c.view!, m.delta!);
    inbox.push(m);
    waiters.splice(0).forEach((w) => w());
  });
  await new Promise((r) => ws.once('open', r));
  clients.push(c);
  if (hello) {
    c.send({ t: 'hello', protocol: PROTOCOL_VERSION, version: V });
    await c.next('welcome');
  }
  return c;
}

const seatKey = ({ gameId, seat, token }: Of<'joined'>): SeatKey => ({ gameId, seat, token });

/** Two players in a lobby, game started. */
async function twoPlayers(turnSeconds = 0) {
  const a = await client();
  a.send({ t: 'create', name: 'Ada', options: OPTIONS, turnSeconds, choice: { leader: 3, color: 2 } });
  const keyA = seatKey(await a.next('joined'));
  await a.next('lobby');
  const b = await client();
  b.send({ t: 'join', gameId: keyA.gameId, name: 'Bo' });
  const keyB = seatKey(await b.next('joined'));
  await b.next('lobby');
  await a.next('lobby', (m) => m.lobby.seats.length === 2);
  a.send({ t: 'start' });
  for (const c of [a, b]) {
    await c.next('map');
    await c.next('view', (m) => !!m.full);
  }
  return { a, b, keyA, keyB };
}

describe('game server', () => {
  it('unstarted lobbies expire after 24 hours despite activity and connected players', async () => {
    const a = await client();
    a.send({ t: 'create', name: 'Ada', options: OPTIONS, turnSeconds: 0, choice: {} });
    const keyA = seatKey(await a.next('joined'));
    const expiresAt = (await a.next('lobby')).lobby.expiresAt;
    expect(expiresAt).toBe(clock + 24 * 3600_000);
    const b = await client();
    b.send({ t: 'join', gameId: keyA.gameId, name: 'Bo' });
    const keyB = seatKey(await b.next('joined'));
    expect((await b.next('lobby')).lobby.expiresAt).toBe(expiresAt);
    const room = server.registry.rooms.get(keyA.gameId)!;
    clock = expiresAt - 1000;
    a.send({ t: 'chat', text: 'Still planning' });
    await b.next('chat');
    a.send({ t: 'settings', options: OPTIONS, turnSeconds: 300 });
    expect((await b.next('lobby', (m) => m.lobby.turnSeconds === 300)).lobby.expiresAt).toBe(expiresAt);
    a.send({ t: 'games', seats: [keyA] });
    expect((await a.next('gameList')).games[0].expiresAt).toBe(expiresAt);
    await server.tick();
    expect(server.registry.metas.has(keyA.gameId)).toBe(true);

    clock = expiresAt;
    // The deadline is authoritative even between cleanup ticks.
    a.send({ t: 'start' });
    expect((await a.next('error')).msg.key).toBe('server.lobbyExpired');
    expect(await server.registry.getRoom(keyA.gameId)).toBeNull();
    await server.tick();
    for (const c of [a, b]) expect((await c.next('closed')).reason.key).toBe('server.lobbyExpired');
    expect(room.conns.size).toBe(0);
    expect(server.registry.rooms.has(keyA.gameId)).toBe(false);
    expect(server.registry.metas.has(keyA.gameId)).toBe(false);
    await expect(readFile(join(dataDir, 'games', keyA.gameId, 'meta.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    a.send({ t: 'games', seats: [keyA, keyB] });
    expect((await a.next('gameList')).games).toEqual([]);
    a.send({ t: 'chat', text: 'Too late' });
    expect((await a.next('error')).msg.key).toBe('server.noGameOpen');
    b.send({ t: 'join', gameId: keyA.gameId, name: 'Bo' });
    expect((await b.next('error')).code).toBe('notFound');
  });

  it('a restart preserves the lobby deadline and removes expired lobbies on startup', async () => {
    const a = await client();
    a.send({ t: 'create', name: 'Ada', options: OPTIONS, turnSeconds: 0, choice: {} });
    const key = seatKey(await a.next('joined'));
    const expiresAt = (await a.next('lobby')).lobby.expiresAt;
    await server.close();
    clock = expiresAt - 1000;
    await boot();
    const back = await client();
    back.send({ t: 'open', ...key });
    expect((await back.next('lobby')).lobby.expiresAt).toBe(expiresAt);
    await server.close();
    clock = expiresAt;
    await boot();
    expect(server.registry.metas.has(key.gameId)).toBe(false);
    await expect(readFile(join(dataDir, 'games', key.gameId, 'meta.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('expired unloaded lobbies are removed without being recreated by pending saves', async () => {
    await server.close();
    await boot({ limits: { idleUnloadMs: 0 } });
    const a = await client();
    a.send({ t: 'create', name: 'Ada', options: OPTIONS, turnSeconds: 0, choice: {} });
    const key = seatKey(await a.next('joined'));
    const expiresAt = (await a.next('lobby')).lobby.expiresAt;
    const room = server.registry.rooms.get(key.gameId)!;
    a.ws.close();
    await expect.poll(() => room.conns.size).toBe(0);
    await server.tick();
    expect(server.registry.rooms.has(key.gameId)).toBe(false);
    clock = expiresAt;
    await server.tick();
    expect(server.registry.metas.has(key.gameId)).toBe(false);
    await expect(readFile(join(dataDir, 'games', key.gameId, 'meta.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('started games have no lobby expiry and survive the original lobby deadline', async () => {
    const { a, keyA } = await twoPlayers();
    clock += 25 * 3600_000;
    await server.tick();
    expect(server.registry.metas.get(keyA.gameId)?.status).toBe('running');
    a.send({ t: 'games', seats: [keyA] });
    expect((await a.next('gameList')).games[0]).toMatchObject({ status: 'running', expiresAt: 0 });
  });

  it('lobby: joining, choice per seat, only the creator starts', async () => {
    const a = await client();
    a.send({ t: 'create', name: 'Ada', options: OPTIONS, turnSeconds: 0, choice: { leader: 3 } });
    const key = await a.next('joined');
    expect(key.gameId).toMatch(/^[A-Z2-9]{8}$/);
    const b = await client();
    b.send({ t: 'join', gameId: key.gameId.toLowerCase(), name: 'Bo' });
    expect((await b.next('joined')).seat).toBe(1);
    b.send({ t: 'seat', choice: { leader: 3 } });
    expect((await b.next('error')).msg.key).toBe('server.choiceTaken');
    b.send({ t: 'seat', choice: { leader: 5 } });
    const lobby = await a.next('lobby', (m) => m.lobby.seats[1]?.choice.leader === 5);
    expect(lobby.lobby.options.seed).toBe(0);
    b.send({ t: 'start' });
    expect((await b.next('error')).code).toBe('state');
    const c = await client();
    c.send({ t: 'join', gameId: key.gameId, name: 'Cy' });
    expect((await c.next('error')).code).toBe('full');
  });

  it('every player only gets their own view; commands and end of turn', async () => {
    const { a, b } = await twoPlayers();
    for (const c of [a, b]) {
      const v = c.view!;
      expect(v.mode).toBe('online');
      // Unknown tiles are empty in the map layers.
      for (let i = 0; i < v.fog.length; i++) {
        if (v.fog[i]) continue;
        for (const f of MAP_FIELDS) if (f !== 'river') expect(v.layers[f][i]).toBe(0);
      }
    }
    expect(a.view!.players[0].name).toContain('Ada');
    expect(a.view!.human).toBe(0);
    expect(b.view!.human).toBe(1);

    const settler = a.view!.units.find((u) => u.owner === 0 && u.type === UnitTypeId.Settler)!;
    a.send({ t: 'act', action: { type: 'command', command: { type: 'found', unit: settler.id } } });
    const own = await a.next('view', (m) => m.reason === 'command');
    expect(own.foundedCity).toBeDefined();
    expect(own.delta).toBeDefined();
    const other = await b.next('view', (m) => m.reason === 'update');
    expect(other.foundedCity).toBeUndefined();
    expect(a.view!.cities.some((c) => c.owner === 0 && c.own)).toBe(true);
    // B only sees A's city if the tile is explored for B.
    for (const c of b.view!.cities) if (c.owner === 0) expect(b.view!.fog[c.tile]).toBeGreaterThan(0);

    a.send({ t: 'act', action: { type: 'endTurn' } });
    await a.next('view', (m) => m.reason === 'waiting');
    const session = await b.next('session', (m) => m.info.seats[0].ended === true);
    expect(session.info.seats[1].ended).toBe(false);
    // Take back and end again
    a.send({ t: 'act', action: { type: 'unendTurn' } });
    await b.next('session', (m) => m.info.seats[0].ended === false);
    a.send({ t: 'act', action: { type: 'endTurn' } });
    await b.next('session', (m) => m.info.seats[0].ended === true);
    b.send({ t: 'act', action: { type: 'endTurn' } });
    for (const c of [a, b]) await c.next('view', (m) => m.reason === 'turn');
    expect(a.view!.turn).toBe(2);
    expect(b.view!.turn).toBe(2);
  });

  it('rejects a wrong version, a wrong key and invalid actions', async () => {
    const old = await client(false);
    old.send({ t: 'hello', protocol: PROTOCOL_VERSION, version: 'old' });
    expect((await old.next('error')).code).toBe('version');
    // Vite dev server: fixed dev version, only the protocol must match.
    const dev = await client(false);
    dev.send({ t: 'hello', protocol: PROTOCOL_VERSION, version: '0.1.0+dev' });
    await dev.next('welcome');
    const devOld = await client(false);
    devOld.send({ t: 'hello', protocol: PROTOCOL_VERSION - 1, version: '0.1.0+dev' });
    expect((await devOld.next('error')).code).toBe('version');
    await old.closed;

    const { a, keyB } = await twoPlayers();
    const x = await client();
    x.send({ t: 'open', ...keyB, token: '0'.repeat(32) });
    expect((await x.next('error')).code).toBe('auth');
    a.send({ t: 'act', action: { type: 'command', command: { type: 'move', unit: 'x', target: -5 } } as never });
    expect((await a.next('error')).code).toBe('invalid');
    a.send({ t: 'act', action: { type: 'command', command: { type: 'found', unit: 999_999 } } });
    expect((await a.next('notice')).level).toBe('error');
  });

  it('limits the message rate', async () => {
    const a = await client();
    for (let i = 0; i < 60; i++) a.send({ t: 'games', seats: [] });
    expect((await a.next('error')).code).toBe('rate');
  });

  it('basic auth: page, API and WebSocket only with the login, /healthz stays open', async () => {
    await server.close();
    await boot({ basicAuth: { user: 'ada', password: 'sec:ret' } });
    const base = `http://localhost:${server.port}`;
    const basic = (cred: string) => ({ authorization: `Basic ${Buffer.from(cred).toString('base64')}` });
    const denied = await fetch(`${base}/api/info`);
    expect(denied.status).toBe(401);
    expect(denied.headers.get('www-authenticate')).toMatch(/^Basic /);
    expect((await fetch(`${base}/api/info`, { headers: basic('ada:wrong') })).status).toBe(401);
    expect((await fetch(`${base}/api/info`, { headers: basic('ada:sec:ret') })).status).toBe(200);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    const upgrade = (headers: Record<string, string>) => new Promise<string>((done) => {
      const ws = new WebSocket(`ws://localhost:${server.port}/ws`, { headers });
      ws.once('open', () => {
        ws.close();
        done('open');
      });
      ws.once('unexpected-response', (_req, res) => done(String(res.statusCode)));
      ws.once('error', () => done('error'));
    });
    expect(await upgrade({})).toBe('401');
    expect(await upgrade(basic('ada:sec:ret'))).toBe('open');
  });

  it('games survive a server restart (turn, ended turns, chat)', async () => {
    const { a, b, keyA, keyB } = await twoPlayers();
    a.send({ t: 'chat', text: 'Hello Bo' });
    await b.next('chat');
    a.send({ t: 'act', action: { type: 'endTurn' } });
    b.send({ t: 'act', action: { type: 'endTurn' } });
    await a.next('view', (m) => m.reason === 'turn');
    a.send({ t: 'act', action: { type: 'endTurn' } });
    await a.next('view', (m) => m.reason === 'waiting');
    await new Promise((r) => setTimeout(r, 50));
    for (const c of clients.splice(0)) c.ws.close();
    await server.close();
    await boot();

    const a2 = await client();
    a2.send({ t: 'open', ...keyA });
    await a2.next('map');
    const v = await a2.next('view');
    expect(v.reason).toBe('waiting');
    expect(a2.view!.turn).toBe(2);
    const log = await a2.next('chatLog');
    expect(log.lines.map((l) => l.text)).toEqual(['Hello Bo']);
    // "My games": it is B's turn, A is waiting.
    a2.send({ t: 'games', seats: [keyA, keyB, { ...keyB, token: 'f'.repeat(32) }] });
    const list = await a2.next('gameList');
    expect(list.games.map((g) => [g.seat, g.yourTurn, g.turn])).toEqual([[1, true, 2], [0, false, 2]]);
  });

  it('turn time: expired turns are processed – also for idle games', async () => {
    await server.close();
    await boot({ limits: { idleUnloadMs: 0 } });
    const { a, b, keyA } = await twoPlayers(60);
    clock += 61_000;
    await server.tick();
    await a.next('view', (m) => m.reason === 'turn');
    expect(a.view!.turn).toBe(2);
    // Everyone leaves; the game is unloaded, the deadline still expires.
    for (const c of [a, b]) c.ws.close();
    await Promise.all([a.closed, b.closed]);
    await new Promise((r) => setTimeout(r, 50));
    await server.tick();
    expect(server.registry.rooms.has(keyA.gameId)).toBe(false);
    clock += 61_000;
    await server.tick();
    const a2 = await client();
    a2.send({ t: 'open', ...keyA });
    await a2.next('view');
    expect(a2.view!.turn).toBe(3);
  });

  it('resigning: the AI takes over, the turn continues without the player', async () => {
    const { a, b, keyB } = await twoPlayers();
    b.send({ t: 'resign' });
    await b.next('closed');
    await a.next('session', (m) => m.info.seats[1].ai === true);
    a.send({ t: 'act', action: { type: 'endTurn' } });
    await a.next('view', (m) => m.reason === 'turn');
    // With the old key there is no way back in.
    const b2 = await client();
    b2.send({ t: 'open', ...keyB });
    expect((await b2.next('error')).code).toBe('auth');
  });
});
