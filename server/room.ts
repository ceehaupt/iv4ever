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

/** Eine Verbindung aus Sicht eines Raums (Transport kümmert sich um das WebSocket). */
export interface Conn {
  readonly id: number;
  send(msg: ServerMsg): void;
  /** Sitz im aktuellen Raum (-1 = keiner). */
  seat: number;
  room: GameRoom | null;
  /** Zuletzt geschickte Sicht – Grundlage für den nächsten Unterschied. */
  lastView: GameView | null;
}

export interface RoomDeps {
  store: GameStore;
  now(): number;
  log(text: string): void;
  /** Interner Fehler: Raum verwerfen, beim nächsten Öffnen vom letzten gespeicherten Stand neu laden. */
  onBroken(room: GameRoom): void;
}

/** Nach Befehlen höchstens so lange warten, bis gespeichert wird (Ruhe bzw. spätestens). */
const SAVE_QUIET_MS = 3000;
const SAVE_MAX_MS = 15_000;
const CHAT_KEEP = 100;
const CHAT_MAX = 300;

/**
 * Ein Server-Spiel: Lobby (Sitze, Völker, Einstellungen) oder laufende Partie. Nimmt Nachrichten der Sitze entgegen,
 * führt sie auf der maßgeblichen Simulation aus und schickt jedem Sitz nur seine Sicht.
 */
export class GameRoom {
  readonly conns = new Set<Conn>();
  session: GameSession | null = null;
  /** Letzte Verbindung getrennt (für das Entladen ruhender Spiele). */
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

  // --- Sitze ---------------------------------------------------------------------------------------------------

  /** Höchstzahl Sitze: Völker auf dieser Kartengröße. */
  private maxSeats(): number {
    return MAP_SIZES.find((s) => s.width === this.meta.options.width && s.height === this.meta.options.height)?.players ?? 2;
  }

