import { type Msg, msg } from '../i18n/msg';
import { religionAttitude } from './religion';
import { isCoastal, type TurnEvent } from './city';
import { type GameState, Orders, type Player, refreshVision } from './game';
import { tileDistance } from './hex';
import { TECHS, techCost } from './rules/techs';
import { UNIT_TYPES } from './rules/units';
import { RANKS } from './rules/veterancy';
import { rankOf } from './veterancy';
import { AI_TACTICS } from './rules/leaders';
import { nearVictory } from './victory';
import { cityStateStatus, influenceOf, onWarOnCityState } from './cityStates';
import { INFLUENCE_FRIEND } from './rules/cityStates';

/**
 * Diplomacy (our own design, see docs/RULES.md):
 * - Civilizations meet as soon as they see the other's units, cities or territory.
 * - The default state is peace; attacks require a declaration of war. Raiders are always hostile.
 * - In peace without open borders, foreign territory may not be entered.
 * - Attitude (−10 … +10) is fed by peace, open borders, trade and declarations of war suffered.
 */

export interface Relation {
  met: boolean;
  war: boolean;
  openBorders: boolean;
  /** Turn of the last switch between war and peace. */
  since: number;
  /** Who last declared war (-1 = nobody). */
  aggressor: number;
  /** Defensive alliance (missing in old save games = no alliance). */
  alliance?: boolean;
}

export type TradeItem = { kind: 'gold'; amount: number } | { kind: 'tech'; tech: number };

export type Proposal =
  | { kind: 'peace' }
  | { kind: 'openBorders' }
  | { kind: 'trade'; give: TradeItem[]; get: TradeItem[] }
  /** Defensive alliance: shared vision, assistance against attacks by third parties. */
  | { kind: 'alliance' }
  /** Demand (tribute): the recipient is to deliver without anything in return. */
  | { kind: 'demand'; get: TradeItem[] };

export interface PendingProposal {
  id: number;
  from: number;
  to: number;
  proposal: Proposal;
  turn: number;
}

export interface Diplomacy {
  /** Key "a:b" with a < b. */
  relations: Record<string, Relation>;
  /** Directed attitude modifiers from events: "from:to" → value. */
  memory: Record<string, number>;
  pending: PendingProposal[];
  nextProposalId: number;
}

export function createDiplomacy(): Diplomacy {
  return { relations: {}, memory: {}, pending: [], nextProposalId: 1 };
}

const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export function relation(state: GameState, a: number, b: number): Relation {
  const k = key(a, b);
  let r = state.diplomacy.relations[k];
  if (!r) {
    r = { met: false, war: false, openBorders: false, since: 0, aggressor: -1 };
    state.diplomacy.relations[k] = r;
  }
  return r;
}

/** A player's allies (defensive alliance). */
export function alliesOf(state: GameState, pid: number): number[] {
  return state.players.filter((p) => p.id !== pid && !p.barbarian && p.alive && relation(state, pid, p.id).alliance).map((p) => p.id);
}

/** Hostile: war or raiders. Own units are never hostile. */
export function isHostile(state: GameState, a: number, b: number): boolean {
  if (a === b) return false;
  if (state.players[a]?.barbarian || state.players[b]?.barbarian) return true;
  return relation(state, a, b).war;
}

/** May `mover` enter the territory of `owner`? (war or open borders or own/unclaimed territory) */
export function mayEnterTerritory(state: GameState, mover: number, owner: number): boolean {
  if (owner < 0 || owner === mover) return true;
  if (state.players[mover]?.barbarian || state.players[owner]?.barbarian) return true;
  // City-states don't close their borders.
  if (state.players[owner]?.cityState) return true;
  const r = relation(state, mover, owner);
  return r.war || r.openBorders;
}

function remember(state: GameState, from: number, to: number, delta: number): void {
  const k = `${from}:${to}`;
  state.diplomacy.memory[k] = Math.max(-8, Math.min(8, (state.diplomacy.memory[k] ?? 0) + delta));
}

