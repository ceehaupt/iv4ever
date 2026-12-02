import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { GameSummary, NewGameOptions, SeatChoice, SeatKey } from '../src/protocol';
import { GameRoom, type RoomDeps } from './room';
import type { GameMeta, GameStore } from './store';

/** Alphabet der Spielkennungen: ohne leicht verwechselbare Zeichen (I, O, 0, 1). */
const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DAY = 24 * 3600 * 1000;

export interface RegistryLimits {
  /** Spiele insgesamt (auch ruhende). */
  maxGames: number;
  /** Gleichzeitig geladene Spiele. */
  maxLoaded: number;
  /** Neue Spiele je IP und Stunde. */
  maxGamesPerIpHour: number;
  /** Ruhende Spiele (ohne Verbindung) nach dieser Zeit aus dem Speicher nehmen. */
  idleUnloadMs: number;
  /** Aufräumen: nie gestartete Lobbys, beendete Spiele, Spiele ohne Aktivität (Tage). */
  lobbyDays: number;
  finishedDays: number;
  inactiveDays: number;
}

export const DEFAULT_LIMITS: RegistryLimits = {
  maxGames: 2000,
  maxLoaded: 200,
  maxGamesPerIpHour: 20,
  idleUnloadMs: 10 * 60 * 1000,
  lobbyDays: 14,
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
 * Alle Spiele des Servers: Verzeichnis (Metadaten aller Spiele) und die gerade geladenen Räume. Spiele werden beim
 * Öffnen geladen und nach einer Ruhezeit wieder entladen; Fristen ruhender Spiele prüft `tick`.
 */
export class GameRegistry {
  readonly metas = new Map<string, GameMeta>();
  readonly rooms = new Map<string, GameRoom>();
  private readonly loading = new Map<string, Promise<GameRoom | null>>();
  private readonly created: { ip: string; at: number }[] = [];

  constructor(
    private readonly store: GameStore,
    private readonly limits: RegistryLimits,
    private readonly deps: Omit<RoomDeps, 'store' | 'onBroken'> & { appVersion: string },
  ) {}

  async init(): Promise<void> {
    for (const m of await this.store.listMeta()) this.metas.set(m.gameId, m);
    this.deps.log(`${this.metas.size} Spiele gefunden`);
  }

  private roomDeps(): RoomDeps {
    return {
      store: this.store,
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

  /** Neues Spiel (Lobby) mit dem Ersteller auf Sitz 0. */
  create(ip: string, name: string, options: NewGameOptions, turnSeconds: number, choice: SeatChoice):
    { room: GameRoom; key: SeatKey } | { error: string } {
    const now = this.deps.now();
    while (this.created.length && this.created[0].at < now - 3600_000) this.created.shift();
    if (this.created.filter((c) => c.ip === ip).length >= this.limits.maxGamesPerIpHour) return { error: 'Zu viele neue Spiele – bitte später noch einmal' };
    if (this.metas.size >= this.limits.maxGames) return { error: 'Der Server ist voll – keine neuen Spiele möglich' };
    if (this.rooms.size >= this.limits.maxLoaded) return { error: 'Der Server ist ausgelastet – bitte später noch einmal' };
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
    this.deps.log(`Spiel ${gameId} angelegt`);
    return { room, key: { gameId, seat: 0, token } };
  }

  /** Weiterer Sitz in einer Lobby. */
  join(room: GameRoom, name: string): SeatKey | { error: string } {
    const why = room.canJoin();
    if (why) return { error: why };
    const token = randomBytes(16).toString('hex');
    room.meta.seats.push({ name, tokenHash: hashToken(token), choice: {} });
    void this.store.writeMeta(room.meta);
    return { gameId: room.gameId, seat: room.meta.seats.length - 1, token };
  }

  checkSeat(key: SeatKey): boolean {
    const seat = this.metas.get(key.gameId)?.seats[key.seat];
    return !!seat && !seat.resigned && tokenMatches(key.token, seat.tokenHash);
  }

  /** Raum holen (bei Bedarf vom Datenträger laden); null = gibt es nicht oder lässt sich nicht laden. */
  getRoom(gameId: string): Promise<GameRoom | null> {
    const loaded = this.rooms.get(gameId);
    if (loaded) return Promise.resolve(loaded);
    const meta = this.metas.get(gameId);
    if (!meta) return Promise.resolve(null);
    let p = this.loading.get(gameId);
    if (!p) {
      p = (async () => {
        if (this.rooms.size >= this.limits.maxLoaded) this.unloadIdle(true);
        const state = meta.status === 'lobby' ? null : await this.store.readState(gameId);
        if (meta.status !== 'lobby' && !state) {
          this.deps.log(`Spielstand von ${gameId} fehlt oder ist beschädigt`);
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

  /** „Meine Spiele“: nur Spiele, deren Sitzschlüssel stimmt; aus den Metadaten, ohne Spielstände zu laden. */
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
        lastActivity: m.lastActivity, players: names,
      });
    }
    return out.sort((a, b) => Number(b.yourTurn) - Number(a.yourTurn) || b.lastActivity - a.lastActivity);
  }

  /** Regelmäßig: abgelaufene Zugzeiten (auch ruhender Spiele), Entladen, Aufräumen. */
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

  /** Ruhende Räume entladen (`force` = unabhängig von der Ruhezeit, wenn der Speicher voll ist). */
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
      const age = (now - m.lastActivity) / DAY;
      const limit = m.status === 'lobby' ? this.limits.lobbyDays : m.status === 'finished' ? this.limits.finishedDays : this.limits.inactiveDays;
      if (age < limit || this.rooms.get(m.gameId)?.conns.size) continue;
      this.rooms.get(m.gameId)?.dispose();
      this.rooms.delete(m.gameId);
      this.metas.delete(m.gameId);
      await this.store.remove(m.gameId);
      this.deps.log(`Spiel ${m.gameId} aufgeräumt (${Math.floor(age)} Tage ohne Aktivität)`);
    }
  }

  /** Herunterfahren: alles speichern. */
  async close(): Promise<void> {
    for (const room of this.rooms.values()) {
      room.dispose();
      await room.saveNow(false);
    }
    await this.store.flush();
  }
}
