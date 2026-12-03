import { isMsg } from '../i18n/msg';
import type { TurnEvent } from '../sim/city';
import { applyCommand, type Command, type CommandResult, endTurn, type GameState, handBackToHuman, handOverToAi } from '../sim/game';
import type { GameMode } from '../protocol';

/**
 * Turn flow of a game with several humans – shared by the worker (single player, hotseat) and the server.
 * Synchronous and without I/O: saving, timers and sending are up to the host.
 *
 * Humans move simultaneously within a turn; once all living humans have ended the turn, it is
 * processed (AI, economy, raiders … – `endTurn` in sim/game.ts).
 */

export type RoundResult = ReturnType<typeof endTurn>;

export type SessionOutcome =
  | { kind: 'command'; player: number; res: CommandResult }
  /** Player has ended the turn, others are still missing. */
  | { kind: 'ended'; player: number }
  /** Turn processed. */
  | { kind: 'round'; res: RoundResult }
  /** Seat handed to the AI or back to the human. */
  | { kind: 'seat'; player: number; ai: boolean };

/** What has to be saved beyond the game state file. */
export interface SessionMeta {
  ended: number[];
  lastRoundEvents: TurnEvent[];
  /** Turn time in seconds (0 = no limit). */
  turnSeconds: number;
  /** End of the turn time (ms since 1970, 0 = none). */
  deadline: number;
}

export class GameSession {
  readonly ended = new Set<number>();
  /** Events of the last turn processing (for the handoff in hotseat and "what happened" when rejoining). */
  lastRoundEvents: TurnEvent[] = [];
  turnSeconds = 0;
  deadline = 0;

  constructor(public state: GameState, public mode: GameMode, meta?: SessionMeta) {
    if (meta) {
      for (const p of meta.ended) this.ended.add(p);
      // Saved before messages were language-neutral (plain text): drop those.
      this.lastRoundEvents = (meta.lastRoundEvents ?? []).filter((ev) => isMsg(ev.msg));
      this.turnSeconds = meta.turnSeconds;
      this.deadline = meta.deadline;
    }
  }

  /** Human players (including eliminated ones). */
  humans(): number[] {
    return this.state.players.filter((p) => p.human).map((p) => p.id);
  }

  aliveHumans(): number[] {
    return this.state.players.filter((p) => p.human && p.alive).map((p) => p.id);
  }

  /** Living humans who have not ended the turn yet. */
  waitingFor(): number[] {
    return this.aliveHumans().filter((h) => !this.ended.has(h));
  }

  /** A player's command; throws `CommandError` for invalid commands (the state then stays unchanged). */
  command(player: number, cmd: Command): SessionOutcome {
    const res = applyCommand(this.state, player, cmd);
    this.record(res.events ?? []);
    return { kind: 'command', player, res };
  }

  /** Player ends the turn; once everyone is done, it is processed. */
  endTurn(player: number): SessionOutcome {
    this.ended.add(player);
    if (this.waitingFor().length > 0) return { kind: 'ended', player };
    return this.finishRound();
  }

  /** Take back "End turn" as long as the turn has not been processed yet. */
  unendTurn(player: number): boolean {
    return this.ended.delete(player);
  }

  /** Process the turn immediately (turn time expired). */
  forceEndRound(): SessionOutcome {
    return this.finishRound();
  }

  /**
   * Hand the seat to the AI. If all remaining humans have already ended the turn, it is processed right away
   * (then two results).
   */
  handOver(player: number): SessionOutcome[] {
    handOverToAi(this.state, player);
    this.ended.delete(player);
    const out: SessionOutcome[] = [{ kind: 'seat', player, ai: true }];
    if (this.waitingFor().length === 0) out.push(this.finishRound());
    return out;
  }

  handBack(player: number): SessionOutcome {
    handBackToHuman(this.state, player);
    return { kind: 'seat', player, ai: false };
  }

  meta(): SessionMeta {
    return { ended: [...this.ended], lastRoundEvents: this.lastRoundEvents, turnSeconds: this.turnSeconds, deadline: this.deadline };
  }

  private finishRound(): SessionOutcome {
    const res = endTurn(this.state);
    this.record(res.events);
    this.ended.clear();
    this.lastRoundEvents = res.events;
    return { kind: 'round', res };
  }

  private record(events: TurnEvent[]): void {
    for (const event of events) this.state.history.push({ ...event, turn: this.state.turn });
  }
}