/** Attitude of `from` towards `to` (−10 … +10). */
export function attitude(state: GameState, from: number, to: number): number {
  const r = relation(state, from, to);
  let v = state.diplomacy.memory[`${from}:${to}`] ?? 0;
  if (r.war) v -= 4;
  else v += Math.min(3, Math.floor((state.turn - r.since) / 15));
  if (r.openBorders) v += 2;
  if (r.alliance) v += 2;
  v += religionAttitude(state, from, to);
  const persona = state.players[from].persona;
  if (persona) v -= Math.round(persona.aggression * 2);
  return Math.max(-10, Math.min(10, v));
}

export function attitudeLabel(v: number): Msg {
  return msg(v >= 5 ? 'diplo.attitudeFriendly' : v >= 2 ? 'diplo.attitudeFavorable' : v > -2 ? 'diplo.attitudeNeutral' : v > -5 ? 'diplo.attitudeSuspicious' : 'diplo.attitudeHostile');
}

/**
 * The same event for several recipients. The message is the same for all: each browser renders it for its reader
 * ("You declare war …" only for the player addressed).
 */
function tell(events: TurnEvent[], recipients: Iterable<number>, m: Msg, tile = -1): void {
  for (const r of new Set(recipients)) events.push({ player: r, msg: m, tile });
}

function civs(state: GameState): Player[] {
  return state.players.filter((p) => !p.barbarian && p.alive);
}

/** Check contact (after the vision computation). */
export function updateContacts(state: GameState, events: TurnEvent[]): void {
  const list = civs(state);
  for (const a of list) {
    for (const b of list) {
      if (a.id >= b.id || (a.cityState && b.cityState)) continue;
      const r = relation(state, a.id, b.id);
      if (r.met) continue;
      const sees = (x: Player, y: Player) =>
        state.units.some((u) => u.owner === y.id && x.visible[u.tile]) ||
        state.cities.some((c) => c.owner === y.id && x.visible[c.tile]) ||
        state.tileOwner.some((o, i) => o === y.id && x.visible[i] === 1);
      if (sees(a, b) || sees(b, a)) {
        r.met = true;
        r.since = state.turn;
        events.push({ player: a.id, msg: msg('event.firstContact', { other: { player: b.id }, leader: { leaderOf: b.id } }), tile: -1 });
        events.push({ player: b.id, msg: msg('event.firstContact', { other: { player: a.id }, leader: { leaderOf: a.id } }), tile: -1 });
      }
    }
  }
}

export function declareWar(state: GameState, a: number, b: number, events: TurnEvent[]): void {
  const r = relation(state, a, b);
  if (r.war || !r.met) return;
  r.war = true;
  r.openBorders = false;
  r.alliance = false; // war ends an alliance (e.g. after a rejected demand)
  r.since = state.turn;
  r.aggressor = a;
  remember(state, b, a, -4);
  for (const p of civs(state)) {
    if (p.id === a || p.id === b) continue;
    // Third parties view the aggressor critically if they know and like the attacked party.
    if (relation(state, p.id, b).met && attitude(state, p.id, b) > 1) remember(state, p.id, a, -1);
  }
  tell(events, [a, b], msg('event.warDeclared', { a: { player: a }, b: { player: b } }));
  if (state.players[b].cityState) onWarOnCityState(state, a, b, events);
  // Alliance case: allies of the attacked party join on its side (not vice versa – purely defensive alliance).
  for (const ally of alliesOf(state, b)) {
    if (ally === a) continue;
    const ra = relation(state, ally, a);
    if (ra.war) continue;
    ra.met = true;
    ra.war = true;
    ra.openBorders = false;
    ra.alliance = false;
    ra.since = state.turn;
    ra.aggressor = a;
    tell(events, [ally, a, b], msg('event.allyJoinsWar', { ally: { player: ally }, attacked: { player: b }, aggressor: { player: a } }));
  }
  cutWarRoutes(state, events);
}

/**
 * Trade routes between cities of hostile owners (war, raiders) are destroyed – also after a conquest.
 * A later peace does not restore them.
 */
export function cutWarRoutes(state: GameState, events: TurnEvent[]): void {
  state.routes = state.routes.filter((r) => {
    const from = state.cities.find((c) => c.id === r.from);
    const to = state.cities.find((c) => c.id === r.to);
    if (!from || !to || !isHostile(state, from.owner, to.owner)) return true;
    const m = msg('event.routeCut', { from: from.name, to: to.name });
    for (const p of new Set([from.owner, to.owner])) if (!state.players[p].barbarian) events.push({ player: p, msg: m, tile: from.tile });
    return false;
  });
}

