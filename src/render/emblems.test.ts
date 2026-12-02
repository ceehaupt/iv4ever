import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../sim/rules/leaders';
import { EMBLEM_MOTIFS } from './emblems';

describe('emblems', () => {
  it('every civilization has its own motif', () => {
    expect(EMBLEM_MOTIFS.length).toBe(PERSONAS.length);
    expect(new Set(EMBLEM_MOTIFS).size).toBe(EMBLEM_MOTIFS.length);
  });
});
