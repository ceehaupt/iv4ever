import { describe, expect, it } from 'vitest';
import { generateWorld } from './mapgen';

describe('game option resources', () => {
  it('low/high change the number of resources, normal stays the default', () => {
    const count = (resources?: 'low' | 'normal' | 'high') =>
      generateWorld({ width: 64, height: 40, seed: 77, players: 4, ...(resources ? { resources } : {}) }).map.resource.filter((r) => r !== 0).length;
    const normal = count();
    expect(count('normal')).toBe(normal);
    expect(count('low')).toBeLessThan(normal * 0.8);
    expect(count('high')).toBeGreaterThan(normal * 1.2);
  });
});