/** Cancel an alliance: the partner resents it. */
export function cancelAlliance(state: GameState, a: number, b: number, events: TurnEvent[]): void {
  const r = relation(state, a, b);
  if (!r.alliance) return;
  r.alliance = false;
  remember(state, b, a, -3);
  tell(events, [a, b], msg('event.allianceCancelled', { a: { player: a }, b: { player: b } }));
}

/** Make peace: foreign troops leave the respective territory (to their nearest own city). */
export function makePeace(state: GameState, a: number, b: number, events: TurnEvent[]): void {
  const r = relation(state, a, b);
  if (!r.war) return;
  r.war = false;
  r.since = state.turn;
  for (const [x, y] of [[a, b], [b, a]]) {
    const home = state.cities.filter((c) => c.owner === x);
    for (const u of state.units) {
      // Loaded units travel with their ship.
      if (u.owner !== x || state.tileOwner[u.tile] !== y || u.carriedBy) continue;
      // Ships only to coastal cities; nearest city by true hex distance (world wrap).
      const naval = !!UNIT_TYPES[u.type].naval;
      const target = home
        .filter((c) => !naval || isCoastal(state.map, c.tile))
        .sort((p, q) => tileDistance(state.map, p.tile, u.tile) - tileDistance(state.map, q.tile, u.tile) || p.id - q.id)[0];
      if (!target) continue;
      u.tile = target.tile;
      u.path = null;
      u.orders = Orders.None;
      for (const c of state.units) if (c.carriedBy === u.id) c.tile = target.tile;
    }
  }
  for (const p of [a, b]) refreshVision(state, p);
  tell(events, [a, b], msg('event.peace', { a: { player: a }, b: { player: b } }));
}

/** AI makes an offer: to humans as a pending offer, to AIs directly (with a reaction to rejection). */
function offer(state: GameState, a: Player, b: Player, p: Proposal, events: TurnEvent[]): void {
  if (b.human) {
    if (state.diplomacy.pending.some((x) => x.from === a.id && x.to === b.id)) return;
    state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: a.id, to: b.id, proposal: p, turn: state.turn });
    const kind = p.kind === 'alliance' ? 'alliance' : p.kind === 'demand' ? 'demand' : 'offer';
    events.push({ player: b.id, msg: msg('event.aiOffer', { from: { player: a.id }, kind }), tile: -1 });
    return;
  }
  if (evaluate(state, b.id, a.id, p).accept) execute(state, a.id, b.id, p, events);
  else if (p.kind === 'demand') refusedDemand(state, a.id, b.id, events);
}

/** Rejected demand: warlike leaders are then more likely to take up arms. */
export function refusedDemand(state: GameState, demander: number, target: number, events: TurnEvent[]): void {
  remember(state, demander, target, -2);
  const persona = state.players[demander].persona;
  if (persona && state.rng.next() < persona.aggression * 0.6) declareWar(state, demander, target, events);
}

/** What an AI demands from a weaker party: a technology, otherwise gold. */
function demandFor(state: GameState, from: number, to: number): Proposal | null {
  const tech = TECHS.map((_, id) => id).find((id) => canGive(state, to, from, { kind: 'tech', tech: id }));
  if (tech !== undefined) return { kind: 'demand', get: [{ kind: 'tech', tech }] };
  const gold = Math.min(150, Math.floor(state.players[to].gold * 0.5));
  return gold >= 30 ? { kind: 'demand', get: [{ kind: 'gold', amount: gold - (gold % 5) }] } : null;
}

// --- AI evaluation of offers ---------------------------------------------

function itemValue(state: GameState, receiver: number, item: TradeItem): number {
  if (item.kind === 'gold') return item.amount;
  return state.players[receiver].techs[item.tech] ? 0 : techCost(item.tech) * 1.2;
}

export function canGive(state: GameState, giver: number, receiver: number, item: TradeItem): boolean {
  if (item.kind === 'gold') return item.amount > 0 && state.players[giver].gold >= item.amount;
  const g = state.players[giver];
  const r = state.players[receiver];
  return g.techs[item.tech] === 1 && !r.techs[item.tech] && TECHS[item.tech].prereqs.every((p) => r.techs[p]);
}

