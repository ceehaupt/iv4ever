// AI-only game with a fixed seed – runs unchanged in Node (reference) and in the browser.
import { createGame, endTurn } from '../src/sim/game';
import { stateHash } from '../src/sim/hash';
import { generateWorld } from '../src/sim/mapgen';

export const SIM_OPTIONS = { width: 64, height: 40, seed: 4242, players: 5 };
export const SIM_TURNS = 80;

/** Plays the game and returns the checksum after every tenth turn. */
export function simRun(): string[] {
  const s = createGame(generateWorld(SIM_OPTIONS), SIM_OPTIONS);
  const hashes: string[] = [];
  for (let t = 1; t <= SIM_TURNS; t++) {
    endTurn(s);
    if (t % 10 === 0) hashes.push(stateHash(s));
  }
  return hashes;
}
