import { describe, expect, it } from 'vitest';
import { withLang } from '../i18n';
import { farewellSpeech, farewellTone } from './farewell';

const persona = (aggression: number, expansion: number, science: number, builder: number) => ({ aggression, expansion, science, builder });

describe('farewell of a defeated leader', () => {
  it('picks the tone from the strongest trait', () => {
    expect(farewellTone(persona(0.9, 0.5, 0.3, 0.3))).toBe('defiant');
    expect(farewellTone(persona(0.2, 0.4, 0.8, 0.5))).toBe('scholar');
    expect(farewellTone(persona(0.5, 0.5, 0.5, 0.5))).toBe('dignified');
    expect(farewellTone(undefined)).toBe('dignified');
  });

  it('addresses the conqueror', () => {
    const p = persona(0.5, 0.5, 0.5, 0.5);
    expect(farewellSpeech('Pericles', p, { you: true })).toContain('You have won');
    expect(farewellSpeech('Pericles', p, { you: false, people: 'Romans' })).toContain('The Romans have won');
    expect(farewellSpeech('Pericles', p, { you: false, raiders: true })).toContain('raiders');
    expect(farewellSpeech('Pericles', p, { you: false })).toContain('No enemy');
  });

  it('is stable for the same leader', () => {
    const p = persona(0.9, 0.5, 0.3, 0.3);
    expect(farewellSpeech('Cnut the Great', p, { you: true })).toBe(farewellSpeech('Cnut the Great', p, { you: true }));
  });

  it('speaks German for German readers (same variant as in English)', () => {
    const p = persona(0.9, 0.5, 0.3, 0.3);
    const de = withLang('de', () => farewellSpeech('Cnut the Great', p, { you: false, people: 'Römer' }));
    expect(de).toContain('Die Römer haben gesiegt');
    const variant = farewellSpeech('Cnut the Great', p, { you: true }).startsWith('No one') ? 'Niemand' : 'Wir haben';
    expect(de.startsWith(variant)).toBe(true);
  });
});
