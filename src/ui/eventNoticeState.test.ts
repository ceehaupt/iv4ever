import { describe, expect, it } from 'vitest';
import { msg } from '../i18n/msg';
import type { CombatEvent } from '../sim/war';
import { EventNoticeState, type NoticeView } from './eventNoticeState';

const view = (): NoticeView => ({ human: 0, players: [], units: [1, 2, 3].map((id) => ({ id, owner: 0, hp: 70 })) as NoticeView['units'], diplomacy: { pending: [], civs: [], cityStates: [], gold: 0 } });
const combat = (defender = 1, over: Partial<CombatEvent> = {}): CombatEvent => ({
  attacker: 10, attackerOwner: 1, attackerType: 1, defender, defenderOwner: 0, defenderType: 1,
  from: 4, tile: 5, ranged: false, dmgAtt: 20, dmgDef: 30, attackerDied: false, defenderDied: false, ...over,
});

describe('event notification state', () => {
  it('queues major events in order and filters other recipients', () => {
    const state = new EventNoticeState();
    state.update(view(), [
      { player: 0, tile: -1, msg: msg('event.warDeclared', { a: { player: 1 }, b: { player: 0 } }) },
      { player: 1, tile: -1, msg: msg('event.peace', { a: { player: 1 }, b: { player: 2 } }) },
      { player: 0, tile: -1, msg: msg('event.peace', { a: { player: 0 }, b: { player: 1 } }) },
    ], []);
    expect(state.major.map((n) => [n.kind, n.player])).toEqual([['war', 1], ['peace', 1]]);
  });

  it('turns a discovery of the recipient into a research notice with the technology', () => {
    const state = new EventNoticeState();
    state.update(view(), [
      { player: 0, tile: -1, msg: msg('event.researched', { tech: { tech: 9 } }) },
      { player: 1, tile: -1, msg: msg('event.researched', { tech: { tech: 4 } }) },
    ], []);
    expect(state.major.map((n) => [n.kind, n.tech])).toEqual([['research', 9]]);
  });

  it('presents each offer once and removes expired offers from the queue', () => {
    const state = new EventNoticeState(), v = view();
    v.diplomacy.pending.push({ id: 8, from: 1, kind: 'trade', text: msg('diplo.offersPeace'), deal: { kind: 'deal', give: [], get: [] }, ultimatum: false, counter: false, answer: false });
    state.update(v, [], []);
    expect(state.major[0].proposal).toBe(8);
    state.major.shift();
    state.update(v, [], []);
    expect(state.major).toHaveLength(0);
    v.diplomacy.pending.push({ id: 9, from: 1, kind: 'peace', text: msg('diplo.offersPeace'), deal: { kind: 'deal', give: [], get: [], peace: true }, ultimatum: false, counter: false, answer: false });
    state.update(v, [], []);
    v.diplomacy.pending = [];
    state.update(v, [], []);
    expect(state.major).toHaveLength(0);
  });

  it('caps combat reports at two, replacing the oldest for a new unit', () => {
    const state = new EventNoticeState();
    state.update(view(), [], [combat(1), combat(2), combat(1), combat(3)]);
    expect(state.small.map((n) => n.unit)).toEqual([2, 3]);
  });

  it('updates the same report through repeated attacks, victory and death', () => {
    const state = new EventNoticeState(), v = view();
    state.update(v, [], [combat()]);
    expect(state.small[0].outcome).toBe('attacked');
    state.update(v, [], [combat(1, { attackerDied: true })]);
    expect(state.small).toHaveLength(1);
    expect(state.small[0].outcome).toBe('won');
    v.units = v.units.filter((u) => u.id !== 1);
    state.update(v, [], [combat(1, { defenderDied: true })]);
    expect(state.small[0]).toMatchObject({ outcome: 'lost', hp: undefined, revision: 3 });
  });

  it('updates a defensive report when its unit counterattacks, without adding outgoing reports', () => {
    const state = new EventNoticeState(), v = view();
    const attack = combat(10, { attacker: 1, attackerOwner: 0, defenderOwner: 1, defenderDied: true });
    state.update(v, [], [attack]);
    expect(state.small).toHaveLength(0);
    state.update(v, [], [combat()]);
    state.update(v, [], [attack]);
    expect(state.small[0].outcome).toBe('won');
    v.units = v.units.filter((u) => u.id !== 1);
    state.update(v, [], []);
    expect(state.small[0].outcome).toBe('lost');
    state.reset();
    expect(state.small).toHaveLength(0);
    expect(state.major).toHaveLength(0);
  });
});