  canJoin(): string | null {
    if (this.meta.status !== 'lobby') return 'Das Spiel läuft schon – Beitreten nur vor dem Start';
    if (this.meta.seats.length >= this.maxSeats()) return 'Alle Plätze sind besetzt';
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

  /** Verbindung an einen Sitz binden und mit dem aktuellen Stand versorgen. */
  attach(conn: Conn, seat: number): void {
    conn.room = this;
    conn.seat = seat;
    conn.lastView = null;
    this.conns.add(conn);
    this.touch();
    const s = this.session;
    if (!s) {
      this.broadcastLobby();
      return;
    }
    // Vom Ersteller der KI übergeben – wer zurückkommt, spielt wieder selbst.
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

  // --- Nachrichten -----------------------------------------------------------------------------------------------

  handle(conn: Conn, msg: ClientMsg): void {
    if (this.broken) return;
    try {
      this.dispatch(conn, msg);
    } catch (e) {
      this.fail(e);
    }
  }

  private dispatch(conn: Conn, msg: ClientMsg): void {
    const error = (text: string, code: 'invalid' | 'state' = 'invalid') => conn.send({ t: 'error', code, text });
    switch (msg.t) {
      case 'seat': {
        if (this.meta.status !== 'lobby') return error('Nur vor dem Start', 'state');
        const choice = validSeatChoice(msg.choice);
        const name = msg.name === undefined ? this.meta.seats[conn.seat].name : validName(msg.name);
        if (!choice || !name) return error('Ungültige Angaben');
        const taken = this.meta.seats.some((x, i) => i !== conn.seat &&
          ((choice.leader !== undefined && x.choice.leader === choice.leader) || (choice.color !== undefined && x.choice.color === choice.color)));
        if (taken) return error('Volk oder Farbe hat schon ein anderer Spieler gewählt');
        this.meta.seats[conn.seat] = { ...this.meta.seats[conn.seat], name, choice };
        this.saveMeta();
        this.broadcastLobby();
        return;
      }
      case 'settings': {
        if (this.meta.status !== 'lobby') return error('Nur vor dem Start', 'state');
        if (conn.seat !== 0) return error('Nur der Ersteller ändert die Einstellungen', 'state');
        const options = validOptions(msg.options);
        const turnSeconds = validTurnSeconds(msg.turnSeconds);
        if (!options || turnSeconds === null) return error('Ungültige Einstellungen');
        if (options.players < this.meta.seats.length) return error('Weniger Völker als Spieler');
        this.meta.options = { ...options, seed: this.meta.options.seed };
        this.meta.turnSeconds = turnSeconds;
        this.saveMeta();
        this.broadcastLobby();
        return;
      }
      case 'start':
        if (this.meta.status !== 'lobby') return error('Das Spiel läuft schon', 'state');
        if (conn.seat !== 0) return error('Nur der Ersteller startet das Spiel', 'state');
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
        if (!s) return error('Das Spiel läuft noch nicht', 'state');
        this.meta.seats[conn.seat].resigned = true;
        const seat = conn.seat;
        for (const c of [...this.conns]) {
          if (c.seat !== seat) continue;
          c.send({ t: 'closed', reason: 'Du hast aufgegeben – die KI führt dein Volk weiter.' });
          this.detach(c);
        }
        this.seatToAi(seat);
        return;
      }
      case 'handOver': {
        const s = this.session;
        if (!s) return error('Das Spiel läuft noch nicht', 'state');
        if (conn.seat !== 0) return error('Nur der Ersteller kann Plätze übergeben', 'state');
        const seat = msg.seat;
        const stored = Number.isInteger(seat) ? this.meta.seats[seat] : undefined;
        if (!stored || seat === 0 || this.seatConnected(seat) || !s.state.players[seat]?.human) {
          return error('Nur Plätze abwesender Mitspieler lassen sich übergeben', 'state');
        }
        stored.handedOver = true;
        this.seatToAi(seat);
        return;
      }
      default:
        error('Unbekannte Nachricht');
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
    this.deps.log(`Spiel ${this.gameId} gestartet (${seats.length} Menschen, ${options.width}×${options.height})`);
    for (const c of this.conns) this.sendGame(c);
    this.broadcastSession();
    this.saveNow(false);
  }

  private act(conn: Conn, raw: unknown): void {
    const s = this.session;
    if (!s) return conn.send({ t: 'error', code: 'state', text: 'Das Spiel läuft noch nicht' });
    const seat = conn.seat;
    const map = s.state.map;
    const action = validAction(raw, map.width * map.height, s.state.players.length);
    if (!action) return conn.send({ t: 'error', code: 'invalid', text: 'Ungültige Aktion' });
    if (!s.state.players[seat]?.human) return conn.send({ t: 'notice', text: 'Dein Volk wird von der KI geführt', level: 'error' });
    this.touch();
    if (action.type === 'command') {
      if (s.ended.has(seat)) return conn.send({ t: 'notice', text: 'Runde schon beendet – erst zurücknehmen', level: 'error' });
      let res;
      try {
        res = s.command(seat, action.command);
      } catch (e) {
        if (e instanceof CommandError) return conn.send({ t: 'notice', text: e.message, level: 'error' });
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

  /** Runde ausgewertet: neue Zugzeit, Sichten an alle, sofort speichern (mit Rückfallstand). */
  private afterRound(res: RoundResult): void {
    const s = this.session!;
    this.newRoundDeadline();
    if (s.state.winner) this.meta.status = 'finished';
    this.broadcastViews({ moves: res.moves, events: res.events, combats: res.combats }, 'turn');
    this.broadcastSession();
    this.saveNow(true);
  }

  // --- Zugzeit -----------------------------------------------------------------------------------------------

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
    // setTimeout verträgt höchstens ~24 Tage; längere Fristen prüft die Registry regelmäßig (checkDeadline).
    const ms = Math.min(2 ** 31 - 1, Math.max(0, s.deadline - this.deps.now()));
    this.deadlineTimer = setTimeout(() => this.checkDeadline(), ms);
    this.deadlineTimer.unref?.();
  }

  /** Zugzeit abgelaufen → Runde für alle beenden, die noch ziehen. */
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

  // --- Versand -------------------------------------------------------------------------------------------------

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
   * Allen Sitzen ihre neue Sicht schicken. `actor` bekommt seinen Befehl als 'command' (mit foundedCity), die anderen
   * `reason`; `skipActor` = der Handelnde ist schon versorgt.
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
      const lobby: LobbyView = { gameId: this.gameId, seat: c.seat, creator: c.seat === 0, options, turnSeconds: this.meta.turnSeconds, seats };
      c.send({ t: 'lobby', lobby });
    }
  }

  // --- Speichern -----------------------------------------------------------------------------------------------

  private touch(): void {
    this.meta.lastActivity = this.deps.now();
  }

  private updateSummary(): void {
    const s = this.session;
    if (s) {
      this.meta.session = s.meta();
      this.meta.summary = { turn: s.state.turn, waitingFor: s.waitingFor(), names: s.state.players.filter((p) => !p.barbarian).map((p) => p.name) };
    } else {
      this.meta.summary = { turn: 0, waitingFor: [], names: this.meta.seats.map((x) => x.name) };
    }
  }

  private saveMeta(): void {
    this.updateSummary();
    void this.deps.store.writeMeta(this.meta).catch((e) => this.deps.log(`Speichern fehlgeschlagen (${this.gameId}): ${String(e)}`));
  }

  /** Nach Befehlen: gebündelt speichern (nach Ruhe, spätestens nach SAVE_MAX_MS). */
  private saveSoon(): void {
    const now = this.deps.now();
    if (!this.dirtySince) this.dirtySince = now;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_QUIET_MS, this.dirtySince + SAVE_MAX_MS - now));
    this.saveTimer = setTimeout(() => this.saveNow(false), wait);
    this.saveTimer.unref?.();
  }

