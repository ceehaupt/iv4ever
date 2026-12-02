import { describe, expect, it } from 'vitest';
import { QualityGovernor, qualityResolution, SAMPLE_FRAMES } from './quality';

describe('graphics quality', () => {
  it('steps down one level when the map renders too slowly', () => {
    const g = new QualityGovernor(2);
    let result = null;
    for (let i = 0; i < SAMPLE_FRAMES; i++) result = g.sample(50);
    expect(result).toBe(1);
    for (let i = 0; i < SAMPLE_FRAMES; i++) result = g.sample(50);
    expect(result).toBe(0);
    expect(g.sample(50)).toBeNull(); // never below low
  });

  it('stays when smooth, ignores pauses and single outliers', () => {
    const g = new QualityGovernor(2);
    for (let i = 0; i < SAMPLE_FRAMES * 3; i++) expect(g.sample(i % 6 === 0 ? 80 : 16)).toBeNull();
    expect(g.sample(5000)).toBeNull();
    expect(g.level).toBe(2);
  });

  it('caps the resolution per level', () => {
    expect(qualityResolution(0, 2)).toBe(1);
    expect(qualityResolution(1, 2)).toBe(1.5);
    expect(qualityResolution(2, 3)).toBe(2);
    expect(qualityResolution(2, 1)).toBe(1);
  });
});
