import { isMajor } from '../src/sim/players';
import { type Msg, msg as message } from '../src/i18n/msg';
import { randomInt } from 'node:crypto';
import type { ChatLine, ClientMsg, GameView, LobbyView, SeatInfo, ServerMsg, SessionInfo, ViewReason } from '../src/protocol';
import { CommandError, createGame, type GameState } from '../src/sim/game';
import { generateWorld } from '../src/sim/mapgen';
import { GameSession, type RoundResult } from '../src/host/session';
import { buildView, filterOutcome, maskedMap, type Outcome, publicOptions } from '../src/host/view';
import { diffView } from '../src/net/viewDelta';
import { MAP_SIZES } from '../src/sim/mapSizes';
import type { GameMeta, GameStore } from './store';
import { validAction, validName, validOptions, validSeatChoice, validTurnSeconds } from './validate';

/** A connection from a room's point of view (the transport takes care of the WebSocket). */
export interface Conn {
  readonly id: number;
  send(msg: ServerMsg): void;
  /** Seat in the current room (-1 = none). */
  seat: number;
  room: GameRoom | null;
  /** Last view sent – basis for the next difference. */
  lastView: GameView | null;
}

export interface RoomDeps {
  store: GameStore;
  lobbyLifetimeMs: number;
  now(): number;
  log(text: string): void;
  /** Internal error: discard the room, reload it from the last saved state when next opened. */
  onBroken(room: GameRoom): void;
}

/** After commands, wait at most this long before saving (quiet time, latest). */
const SAVE_QUIET_MS = 3000;
const SAVE_MAX_MS = 15_000;
const CHAT_KEEP = 100;
const CHAT_MAX = 300;

/**
 * One server game: lobby (seats, civilizations, settings) or a running game. Receives the seats' messages,
 * executes them on the authoritative simulation and sends each seat only its own view.
 */
export class GameRoom {
  readonly conns = new Set<Conn>();
  session: GameSession | null = null;
  /** Last connection closed (for unloading idle games). */
  idleSince: number;
  private deadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirtySince = 0;
  private broken = false;

  constructor(public meta: GameMeta, state: GameState | null, private readonly deps: RoomDeps) {
    if (state) this.session = new GameSession(state, 'online', meta.session);
    this.idleSince = deps.now();
    this.armDeadline();
  }

  get gameId(): string {
    return this.meta.gameId;
  }

  get lobbyExpiresAt(): number { return this.meta.createdAt + this.deps.lobbyLifetimeMs; }

  /** Close an expired lobby before its registry entry and stored files are removed. */
  expireLobby(): void {
    this.broken = true;
    this.dispose();
    for (const c of this.conns) {
      c.send({ t: 'closed', reason: message('server.lobbyExpired') });
      c.room = null;
      c.seat = -1;
      c.lastView = null;
    }
    this.conns.clear();
  }

  // --- Seats ---------------------------------------------------------------------------------------------------

  /** Maximum number of seats: civilizations on this map size. */
  private maxSeats(): number {
    return MAP_SIZES.find((s) => s.width === this.meta.options.width && s.height === this.meta.options.height)?.players ?? 2;
  }

  canJoin(): Msg | null {
    if (this.meta.status !== 'lobby') return message('server.joinRunning');
    if (this.deps.now() >= this.lobbyExpiresAt) return message('server.lobbyExpired');
    if (this.meta.seats.length >= this.maxSeats()) return message('server.seatsTaken');
    return null;
  }

  private seatConnected(seat: number): boolean {
    for (const c of this.conns) if (c.seat === seat) return true;
    return false;
  }

  private seatInfos(): SeatInfo[] {
    const s = this.session;
    return this.meta.seats.map((x, seat) => ({
      seat,
      name: x.name,
      connected: this.seatConnected(seat),
      choice: x.choice,
      ...(s ? { ended: s.ended.has(seat), ai: !s.state.players[seat]?.human } : {}),
    }));
  }

  /** Bind a connection to a seat and supply it with the current state. */
  attach(conn: Conn, seat: number): void {
    conn.room = this;
    conn.seat = seat;
    conn.lastView = null;
    this.conns.add(conn);
    this.touch();
    const s = this.session;
    if (!s) {
      this.broadcastLobby();
      conn.send({ t: 'chatLog', lines: this.meta.chat });
      return;
    }
    // Handed to the AI by the creator – whoever comes back plays again themselves.
    const stored = this.meta.seats[seat];
    if (stored?.handedOver && !stored.resigned) {
      s.handBack(seat);
      stored.handedOver = false;
      this.broadcastViews({}, 'update');
      this.saveSoon();
    }
    this.sendGame(conn);
    this.broadcastSession();
  }