/** Military strength (sum of combat power). */
export function militaryPower(state: GameState, pid: number): number {
  let sum = 0;
  for (const u of state.units) {
    if (u.owner !== pid) continue;
    const t = UNIT_TYPES[u.type];
    sum += (t.strength + t.ranged * 0.8) * (u.hp / 100) * (1 + RANKS[rankOf(u)].strength / 100 + u.awards.length * 0.08);
  }
  return sum + state.cities.filter((c) => c.owner === pid).length * 0.5;
}

/** Does the AI (`ai`) accept the offer from `from`? Returns a reason. */
export function evaluate(state: GameState, ai: number, from: number, p: Proposal): { accept: boolean; reason: Msg } {
  const r = relation(state, ai, from);
  const att = attitude(state, ai, from);
  const persona = state.players[ai].persona;
  const cs = state.players[ai].cityState;
  if (cs) {
    // City-states only make peace – unless they fight at their ally's side.
    if (p.kind !== 'peace') return { accept: false, reason: msg('ai.cityStateOnlyPeace') };
    if (!r.war) return { accept: false, reason: msg('ai.notAtWar') };
    if (r.aggressor === ai && cs.ally >= 0 && relation(state, cs.ally, from).war) return { accept: false, reason: msg('ai.cityStateAllyAtWar') };
    if (state.turn - r.since < 8) return { accept: false, reason: msg('ai.warJustBegun') };
    return { accept: true, reason: msg('ai.peaceWelcome') };
  }
  if (p.kind === 'peace') {
    if (!r.war) return { accept: false, reason: msg('ai.notAtWar') };
    if (state.turn - r.since < 6) return { accept: false, reason: msg('ai.warJustBegun') };
    const ratio = militaryPower(state, ai) / Math.max(1, militaryPower(state, from));
    const want = ratio < 1.2 || state.turn - r.since > 25 || att > -3;
    return want ? { accept: true, reason: msg('ai.peaceWelcome') } : { accept: false, reason: msg('ai.upperHand') };
  }
  if (p.kind === 'openBorders') {
    if (r.war) return { accept: false, reason: msg('ai.notDuringWar') };
    return att >= 1 || (persona && persona.aggression < 0.4)
      ? { accept: true, reason: msg('ai.merchantsPleased') }
      : { accept: false, reason: msg('ai.noTrustYet') };
  }
  if (p.kind === 'alliance') {
    if (r.war) return { accept: false, reason: msg('ai.atWarWithEachOther') };
    if (!r.openBorders) return { accept: false, reason: msg('ai.bordersFirst') };
    if (r.alliance) return { accept: false, reason: msg('ai.alreadyAllies') };
    const shared = commonEnemy(state, ai, from);
    return att >= 4 || (att >= 2 && shared)
      ? { accept: true, reason: shared ? msg('ai.togetherAgainstEnemies') : msg('ai.longFriendship') }
      : { accept: false, reason: msg('ai.notWellKnown') };
  }
  if (p.kind === 'demand') {
    if (r.war) return { accept: false, reason: msg('ai.noNegotiation') };
    for (const i of p.get) if (!canGive(state, ai, from, i)) return { accept: false, reason: msg('ai.dontHaveThat') };
    const ratio = militaryPower(state, from) / Math.max(1, militaryPower(state, ai));
    const pride = persona ? persona.aggression : 0.5;
    const value = p.get.reduce((s, i) => s + itemValue(state, from, i), 0);
    const affordable = value <= Math.max(60, state.players[ai].gold * 0.6 + 80);
    return ratio >= 1.5 + pride && affordable && att > -6
      ? { accept: true, reason: msg('ai.yield') }
      : { accept: false, reason: ratio >= 1.5 ? msg('ai.noBlackmail') : msg('ai.whoDoYouThink') };
  }
  if (r.war) return { accept: false, reason: msg('ai.noTradeWithEnemies') };
  for (const i of p.give) if (!canGive(state, from, ai, i)) return { accept: false, reason: msg('ai.youCannotDeliver') };
  for (const i of p.get) if (!canGive(state, ai, from, i)) return { accept: false, reason: msg('ai.weCannotDeliver') };
  const gain = p.give.reduce((s, i) => s + itemValue(state, ai, i), 0);
  if (att <= -6) return { accept: false, reason: msg('ai.noBusiness') };
  // Markup depending on attitude: friends are generous, the distrustful demand more.
  const margin = att >= 3 ? 0.9 : att >= -2 ? 1 : 1.3;
  const loss = p.get.reduce((s, i) => s + itemValue(state, from, i), 0) * margin;
  return gain >= loss ? { accept: true, reason: msg('ai.fairDeal') } : { accept: false, reason: msg('ai.notEnough') };
}

