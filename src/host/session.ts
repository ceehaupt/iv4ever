import type { TurnEvent } from '../sim/city';
import { applyCommand, type Command, type CommandResult, endTurn, type GameState, handBackToHuman, handOverToAi } from '../sim/game';
import type { GameMode } from '../protocol';

/**
 * Rundenablauf eines Spiels mit mehreren Menschen – gemeinsam für den Worker (Einzelspiel, Hotseat) und den Server.
 * Synchron und ohne Ein-/Ausgabe: Speichern, Zeitgeber und Versand übernimmt der Gastgeber.
 *
 * Menschen ziehen innerhalb einer Runde gleichzeitig; haben alle lebenden Menschen die Runde beendet, wird sie
 * ausgewertet (KI, Wirtschaft, Plünderer … – `endTurn` in sim/game.ts).
 */

export type RoundResult = ReturnType<typeof endTurn>;

export type SessionOutcome =
  | { kind: 'command'; player: number; res: CommandResult }
  /** Spieler hat die Runde beendet, andere fehlen noch. */
  | { kind: 'ended'; player: number }
  /** Runde ausgewertet. */
  | { kind: 'round'; res: RoundResult }
  /** Platz an die KI übergeben bzw. zurück an den Menschen. */
  | { kind: 'seat'; player: number; ai: boolean };

/** Was über die Spielzustandsdatei hinaus gespeichert werden muss. */
export interface SessionMeta {
  ended: number[];
  lastRoundEvents: TurnEvent[];
  /** Zugzeit in Sekunden (0 = keine Begrenzung). */
  turnSeconds: number;
  /** Ende der Zugzeit (ms seit 1970, 0 = keines). */
  deadline: number;
}

export class GameSession {
  readonly ended = new Set<number>();
  /** Ereignisse der letzten Rundenauswertung (für Übergabe im Hotseat und „Was geschah“ beim Wiedereinstieg). */
  lastRoundEvents: TurnEvent[] = [];
  turnSeconds = 0;
  deadline = 0;

  constructor(public state: GameState, public mode: GameMode, meta?: SessionMeta) {
    if (meta) {
      for (const p of meta.ended) this.ended.add(p);
      this.lastRoundEvents = meta.lastRoundEvents;
      this.turnSeconds = meta.turnSeconds;
      this.deadline = meta.deadline;
    }
  }

  /** Menschliche Spieler (auch ausgeschiedene). */
  humans(): number[] {
    return this.state.players.filter((p) => p.human).map((p) => p.id);
  }

  aliveHumans(): number[] {
    return this.state.players.filter((p) => p.human && p.alive).map((p) => p.id);
  }

  /** Lebende Menschen, die die Runde noch nicht beendet haben. */
  waitingFor(): number[] {
    return this.aliveHumans().filter((h) => !this.ended.has(h));
  }

  /** Befehl eines Spielers; wirft `CommandError` bei ungültigen Befehlen (Zustand bleibt dann unverändert). */
  command(player: number, cmd: Command): SessionOutcome {
    return { kind: 'command', player, res: applyCommand(this.state, player, cmd) };
  }

  /** Spieler beendet die Runde; sind alle fertig, wird sie ausgewertet. */
  endTurn(player: number): SessionOutcome {
    this.ended.add(player);
    if (this.waitingFor().length > 0) return { kind: 'ended', player };
    return this.finishRound();
  }

  /** „Runde beenden“ zurücknehmen, solange die Runde noch nicht ausgewertet ist. */
  unendTurn(player: number): boolean {
    return this.ended.delete(player);
  }

  /** Runde sofort auswerten (Zugzeit abgelaufen). */
  forceEndRound(): SessionOutcome {
    return this.finishRound();
  }

  /**
   * Platz an die KI übergeben. Haben alle übrigen Menschen die Runde schon beendet, wird sie gleich ausgewertet
   * (dann zwei Ergebnisse).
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
    this.ended.clear();
    this.lastRoundEvents = res.events;
    return { kind: 'round', res };
  }
}
