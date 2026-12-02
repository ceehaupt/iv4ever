import { describe, expect, it } from 'vitest';
import { createGame, endTurn } from './game';
import { generateWorld } from './mapgen';

// Performance budgets from docs/ROADMAP.md. Limits with headroom for slower CI machines (factor ~3).
const HUGE = { width: 140, height: 88, players: 8, seed: 31337, humans: 0 };

describe('performance', () => {
  it('map generation "Huge" stays within budget (target < 200 ms)', () => {
    generateWorld({ ...HUGE, seed: 1 }); // warm-up (JIT)
    const t0 = performance.now();
    generateWorld(HUGE);
    expect(performance.now() - t0).toBeLessThan(600);
  });

  it('AI turn with 8 civilizations on "Huge" stays within budget into the late game (target < 1 s)', () => {
    const s = createGame(generateWorld(HUGE), HUGE);
    let worst = 0;
    let total = 0;
    let played = 0; // The game may end before turn 220 – average only over turns played.
    for (let t = 0; t < 220 && !s.winner; t++) {
      const t0 = performance.now();
      endTurn(s);
      const dt = performance.now() - t0;
      total += dt;
      played++;
      worst = Math.max(worst, dt);
    }
    expect(worst).toBeLessThan(1000);
    expect(total / played).toBeLessThan(150);
  }, 120_000);
});