  /** Sofort speichern; `rotate` = bisherigen Stand als Rückfall behalten (Rundenende). */
  saveNow(rotate: boolean): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirtySince = 0;
    this.updateSummary();
    const s = this.session;
    const jobs = [this.deps.store.writeMeta(this.meta)];
    if (s && !this.broken) jobs.unshift(this.deps.store.writeState(this.gameId, s.state, rotate));
    return Promise.all(jobs).then(() => undefined, (e) => this.deps.log(`Speichern fehlgeschlagen (${this.gameId}): ${String(e)}`));
  }

  /** Ungespeicherte Änderungen? (vor dem Entladen) */
  get dirty(): boolean {
    return this.dirtySince > 0;
  }

  /** Unerwarteter Fehler in der Simulation: Stand verwerfen (nicht speichern), Bericht schreiben, Raum schließen. */
  private fail(e: unknown): void {
    this.broken = true;
    this.deps.log(`Interner Fehler in Spiel ${this.gameId}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    void this.deps.store.writeCrash(this.gameId, this.session?.state ?? null, e);
    this.dispose();
    for (const c of [...this.conns]) {
      c.send({ t: 'closed', reason: 'Interner Fehler – das Spiel wurde auf den letzten gespeicherten Stand zurückgesetzt. Bitte erneut öffnen.' });
      this.conns.delete(c);
      c.room = null;
      c.seat = -1;
      c.lastView = null;
    }
    this.deps.onBroken(this);
  }

  /** Zeitgeber anhalten (Entladen, Herunterfahren). */
  dispose(): void {
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.deadlineTimer = null;
    this.saveTimer = null;
  }

  /** Neuer Weltseed für ein Server-Spiel (geheim, nie an Browser). */
  static newSeed(): number {
    return randomInt(1, 2 ** 31 - 1);
  }
}