function transferItem(state: GameState, giver: number, receiver: number, item: TradeItem): void {
  if (item.kind === 'gold') {
    state.players[giver].gold -= item.amount;
    state.players[receiver].gold += item.amount;
  } else {
    state.players[receiver].techs[item.tech] = 1;
  }
}

/** Do two civilizations share an enemy at war? */
function commonEnemy(state: GameState, a: number, b: number): boolean {
  return civs(state).some((c) => c.id !== a && c.id !== b && relation(state, a, c.id).war && relation(state, b, c.id).war);
}

/** Execute an offer (both sides have agreed). */
export function execute(state: GameState, from: number, to: number, p: Proposal, events: TurnEvent[]): void {
  if (p.kind === 'peace') {
    makePeace(state, from, to, events);
    return;
  }
  const r = relation(state, from, to);
  if (p.kind === 'alliance') {
    r.alliance = true;
    r.openBorders = true;
    tell(events, [from, to], msg('event.alliance', { a: { player: from }, b: { player: to } }));
    return;
  }
  if (p.kind === 'demand') {
    for (const i of p.get) transferItem(state, to, from, i);
    remember(state, to, from, -2);
    tell(events, [from, to], msg('event.demandMet', { giver: { player: to }, demander: { player: from } }));
    return;
  }
  if (p.kind === 'openBorders') {
    r.openBorders = true;
    tell(events, [from, to], msg('event.openBorders', { a: { player: from }, b: { player: to } }));
    return;
  }
  for (const i of p.give) transferItem(state, from, to, i);
  for (const i of p.get) transferItem(state, to, from, i);
  remember(state, to, from, 1);
  remember(state, from, to, 1);
  tell(events, [from, to], msg('event.trade', { a: { player: from }, b: { player: to } }));
}

/** Every MEMORY_FADE turns each memory moves 1 towards 0 (grudges and gratitude fade). */
export const MEMORY_FADE = 10;

function fadeMemory(state: GameState): void {
  if (state.turn % MEMORY_FADE !== 0) return;
  const mem = state.diplomacy.memory;
  for (const k of Object.keys(mem)) {
    const v = mem[k];
    if (v > 0) mem[k] = v - 1;
    else if (v < 0) mem[k] = v + 1;
    if (mem[k] === 0) delete mem[k];
  }
}

