import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from './index';
import { msg } from './msg';
import { render, type NameParts } from './render';
import { leaderName } from './rules';
import { PERSONAS } from '../sim/rules/leaders';

afterEach(() => setLang('en', false));

describe('diplomatic message names', () => {
  it('uses the localized leader for a Portuguese war declaration, including existing saved messages', () => {
    const slot = PERSONAS.findIndex((p) => p.people === 'Portuguese');
    expect(slot).toBeGreaterThanOrEqual(0);
    const players: NameParts[] = [{ id: 0, name: 'Ada', human: true, leader: 'Ada' }, { id: 1, name: 'Portuguese', slot }];
    const message = msg('event.warDeclared', { a: { player: 1 }, b: { player: 0 } });
    const context = { viewer: 0, player: (id: number) => players[id] };
    setLang('de', false);
    expect(render(message, context)).toBe(`${leaderName(slot, 0)} erklärt dir den Krieg!`);
    setLang('en', false);
    expect(render(message, context)).toBe(`${leaderName(slot, 0)} declares war on you!`);
    setLang('de', false);
    players[1] = { ...players[1], human: true, leader: 'João' };
    expect(render(message, context)).toBe('João erklärt dir den Krieg!');
    expect(render(message, { ...context, viewer: 1 })).toBe('Du erklärst Ada den Krieg!');
  });

  it('uses a declaration heading when an old save has no known leader', () => {
    setLang('de', false);
    const players = [{ id: 0, name: 'Ada' }, { id: 1, name: 'Portugiesen' }];
    expect(render(msg('event.warDeclared', { a: { player: 1 }, b: { player: 0 } }), {
      viewer: 0, player: (id) => players[id],
    })).toBe('Kriegserklärung von Portugiesen!');
  });
});
