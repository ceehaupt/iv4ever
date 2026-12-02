import { describe, expect, it } from 'vitest';
import { createGame, CommandError } from '../sim/game';
import { generateWorld } from '../sim/mapgen';
import { GameSession } from './session';

const opts = { width: 48, height: 30, seed: 77, players: 4, humans: 2, mode: 'online' as const };

function session(): GameSession {
  return new GameSession(createGame(generateWorld(opts), opts), 'online');
}

describe('GameSession', () => {
  it('wertet die Runde erst aus, wenn alle Menschen fertig sind', () => {
    const ses = session();
    expect(ses.waitingFor()).toEqual([0, 1]);
    expect(ses.endTurn(0).kind).toBe('ended');
    expect(ses.state.turn).toBe(1);
    expect(ses.waitingFor()).toEqual([1]);
    const out = ses.endTurn(1);
    expect(out.kind).toBe('round');
    expect(ses.state.turn).toBe(2);
    expect(ses.ended.size).toBe(0);
  });

  it('„Runde beenden“ lässt sich zurücknehmen', () => {
    const ses = session();
    ses.endTurn(0);
    expect(ses.unendTurn(0)).toBe(true);
    expect(ses.waitingFor()).toEqual([0, 1]);
    expect(ses.endTurn(1).kind).toBe('ended');
    expect(ses.state.turn).toBe(1);
  });

  it('Übergabe des letzten Wartenden an die KI wertet die Runde aus', () => {
    const ses = session();
    ses.endTurn(0);
    const out = ses.handOver(1);
    expect(out.map((o) => o.kind)).toEqual(['seat', 'round']);
    expect(ses.state.players[1].human).toBe(false);
    expect(ses.state.turn).toBe(2);
    expect(ses.handBack(1).kind).toBe('seat');
    expect(ses.state.players[1].human).toBe(true);
  });

  it('Zeitablauf erzwingt die Auswertung', () => {
    const ses = session();
    expect(ses.forceEndRound().kind).toBe('round');
    expect(ses.state.turn).toBe(2);
  });

  it('ungültige Befehle werfen CommandError', () => {
    const ses = session();
    expect(() => ses.command(0, { type: 'found', unit: 999_999 })).toThrow(CommandError);
  });

  it('Metadaten lassen sich speichern und wiederherstellen', () => {
    const ses = session();
    ses.turnSeconds = 60;
    ses.deadline = 12345;
    ses.endTurn(1);
    const restored = new GameSession(ses.state, 'online', JSON.parse(JSON.stringify(ses.meta())));
    expect([...restored.ended]).toEqual([1]);
    expect(restored.turnSeconds).toBe(60);
    expect(restored.deadline).toBe(12345);
    expect(restored.waitingFor()).toEqual([0]);
  });
});