/** AI's diplomatic moves at the end of the turn. */
export function aiDiplomacy(state: GameState, events: TurnEvent[]): void {
  fadeMemory(state);
  const list = civs(state);
  for (const a of list) {
    if (a.human || !a.persona) continue;
    for (const b of list) {
      if (a.id === b.id) continue;
      const r = relation(state, a.id, b.id);
      if (!r.met) continue;
      if (b.cityState) {
        aiTowardsCityState(state, a, b, events);
        continue;
      }
      const myPower = militaryPower(state, a.id);
      const theirPower = militaryPower(state, b.id);
      const att = attitude(state, a.id, b.id);
      if (!r.war) {
        // Declare war?
        const tactics = AI_TACTICS[state.options.difficulty ?? 'normal'];
        const ready = state.turn > tactics.warTurn && state.turn - r.since > 15 && myPower > theirPower * (1.6 - a.persona.aggression * 0.6);
        // Whoever is close to victory is fought jointly – even by peaceful leaders.
        const threat = state.turn > tactics.warTurn && nearVictory(state, b.id) && myPower > theirPower * 0.6;
        if (r.alliance) {
          // Keep the alliance as long as the attitude is right; otherwise cancel it.
          if ((att < 1 || (threat && state.rng.next() < 0.3)) && state.rng.next() < 0.3) cancelAlliance(state, a.id, b.id, events);
          continue;
        }
        if (threat && state.rng.next() < 0.3) declareWar(state, a.id, b.id, events);
        else if (ready && att < 2 && state.rng.next() < a.persona.aggression * 0.06) declareWar(state, a.id, b.id, events);
        // Offer an alliance (friends or a common enemy)
        else if (r.openBorders && (att >= 4 || (att >= 2 && commonEnemy(state, a.id, b.id))) && state.rng.next() < 0.05) {
          offer(state, a, b, { kind: 'alliance' }, events);
        }
        // Demand from clearly weaker parties (warlike leaders)
        else if (state.turn > tactics.warTurn && a.persona.aggression > 0.6 && myPower > theirPower * 2 && state.rng.next() < 0.02) {
          const demand = demandFor(state, a.id, b.id);
          if (demand) offer(state, a, b, demand, events);
        }
        // Open borders with friends
        else if (!r.openBorders && att >= 2 && !b.human && state.rng.next() < 0.05 && evaluate(state, b.id, a.id, { kind: 'openBorders' }).accept) {
          execute(state, a.id, b.id, { kind: 'openBorders' }, events);
        }
      } else if (state.turn - r.since >= 10 && !nearVictory(state, b.id) && (myPower < theirPower * 0.9 || state.turn - r.since > 30) && state.rng.next() < 0.25) {
        // Offer peace
        if (b.human) {
          if (!state.diplomacy.pending.some((p) => p.from === a.id && p.to === b.id)) {
            state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: a.id, to: b.id, proposal: { kind: 'peace' }, turn: state.turn });
            events.push({ player: b.id, msg: msg('event.aiOffersPeace', { from: { player: a.id } }), tile: -1 });
          }
        } else if (evaluate(state, b.id, a.id, { kind: 'peace' }).accept) {
          makePeace(state, a.id, b.id, events);
        }
      }
    }
  }
  // City-states at war with a human (not at their ally's side) offer peace after a while.
  for (const cs of state.players) {
    if (!cs.cityState || !cs.alive) continue;
    for (const h of list) {
      const r = relation(state, cs.id, h.id);
      if (!h.human || !r.war || state.turn - r.since < 15 || evaluate(state, cs.id, h.id, { kind: 'peace' }).accept === false) continue;
      if (state.diplomacy.pending.some((x) => x.from === cs.id && x.to === h.id) || state.rng.next() >= 0.2) continue;
      state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: cs.id, to: h.id, proposal: { kind: 'peace' }, turn: state.turn });
      events.push({ player: h.id, msg: msg('event.aiOffersPeace', { from: { player: cs.id } }), tile: -1 });
    }
  }
  // Unanswered offers expire after 5 turns; peace offers also when there is no longer a war.
  state.diplomacy.pending = state.diplomacy.pending.filter(
    (p) => state.turn - p.turn <= 5 && (p.proposal.kind !== 'peace' || relation(state, p.from, p.to).war),
  );
}

/**
 * A civilization's AI towards a city-state: make peace after a while; warlike leaders now and then attack one that is
 * weak and does not favor them.
 */
function aiTowardsCityState(state: GameState, a: Player, cs: Player, events: TurnEvent[]): void {
  const r = relation(state, a.id, cs.id);
  if (r.war) {
    if (state.turn - r.since >= 10 && state.rng.next() < 0.25 && evaluate(state, cs.id, a.id, { kind: 'peace' }).accept) makePeace(state, a.id, cs.id, events);
    return;
  }
  const persona = a.persona!;
  const tactics = AI_TACTICS[state.options.difficulty ?? 'normal'];
  if (state.turn <= tactics.warTurn || persona.aggression <= 0.6 || cityStateStatus(state, cs.id, a.id) !== 'neutral') return;
  if (influenceOf(state, cs.id, a.id) >= INFLUENCE_FRIEND || militaryPower(state, a.id) < militaryPower(state, cs.id) * 3) return;
  if (state.rng.next() < persona.aggression * 0.008) declareWar(state, a.id, cs.id, events);
}
