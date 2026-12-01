import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../sim/rules/leaders';
import { EMBLEM_MOTIFS } from './emblems';

describe('Wappen', () => {
  it('jedes Volk hat ein eigenes Motiv', () => {
    expect(EMBLEM_MOTIFS.length).toBe(PERSONAS.length);
    expect(new Set(EMBLEM_MOTIFS).size).toBe(EMBLEM_MOTIFS.length);
  });
});