  detach(conn: Conn): void {
    if (!this.conns.delete(conn)) return;
    conn.room = null;
    conn.seat = -1;
    conn.lastView = null;
    if (!this.conns.size) this.idleSince = this.deps.now();
    if (this.session) this.broadcastSession();
    else this.broadcastLobby();
  }

  private sendGame(conn: Conn): void {
    const s = this.session!;
    const seat = conn.seat;
    conn.send({ t: 'map', map: maskedMap(s.state, seat, this.meta.visualSeed), options: publicOptions(s.state.options, true) });
    this.sendView(conn, s.ended.has(seat) ? 'waiting' : 'load', { events: s.lastRoundEvents });
    conn.send({ t: 'chatLog', lines: this.meta.chat });
  }

  // --- Messages --------------------------------------------------------------------------------------------------

  handle(conn: Conn, msg: ClientMsg): void {
    if (this.broken) return;
    if (this.meta.status === 'lobby' && this.deps.now() >= this.lobbyExpiresAt) {
      conn.send({ t: 'error', code: 'state', msg: message('server.lobbyExpired') });
      return;
    }
    try {
      this.dispatch(conn, msg);
    } catch (e) {
      this.fail(e);
    }
  }

  private dispatch(conn: Conn, msg: ClientMsg): void {
    const error = (m: Msg, code: 'invalid' | 'state' = 'invalid') => conn.send({ t: 'error', code, msg: m });
    switch (msg.t) {
      case 'seat': {
        if (this.meta.status !== 'lobby') return error(message('server.onlyBeforeStart'), 'state');
        const choice = validSeatChoice(msg.choice);
        const name = msg.name === undefined ? this.meta.seats[conn.seat].name : validName(msg.name);
        if (!choice || !name) return error(message('server.invalidInput'));
        const taken = this.meta.seats.some((x, i) => i !== conn.seat &&
          ((choice.leader !== undefined && x.choice.leader === choice.leader) || (choice.color !== undefined && x.choice.color === choice.color)));
        if (taken) return error(message('server.choiceTaken'));
        this.meta.seats[conn.seat] = { ...this.meta.seats[conn.seat], name, choice };
        this.saveMeta();
        this.broadcastLobby();
        return;
      }
      case 'settings': {
        if (this.meta.status !== 'lobby') return error(message('server.onlyBeforeStart'), 'state');
        if (conn.seat !== 0) return error(message('server.creatorSettings'), 'state');
        const options = validOptions(msg.options);
        const turnSeconds = validTurnSeconds(msg.turnSeconds);
        if (!options || turnSeconds === null) return error(message('server.invalidSettings'));
        if (options.players < this.meta.seats.length) return error(message('server.fewerCivs'));
        this.meta.options = { ...options, seed: this.meta.options.seed };
        this.meta.turnSeconds = turnSeconds;
        this.saveMeta();
        this.broadcastLobby();
        return;
      }
      case 'start':
        if (this.meta.status !== 'lobby') return error(message('server.running'), 'state');
        if (conn.seat !== 0) return error(message('server.creatorStarts'), 'state');
        this.start();
        return;
      case 'act':
        this.act(conn, msg.action);
        return;
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX) : '';
        if (!text) return;
        const line: ChatLine = { seat: conn.seat, name: this.meta.seats[conn.seat]?.name ?? '?', text, at: this.deps.now() };
        this.meta.chat = [...this.meta.chat, line].slice(-CHAT_KEEP);
        for (const c of this.conns) c.send({ t: 'chat', line });
        this.saveMeta();
        return;
      }
      case 'resign': {
        const s = this.session;
        if (!s) return error(message('server.notStarted'), 'state');
        this.meta.seats[conn.seat].resigned = true;
        const seat = conn.seat;
        for (const c of [...this.conns]) {
          if (c.seat !== seat) continue;
          c.send({ t: 'closed', reason: message('server.resigned') });
          this.detach(c);
        }
        this.seatToAi(seat);
        return;
      }
      case 'handOver': {
        const s = this.session;
        if (!s) return error(message('server.notStarted'), 'state');
        if (conn.seat !== 0) return error(message('server.creatorHandsOver'), 'state');
        const seat = msg.seat;
        const stored = Number.isInteger(seat) ? this.meta.seats[seat] : undefined;
        if (!stored || seat === 0 || this.seatConnected(seat) || !s.state.players[seat]?.human) {
          return error(message('server.handOverAbsent'), 'state');
        }
        stored.handedOver = true;
        this.seatToAi(seat);
        return;
      }
      default:
        error(message('server.unknownMessage'));
    }
  }

  private seatToAi(seat: number): void {
    const s = this.session!;
    if (!s.state.players[seat]?.human) return;
    const out = s.handOver(seat);
    const round = out.find((o) => o.kind === 'round');
    if (round?.kind === 'round') this.afterRound(round.res);
    else {
      this.broadcastViews({}, 'update');
      this.broadcastSession();
      this.saveSoon();
    }
  }

  private start(): void {
    const seats = this.meta.seats;
    const options = {
      ...this.meta.options,
      players: Math.max(this.meta.options.players, seats.length),
      mode: 'online' as const,
      humans: seats.length,
      seats: seats.map((x) => ({ ...x.choice, user: x.name })),
    };
    const state = createGame(generateWorld(options), options);
    const s = new GameSession(state, 'online');
    s.turnSeconds = this.meta.turnSeconds;
    this.session = s;
    this.meta.status = 'running';
    this.meta.options = options;
    this.newRoundDeadline();
    this.deps.log(`Game ${this.gameId} started (${seats.length} humans, ${options.width}×${options.height})`);
    for (const c of this.conns) this.sendGame(c);
    this.broadcastSession();
    this.saveNow(false);
  }

  private act(conn: Conn, raw: unknown): void {
    const s = this.session;
    if (!s) return conn.send({ t: 'error', code: 'state', msg: message('server.notStarted') });
    const seat = conn.seat;
    const map = s.state.map;
    const action = validAction(raw, map.width * map.height, s.state.players.length);
    if (!action) return conn.send({ t: 'error', code: 'invalid', msg: message('server.invalidAction') });
    if (!s.state.players[seat]?.human) return conn.send({ t: 'notice', msg: message('server.aiLeads'), level: 'error' });
    this.touch();
    if (action.type === 'command') {
      if (s.ended.has(seat)) return conn.send({ t: 'notice', msg: message('server.turnEnded'), level: 'error' });
      let res;
      try {
        res = s.command(seat, action.command);
      } catch (e) {
        if (e instanceof CommandError) return conn.send({ t: 'notice', msg: e.msg, level: 'error' });
        throw e;
      }
      if (res.kind !== 'command') return;
      const r = res.res;
      this.broadcastViews({ moves: r.moves, events: r.events ?? [], combats: r.combats ?? [] }, 'update', seat, r.foundedCity);
      this.saveSoon();
      return;
    }
    if (action.type === 'unendTurn') {
      if (s.unendTurn(seat)) {
        this.broadcastViews({}, 'update');
        this.broadcastSession();
      }
      return;
    }
    const out = s.endTurn(seat);
    if (out.kind === 'round') {
      this.afterRound(out.res);
      return;
    }
    for (const c of this.conns) if (c.seat === seat) this.sendView(c, 'waiting', {});
    this.broadcastViews({}, 'update', seat, undefined, true);
    this.broadcastSession();
    this.saveMeta();
  }

  /** Turn processed: new turn time, views to everyone, save immediately (with fallback state). */
  private afterRound(res: RoundResult): void {
    const s = this.session!;
    this.newRoundDeadline();
    if (s.state.winner) this.meta.status = 'finished';
    this.broadcastViews({ moves: res.moves, events: res.events, combats: res.combats }, 'turn');
    this.broadcastSession();
    this.saveNow(true);
  }

  // --- Turn time -----------------------------------------------------------------------------------------------

  private newRoundDeadline(): void {
    const s = this.session!;
    s.deadline = s.turnSeconds > 0 ? this.deps.now() + s.turnSeconds * 1000 : 0;
    this.armDeadline();
  }

  private armDeadline(): void {
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.deadlineTimer = null;
    const s = this.session;
    if (!s || !s.deadline || this.meta.status !== 'running') return;
    // setTimeout handles at most ~24 days; the registry checks longer deadlines periodically (checkDeadline).
    const ms = Math.min(2 ** 31 - 1, Math.max(0, s.deadline - this.deps.now()));
    this.deadlineTimer = setTimeout(() => this.checkDeadline(), ms);
    this.deadlineTimer.unref?.();
  }

  /** Turn time expired → end the turn for everyone still moving. */
  checkDeadline(): void {
    const s = this.session;
    if (this.broken || !s || !s.deadline || this.meta.status !== 'running') return;
    if (this.deps.now() < s.deadline) {
      this.armDeadline();
      return;
    }
    try {
      const out = s.forceEndRound();
      if (out.kind === 'round') this.afterRound(out.res);
    } catch (e) {
      this.fail(e);
    }
  }

  // --- Sending -------------------------------------------------------------------------------------------------

  private viewContext() {
    const s = this.session!;
    return { mode: 'online' as const, humans: s.humans(), waitingFor: s.waitingFor() };
  }

  private sendView(conn: Conn, reason: ViewReason, outcome: Partial<Outcome>, foundedCity?: number): void {
    const s = this.session!;
    const view = buildView(s.state, conn.seat, this.viewContext());
    const o = filterOutcome(s.state, conn.seat, outcome);
    const base = { t: 'view' as const, moves: o.moves, events: o.events, combats: o.combats, reason, foundedCity };
    conn.send(conn.lastView ? { ...base, delta: diffView(conn.lastView, view) } : { ...base, full: view });
    conn.lastView = view;
  }

  /**
   * Send every seat its new view. `actor` gets its command as 'command' (with foundedCity), the others
   * `reason`; `skipActor` = the actor has already been supplied.
   */
  private broadcastViews(outcome: Partial<Outcome>, reason: ViewReason, actor = -1, foundedCity?: number, skipActor = false): void {
    for (const c of this.conns) {
      if (c.seat === actor) {
        if (!skipActor) this.sendView(c, 'command', outcome, foundedCity);
      } else this.sendView(c, reason, outcome);
    }
  }

  private broadcastSession(): void {
    const s = this.session;
    if (!s) return;
    const seats = this.seatInfos();
    for (const c of this.conns) {
      const info: SessionInfo = { gameId: this.gameId, seat: c.seat, creator: c.seat === 0, turnSeconds: s.turnSeconds, deadline: s.deadline, seats };
      c.send({ t: 'session', info });
    }
  }

  private broadcastLobby(): void {
    const seats = this.seatInfos();
    const options = publicOptions(this.meta.options, true);
    for (const c of this.conns) {
      const lobby: LobbyView = { gameId: this.gameId, expiresAt: this.lobbyExpiresAt, seat: c.seat, creator: c.seat === 0, options, turnSeconds: this.meta.turnSeconds, seats };
      c.send({ t: 'lobby', lobby });
    }
  }

  // --- Saving --------------------------------------------------------------------------------------------------

  private touch(): void {
    this.meta.lastActivity = this.deps.now();
  }

  private updateSummary(): void {
    const s = this.session;
    if (s) {
      this.meta.session = s.meta();
      this.meta.summary = { turn: s.state.turn, waitingFor: s.waitingFor(), names: s.state.players.filter((p) => isMajor(p)).map((p) => p.name) };
    } else {
      this.meta.summary = { turn: 0, waitingFor: [], names: this.meta.seats.map((x) => x.name) };
    }
  }

  private saveMeta(): void {
    this.updateSummary();
    void this.deps.store.writeMeta(this.meta).catch((e) => this.deps.log(`Saving failed (${this.gameId}): ${String(e)}`));
  }

  /** After commands: save batched (after a quiet time, at the latest after SAVE_MAX_MS). */
  private saveSoon(): void {
    const now = this.deps.now();
    if (!this.dirtySince) this.dirtySince = now;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_QUIET_MS, this.dirtySince + SAVE_MAX_MS - now));
    this.saveTimer = setTimeout(() => this.saveNow(false), wait);
    this.saveTimer.unref?.();
  }

  /** Save immediately; `rotate` = keep the previous state as a fallback (end of turn). */
  saveNow(rotate: boolean): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirtySince = 0;
    this.updateSummary();
    const s = this.session;
    const jobs = [this.deps.store.writeMeta(this.meta)];
    if (s && !this.broken) jobs.unshift(this.deps.store.writeState(this.gameId, s.state, rotate));
    return Promise.all(jobs).then(() => undefined, (e) => this.deps.log(`Saving failed (${this.gameId}): ${String(e)}`));
  }

  /** Unsaved changes? (before unloading) */
  get dirty(): boolean {
    return this.dirtySince > 0;
  }

  /** Unexpected error in the simulation: discard the state (do not save), write a report, close the room. */
  private fail(e: unknown): void {
    this.broken = true;
    this.deps.log(`Internal error in game ${this.gameId}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    void this.deps.store.writeCrash(this.gameId, this.session?.state ?? null, e);
    this.dispose();
    for (const c of [...this.conns]) {
      c.send({ t: 'closed', reason: message('server.internalError') });
      this.conns.delete(c);
      c.room = null;
      c.seat = -1;
      c.lastView = null;
    }
    this.deps.onBroken(this);
  }

  /** Stop the timers (unloading, shutdown). */
  dispose(): void {
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.deadlineTimer = null;
    this.saveTimer = null;
  }

  /** New world seed for a server game (secret, never sent to browsers). */
  static newSeed(): number {
    return randomInt(1, 2 ** 31 - 1);
  }
}
