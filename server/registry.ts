import { type Msg, msg as message } from '../src/i18n/msg';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { GameSummary, NewGameOptions, SeatChoice, SeatKey } from '../src/protocol';
import { GameRoom, type RoomDeps } from './room';
import type { GameMeta, GameStore } from './store';

/** Alphabet of the game IDs: without easily confused characters (I, O, 0, 1). */
const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DAY = 24 * 3600 * 1000;

export interface RegistryLimits {
  /** Games in total (including idle ones). */
  maxGames: number;
  /** Games loaded at the same time. */
  maxLoaded: number;
  /** New games per IP and hour. */
  maxGamesPerIpHour: number;
  /** Unload idle games (no connection) from memory after this time. */
  idleUnloadMs: number;
  /** Lobby lifetime from creation; finished/running retention from last activity (days). */
  lobbyDays: number;
  finishedDays: number;
  inactiveDays: number;
}

export const DEFAULT_LIMITS: RegistryLimits = {
  maxGames: 2000,
  maxLoaded: 200,
  maxGamesPerIpHour: 20,
  idleUnloadMs: 10 * 60 * 1000,
  lobbyDays: 1,
  finishedDays: 90,
  inactiveDays: 180,
};

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function tokenMatches(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * All games of the server: directory (metadata of all games) and the currently loaded rooms. Games are loaded when
 * opened and unloaded again after an idle time; `tick` checks the deadlines of idle games.
 */
export class GameRegistry {
  readonly metas = new Map<string, GameMeta>();
  readonly rooms = new Map<string, GameRoom>();
  private readonly loading = new Map<string, Promise<GameRoom | null>>();
  private readonly created: { ip: string; at: number }[] = [];

  constructor(
    private readonly store: GameStore,
    private readonly limits: RegistryLimits,
    private readonly deps: Omit<RoomDeps, 'store' | 'onBroken' | 'lobbyLifetimeMs'> & { appVersion: string },
  ) {}

  async init(): Promise<void> {
    for (const m of await this.store.listMeta()) this.metas.set(m.gameId, m);
    await this.cleanup(this.deps.now());
    this.deps.log(`${this.metas.size} games found`);
  }

  private roomDeps(): RoomDeps {
    return {
      store: this.store,
      lobbyLifetimeMs: this.limits.lobbyDays * DAY,
      now: this.deps.now,
      log: this.deps.log,
      onBroken: (room) => {
        room.dispose();
        this.rooms.delete(room.gameId);
      },
    };
  }

  private newId(): string {
    for (;;) {
      let id = '';
      for (let i = 0; i < 8; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
      if (!this.metas.has(id)) return id;
    }
  }

  /** New game (lobby) with the creator in seat 0. */
  create(ip: string, name: string, options: NewGameOptions, turnSeconds: number, choice: SeatChoice):
    { room: GameRoom; key: SeatKey } | { error: Msg } {
    const now = this.deps.now();
    while (this.created.length && this.created[0].at < now - 3600_000) this.created.shift();
    if (this.created.filter((c) => c.ip === ip).length >= this.limits.maxGamesPerIpHour) return { error: message('server.tooManyGames') };
    if (this.metas.size >= this.limits.maxGames) return { error: message('server.full') };
    if (this.rooms.size >= this.limits.maxLoaded) return { error: message('server.busy') };
    this.created.push({ ip, at: now });
    const token = randomBytes(16).toString('hex');
    const gameId = this.newId();
    const meta: GameMeta = {
      metaVersion: 1, gameId, status: 'lobby', createdAt: now, lastActivity: now, appVersion: this.deps.appVersion,
      visualSeed: randomInt(1, 2 ** 31 - 1), options: { ...options, seed: GameRoom.newSeed() }, turnSeconds,
      seats: [{ name, tokenHash: hashToken(token), choice }], chat: [], summary: { turn: 0, waitingFor: [], names: [name] },
    };
    this.metas.set(gameId, meta);
    const room = new GameRoom(meta, null, this.roomDeps());
    this.rooms.set(gameId, room);
    void this.store.writeMeta(meta);
    this.deps.log(`Game ${gameId} created`);
    return { room, key: { gameId, seat: 0, token } };
  }

  /** Another seat in a lobby. */
  join(room: GameRoom, name: string): SeatKey | { error: Msg } {
    const why = room.canJoin();
    if (why) return { error: why };
    const token = randomBytes(16).toString('hex');
    room.meta.seats.push({ name, tokenHash: hashToken(token), choice: {} });
    void this.store.writeMeta(room.meta);
    return { gameId: room.gameId, seat: room.meta.seats.length - 1, token };
  }

  checkSeat(key: SeatKey): boolean {
    const meta = this.metas.get(key.gameId);
    if (!meta || this.lobbyExpired(meta)) return false;
    const seat = meta.seats[key.seat];
    return !!seat && !seat.resigned && tokenMatches(key.token, seat.tokenHash);
  }

  /** Get a room (load it from disk if needed); null = does not exist or cannot be loaded. */
  getRoom(gameId: string): Promise<GameRoom | null> {
    const meta = this.metas.get(gameId);
    if (!meta || this.lobbyExpired(meta)) return Promise.resolve(null);
    const loaded = this.rooms.get(gameId);
    if (loaded) return Promise.resolve(loaded);
    let p = this.loading.get(gameId);
    if (!p) {
      p = (async () => {
        if (this.rooms.size >= this.limits.maxLoaded) this.unloadIdle(true);
        const state = meta.status === 'lobby' ? null : await this.store.readState(gameId);
        if (meta.status !== 'lobby' && !state) {
          this.deps.log(`Save game of ${gameId} is missing or damaged`);
          return null;
        }
        const room = new GameRoom(meta, state, this.roomDeps());
        this.rooms.set(gameId, room);
        return room;
      })().finally(() => this.loading.delete(gameId));
      this.loading.set(gameId, p);
    }
    return p;
  }

  /** "My games": only games whose seat key matches; from the metadata, without loading save games. */
  summaries(keys: readonly SeatKey[]): GameSummary[] {
    const out: GameSummary[] = [];
    for (const k of keys.slice(0, 200)) {
      if (!this.checkSeat(k)) continue;
      const room = this.rooms.get(k.gameId);
      const m = room?.meta ?? this.metas.get(k.gameId)!;
      const session = room?.session;
      const waitingFor = session ? session.waitingFor() : (m.summary.waitingFor ?? []);
      const turn = session ? session.state.turn : m.summary.turn;
      const names = m.seats.map((x) => x.name);
      out.push({
        gameId: m.gameId, seat: k.seat, status: m.status, turn,
        yourTurn: m.status === 'running' && waitingFor.includes(k.seat),
        waitingFor: waitingFor.map((s) => names[s] ?? '?'),
        deadline: session ? session.deadline : (m.session?.deadline ?? 0),
        expiresAt: m.status === 'lobby' ? m.createdAt + this.limits.lobbyDays * DAY : 0,
        lastActivity: m.lastActivity, players: names,
      });
    }
    return out.sort((a, b) => Number(b.yourTurn) - Number(a.yourTurn) || b.lastActivity - a.lastActivity);
  }

  /** Periodically: expired turn times (including idle games), unloading, cleanup. */
  async tick(): Promise<void> {
    const now = this.deps.now();
    for (const room of this.rooms.values()) room.checkDeadline();
    for (const m of this.metas.values()) {
      if (this.rooms.has(m.gameId) || m.status !== 'running' || !m.session?.deadline || m.session.deadline > now) continue;
      const room = await this.getRoom(m.gameId);
      room?.checkDeadline();
    }
    this.unloadIdle(false);
    await this.cleanup(now);
  }

  /** Unload idle rooms (`force` = regardless of the idle time, when memory is full). */
  private unloadIdle(force: boolean): void {
    const now = this.deps.now();
    for (const room of [...this.rooms.values()]) {
      if (room.conns.size) continue;
      if (!force && now - room.idleSince < this.limits.idleUnloadMs) continue;
      room.dispose();
      void room.saveNow(false);
      this.rooms.delete(room.gameId);
    }
  }

  private async cleanup(now: number): Promise<void> {
    for (const m of [...this.metas.values()]) {
      if (m.status === 'lobby') {
        if (!this.lobbyExpired(m, now)) continue;
        this.rooms.get(m.gameId)?.expireLobby();
        this.rooms.delete(m.gameId);
        this.metas.delete(m.gameId);
        await this.store.remove(m.gameId);
        this.deps.log(`Lobby ${m.gameId} expired without being started`);
        continue;
      }
      const age = (now - m.lastActivity) / DAY;
      const limit = m.status === 'finished' ? this.limits.finishedDays : this.limits.inactiveDays;
      if (age < limit || this.rooms.get(m.gameId)?.conns.size) continue;
      this.rooms.get(m.gameId)?.dispose();
      this.rooms.delete(m.gameId);
      this.metas.delete(m.gameId);
      await this.store.remove(m.gameId);
      this.deps.log(`Game ${m.gameId} cleaned up (${Math.floor(age)} days without activity)`);
    }
  }

  private lobbyExpired(meta: GameMeta, now = this.deps.now()): boolean {
    return meta.status === 'lobby' && now >= meta.createdAt + this.limits.lobbyDays * DAY;
  }

  /** Shutdown: save everything. */
  async close(): Promise<void> {
    for (const room of this.rooms.values()) {
      room.dispose();
      await room.saveNow(false);
    }
    await this.store.flush();
  }
}
