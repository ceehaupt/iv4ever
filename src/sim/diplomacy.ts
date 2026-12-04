import { type Msg, msg } from '../i18n/msg';
import { religionAttitude } from './religion';
import { assignTiles, type City, isCoastal, recomputeOwnership, type TurnEvent } from './city';
import { economy, type GameState, Orders, type Player, refreshVision, type Unit } from './game';
import { BUILDINGS, BuildingId } from './rules/buildings';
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

export type TradeItem =
  | { kind: 'gold'; amount: number }
  /** Tribute: `amount` gold every turn for `turns` turns (see Treaty). */
  | { kind: 'goldPerTurn'; amount: number; turns: number }
  | { kind: 'tech'; tech: number }
  /** A city (never the capital). */
  | { kind: 'city'; city: number };

/** Allowed durations of tribute payments. */
export const TRIBUTE_TURNS = [10, 20, 30] as const;

/**
 * Negotiation table: both sides put items on the table, plus clauses. Trade, demand and peace terms are special cases:
 * a demand gives nothing, peace terms add `peace` (only at war). Seen from the proposer: `give` = what they hand over,
 * `get` = what they receive.
 */
export interface Deal {
  kind: 'deal';
  give: TradeItem[];
  get: TradeItem[];
  peace?: boolean;
  openBorders?: boolean;
  alliance?: boolean;
  /** A demand as an ultimatum: refusing it means war (declared by the demander). */
  ultimatum?: boolean;
  /** "Propose trade" offering nothing yet: a request – the other side names its price; never a demand. */
  request?: boolean;
}

export type Proposal =
  | { kind: 'peace' }
  | { kind: 'openBorders' }
  | { kind: 'trade'; give: TradeItem[]; get: TradeItem[] }
  /** Defensive alliance: shared vision, assistance against attacks by third parties. */
  | { kind: 'alliance' }
  /** Demand (tribute): the recipient is to deliver without anything in return. */
  | { kind: 'demand'; get: TradeItem[] }
  | Deal;

export interface PendingProposal {
  id: number;
  from: number;
  to: number;
  proposal: Proposal;
  turn: number;
  /** A counter-proposal to an offer the recipient made. */
  counter?: boolean;
}

/** Running tribute: `from` pays `to` `amount` gold per turn for `turnsLeft` more turns. */
export interface Treaty {
  from: number;
  to: number;
  amount: number;
  turnsLeft: number;
}

export interface Diplomacy {
  /** Key "a:b" with a < b. */
  relations: Record<string, Relation>;
  /** Directed attitude modifiers from events: "from:to" → value. */
  memory: Record<string, number>;
  pending: PendingProposal[];
  nextProposalId: number;
  /** Running tribute payments (missing in save games before version 17). */
  treaties: Treaty[];
}

export function createDiplomacy(): Diplomacy {
  return { relations: {}, memory: {}, pending: [], nextProposalId: 1, treaties: [] };
}

/** Any offer as a deal (older offer kinds are special cases). */
export function asDeal(p: Proposal): Deal {
  switch (p.kind) {
    case 'deal':
      return p;
    case 'peace':
      return { kind: 'deal', give: [], get: [], peace: true };
    case 'openBorders':
      return { kind: 'deal', give: [], get: [], openBorders: true };
    case 'alliance':
      return { kind: 'deal', give: [], get: [], alliance: true };
    case 'demand':
      return { kind: 'deal', give: [], get: p.get };
    case 'trade':
      return { kind: 'deal', give: p.give, get: p.get };
  }
}

/** A demand: the proposer asks for something and gives nothing (no clauses). */
export function isDemand(d: Deal): boolean {
  return !d.request && !d.give.length && d.get.length > 0 && !d.peace && !d.openBorders && !d.alliance;
}

const hasClause = (d: Deal) => !!(d.peace || d.openBorders || d.alliance);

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
  // Running tribute between the two ends; whoever declares war breaks the treaty.
  if (state.diplomacy.treaties.some((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a))) {
    state.diplomacy.treaties = state.diplomacy.treaties.filter((t) => !((t.from === a && t.to === b) || (t.from === b && t.to === a)));
    breach(state, a, b, events);
  }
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

/** Units go to their owner's nearest city (ships only to coastal cities; true hex distance, world wrap). */
function sendHome(state: GameState, units: Unit[]): void {
  for (const u of units) {
    const naval = !!UNIT_TYPES[u.type].naval;
    const target = state.cities
      .filter((c) => c.owner === u.owner && c.tile !== u.tile && (!naval || isCoastal(state.map, c.tile)))
      .sort((p, q) => tileDistance(state.map, p.tile, u.tile) - tileDistance(state.map, q.tile, u.tile) || p.id - q.id)[0];
    if (!target) continue;
    u.tile = target.tile;
    u.path = null;
    u.orders = Orders.None;
    for (const c of state.units) if (c.carriedBy === u.id) c.tile = target.tile;
  }
}

/** A city handed over by treaty: keeps its size and buildings; the old owner's units in it go home. */
export function cedeCity(state: GameState, city: City, newOwner: number, events: TurnEvent[]): void {
  const old = city.owner;
  city.owner = newOwner;
  city.queue = [];
  city.prodStored = 0;
  city.locked = [];
  state.players[newOwner].foundedCity = true;
  sendHome(state, state.units.filter((u) => u.owner === old && u.tile === city.tile && !u.carriedBy));
  recomputeOwnership(state);
  for (const c of state.cities) assignTiles(state, c);
  for (const p of [old, newOwner]) refreshVision(state, p);
  tell(events, [old, newOwner], msg('event.cityCeded', { city: city.name, from: { player: old }, to: { player: newOwner } }), city.tile);
}

/** Broken treaty: the victim resents it, everyone who knows the breaker trusts them less. */
function breach(state: GameState, breaker: number, victim: number, events: TurnEvent[]): void {
  remember(state, victim, breaker, -3);
  for (const p of civs(state)) {
    if (p.id !== breaker && p.id !== victim && relation(state, p.id, breaker).met) remember(state, p.id, breaker, -1);
  }
  tell(events, [breaker, victim], msg('event.treatyBroken', { breaker: { player: breaker }, victim: { player: victim } }));
}

/** Pay running tribute (once per turn); whoever cannot pay breaks the treaty. */
export function payTributes(state: GameState, events: TurnEvent[]): void {
  const keep: Treaty[] = [];
  for (const t of state.diplomacy.treaties) {
    const payer = state.players[t.from];
    const payee = state.players[t.to];
    if (!payer?.alive || !payee?.alive) continue;
    if (payer.gold < t.amount) {
      breach(state, t.from, t.to, events);
      continue;
    }
    payer.gold -= t.amount;
    payee.gold += t.amount;
    t.turnsLeft--;
    if (t.turnsLeft > 0) keep.push(t);
    else tell(events, [t.from, t.to], msg('event.tributeDone', { from: { player: t.from }, to: { player: t.to } }));
  }
  state.diplomacy.treaties = keep;
}

/** Make peace: foreign troops leave the respective territory (to their nearest own city). */
export function makePeace(state: GameState, a: number, b: number, events: TurnEvent[]): void {
  const r = relation(state, a, b);
  if (!r.war) return;
  r.war = false;
  r.since = state.turn;
  for (const [x, y] of [[a, b], [b, a]]) {
    // Loaded units travel with their ship.
    sendHome(state, state.units.filter((u) => u.owner === x && state.tileOwner[u.tile] === y && !u.carriedBy));
  }
  for (const p of [a, b]) refreshVision(state, p);
  tell(events, [a, b], msg('event.peace', { a: { player: a }, b: { player: b } }));
}

/** AI makes an offer: to humans as a pending offer, to AIs directly (with a reaction to rejection). */
function offer(state: GameState, a: Player, b: Player, p: Proposal, events: TurnEvent[]): void {
  const d = asDeal(p);
  if (b.human) {
    if (state.diplomacy.pending.some((x) => x.from === a.id && x.to === b.id)) return;
    state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: a.id, to: b.id, proposal: p, turn: state.turn });
    const kind = d.ultimatum ? 'ultimatum' : d.alliance ? 'alliance' : isDemand(d) ? 'demand' : d.peace ? 'peace' : 'offer';
    events.push({ player: b.id, msg: msg('event.aiOffer', { from: { player: a.id }, kind }), tile: -1 });
    return;
  }
  if (evaluate(state, b.id, a.id, p).accept) execute(state, a.id, b.id, p, events);
  else rejected(state, a.id, b.id, d, events);
}

/** Reaction to a rejected offer: an ultimatum means war, a demand annoys (warlike leaders may take up arms). */
export function rejected(state: GameState, proposer: number, target: number, d: Deal, events: TurnEvent[]): void {
  if (d.ultimatum) declareWar(state, proposer, target, events);
  else if (isDemand(d)) refusedDemand(state, proposer, target, events);
}

/** Rejected demand: warlike leaders are then more likely to take up arms. */
export function refusedDemand(state: GameState, demander: number, target: number, events: TurnEvent[]): void {
  remember(state, demander, target, -2);
  const persona = state.players[demander].persona;
  if (persona && state.rng.next() < persona.aggression * 0.6) declareWar(state, demander, target, events);
}

/** Gold grows over the game: values and prices scale with the turn. */
const goldScale = (state: GameState) => 1 + state.turn / 80;

/** A non-capital city of `owner` that `from` would ask for: the one closest to `from`'s capital. */
function cityToAskFor(state: GameState, from: number, owner: number): City | undefined {
  const capital = state.cities.find((c) => c.owner === from && c.buildings.includes(BuildingId.Palace));
  if (!capital) return undefined;
  return state.cities
    .filter((c) => c.owner === owner && !c.buildings.includes(BuildingId.Palace) && state.players[from].explored[c.tile])
    .sort((a, b) => tileDistance(state.map, a.tile, capital.tile) - tileDistance(state.map, b.tile, capital.tile) || a.id - b.id)[0];
}

/** What an AI demands from a clearly weaker party: a city, a technology, gold or tribute – sometimes as an ultimatum. */
function demandFor(state: GameState, from: number, to: number): Deal | null {
  const persona = state.players[from].persona;
  const aggression = persona?.aggression ?? 0.5;
  const ratio = militaryPower(state, from) / Math.max(1, militaryPower(state, to));
  const ultimatum = aggression > 0.6 && state.rng.next() < 0.5;
  const deal = (item: TradeItem): Deal => ({ kind: 'deal', give: [], get: [item], ...(ultimatum ? { ultimatum } : {}) });
  const city = ratio > 3 && aggression > 0.7 && state.cities.filter((c) => c.owner === to).length >= 3 ? cityToAskFor(state, from, to) : undefined;
  if (city && state.rng.next() < 0.3) return deal({ kind: 'city', city: city.id });
  const tech = TECHS.map((_, id) => id).find((id) => canGive(state, to, from, { kind: 'tech', tech: id }));
  if (tech !== undefined) return deal({ kind: 'tech', tech });
  const gold = Math.min(Math.round(150 * goldScale(state)), Math.floor(state.players[to].gold * 0.5));
  if (gold >= 30) return deal({ kind: 'gold', amount: gold - (gold % 5) });
  const amount = Math.floor(Math.max(0, economy(state, to).net) * 0.4);
  const tribute: TradeItem = { kind: 'goldPerTurn', amount, turns: 20 };
  return amount >= 3 && canGive(state, to, from, tribute) ? deal(tribute) : null;
}

// --- AI evaluation of offers ---------------------------------------------

/** What a city is worth in gold: size and buildings. */
export function cityValue(c: City): number {
  return 60 + c.size * 35 + c.buildings.reduce((s, b) => s + BUILDINGS[b].cost * 0.5, 0);
}

/** Value of an item for its receiver. */
function itemValue(state: GameState, receiver: number, item: TradeItem): number {
  switch (item.kind) {
    case 'gold':
      return item.amount;
    case 'goldPerTurn':
      // Promised payments count for less than gold in hand.
      return item.amount * item.turns * 0.8;
    case 'tech':
      return state.players[receiver].techs[item.tech] ? 0 : techCost(item.tech) * 1.2;
    case 'city': {
      const c = state.cities.find((x) => x.id === item.city);
      return c ? cityValue(c) : 0;
    }
  }
}

/** Value of an item for the AI handing it over (its own cities weigh more). */
function lossValue(state: GameState, giver: number, receiver: number, item: TradeItem): number {
  if (item.kind === 'city') return itemValue(state, receiver, item) * 1.5;
  if (item.kind === 'tech') return itemValue(state, receiver, item);
  return itemValue(state, giver, item);
}

/** Gold per turn a player has already promised. */
const promised = (state: GameState, pid: number) => state.diplomacy.treaties.filter((t) => t.from === pid).reduce((s, t) => s + t.amount, 0);

export function canGive(state: GameState, giver: number, receiver: number, item: TradeItem): boolean {
  const g = state.players[giver];
  const r = state.players[receiver];
  switch (item.kind) {
    case 'gold':
      return item.amount > 0 && g.gold >= item.amount;
    case 'goldPerTurn': {
      if (item.amount <= 0 || !(TRIBUTE_TURNS as readonly number[]).includes(item.turns)) return false;
      // Affordable: from the treasury plus the income over the term, minus what is already promised.
      const net = Math.max(0, economy(state, giver).net);
      return item.amount + promised(state, giver) <= net + g.gold / item.turns;
    }
    case 'tech':
      return g.techs[item.tech] === 1 && !r.techs[item.tech] && TECHS[item.tech].prereqs.every((p) => r.techs[p]);
    case 'city': {
      const c = state.cities.find((x) => x.id === item.city);
      return !!c && c.owner === giver && !c.buildings.includes(BuildingId.Palace) && !r.barbarian && !r.cityState && r.alive;
    }
  }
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

/**
 * What peace is worth to `ai` against `other` in gold: positive if it wants peace (losing: it would even pay),
 * negative if it has the upper hand (it wants compensation).
 */
export function peaceValue(state: GameState, ai: number, other: number): number {
  const r = relation(state, ai, other);
  const ratio = militaryPower(state, ai) / Math.max(1, militaryPower(state, other));
  const want = ratio < 1.2 || state.turn - r.since > 25 || attitude(state, ai, other) > -3;
  if (want) return Math.round(Math.max(0, 1.2 - ratio) * 150 * goldScale(state));
  // The price never exceeds what the other side could realistically hand over.
  const price = Math.min(600, 40 + (ratio - 1.2) * 150) * goldScale(state);
  return -Math.round(Math.max(30, Math.min(price, worth(state, other) * 0.6)));
}

/** What a player could hand over in a treaty: treasury, tribute over 20 turns, cities other than the capital. */
function worth(state: GameState, pid: number): number {
  const cities = state.cities.filter((c) => c.owner === pid && !c.buildings.includes(BuildingId.Palace));
  return state.players[pid].gold + Math.max(0, economy(state, pid).net) * 20 * 0.8 + cities.reduce((s, c) => s + cityValue(c), 0);
}

/** Formal check of a deal between `from` (proposer) and `to` – null = possible. */
export function dealBlocker(state: GameState, from: number, to: number, d: Deal): Msg | null {
  const r = relation(state, from, to);
  if (d.peace && !r.war) return msg('ai.notAtWar');
  if (r.war && !d.peace) return isDemand(d) ? msg('ai.noNegotiation') : msg('ai.noTradeWithEnemies');
  if (d.ultimatum && !isDemand(d)) return msg('ai.noNegotiation');
  if (d.alliance && r.alliance) return msg('ai.alreadyAllies');
  if (!d.give.length && !d.get.length && !hasClause(d)) return msg('ai.emptyOffer');
  const twice = (items: TradeItem[]) => new Set(items.map((i) => JSON.stringify(i))).size !== items.length;
  if (twice(d.give) || twice(d.get)) return msg('ai.youCannotDeliver');
  for (const i of d.give) if (!canGive(state, from, to, i)) return msg('ai.youCannotDeliver');
  for (const i of d.get) if (!canGive(state, to, from, i)) return isDemand(d) ? msg('ai.dontHaveThat') : msg('ai.weCannotDeliver');
  return null;
}

/** AI view of a deal: a refusal that no price changes (`blocked`) or the balance in gold (≥ 0 = acceptable). */
function assess(state: GameState, ai: number, from: number, d: Deal): { blocked: Msg | null; balance: number } {
  const r = relation(state, ai, from);
  const att = attitude(state, ai, from);
  const persona = state.players[ai].persona;
  const formal = dealBlocker(state, from, ai, d);
  if (formal) return { blocked: formal, balance: 0 };
  if (d.peace && state.turn - r.since < 6) return { blocked: msg('ai.warJustBegun'), balance: 0 };
  if (d.alliance) {
    if (!r.openBorders && !d.openBorders) return { blocked: msg('ai.bordersFirst'), balance: 0 };
    const shared = commonEnemy(state, ai, from);
    if (!(att >= 4 || (att >= 2 && shared))) return { blocked: msg('ai.notWellKnown'), balance: 0 };
  }
  if (d.openBorders && !r.openBorders && !(att >= 1 || (persona && persona.aggression < 0.4))) return { blocked: msg('ai.noTrustYet'), balance: 0 };
  if (att <= -6 && !d.peace) return { blocked: msg('ai.noBusiness'), balance: 0 };
  // Markup depending on attitude: friends are generous, the distrustful demand more.
  const margin = att >= 3 ? 0.9 : att >= -2 ? 1 : 1.3;
  const gain = d.give.reduce((s, i) => s + itemValue(state, ai, i), 0);
  const loss = d.get.reduce((s, i) => s + lossValue(state, ai, from, i), 0) * margin;
  const peace = d.peace ? peaceValue(state, ai, from) : 0;
  return { blocked: null, balance: Math.round(gain + peace - loss) };
}

/** Does the AI (`ai`) accept the offer from `from`? Returns a reason. */
export function evaluate(state: GameState, ai: number, from: number, p: Proposal): { accept: boolean; reason: Msg } {
  const d = asDeal(p);
  const r = relation(state, ai, from);
  const cs = state.players[ai].cityState;
  if (cs) {
    // City-states only make peace – unless they fight at their ally's side.
    if (!d.peace || d.give.length || d.get.length || d.openBorders || d.alliance) return { accept: false, reason: msg('ai.cityStateOnlyPeace') };
    if (!r.war) return { accept: false, reason: msg('ai.notAtWar') };
    if (r.aggressor === ai && cs.ally >= 0 && relation(state, cs.ally, from).war) return { accept: false, reason: msg('ai.cityStateAllyAtWar') };
    if (state.turn - r.since < 8) return { accept: false, reason: msg('ai.warJustBegun') };
    return { accept: true, reason: msg('ai.peaceWelcome') };
  }
  if (isDemand(d)) {
    const formal = dealBlocker(state, from, ai, d);
    if (formal) return { accept: false, reason: formal };
    if (attitude(state, ai, from) <= -6) return { accept: false, reason: msg('ai.whoDoYouThink') };
    // Yields only to clear superiority; an ultimatum (war as the alternative) lowers the bar, a city raises it.
    const ratio = militaryPower(state, from) / Math.max(1, militaryPower(state, ai));
    const pride = state.players[ai].persona?.aggression ?? 0.5;
    const city = d.get.some((i) => i.kind === 'city');
    const bar = (d.ultimatum ? 1.2 + pride * 0.8 : 1.5 + pride) + (city ? 0.6 : 0);
    const value = d.get.reduce((s, i) => s + (i.kind === 'city' ? 0 : itemValue(state, from, i)), 0);
    const affordable = value <= Math.max(60, state.players[ai].gold * 0.6 + 80 * goldScale(state));
    return ratio >= bar && affordable
      ? { accept: true, reason: msg('ai.yield') }
      : { accept: false, reason: ratio >= 1.5 ? msg('ai.noBlackmail') : msg('ai.whoDoYouThink') };
  }
  const a = assess(state, ai, from, d);
  if (a.blocked) return { accept: false, reason: a.blocked };
  const items = d.give.length > 0 || d.get.length > 0;
  if (a.balance >= 0) {
    if (d.peace) return { accept: true, reason: items ? msg('ai.termsAccepted') : msg('ai.peaceWelcome') };
    if (d.alliance) return { accept: true, reason: commonEnemy(state, ai, from) ? msg('ai.togetherAgainstEnemies') : msg('ai.longFriendship') };
    if (d.openBorders && !items) return { accept: true, reason: msg('ai.merchantsPleased') };
    return { accept: true, reason: msg('ai.fairDeal') };
  }
  return { accept: false, reason: d.peace ? msg('ai.upperHand') : msg('ai.notEnough') };
}

/**
 * Ask `payer` for items worth `deficit` to `asker` (at most one item per kind): gold, a technology, tribute, a city.
 * Appends to `items`; returns what is still missing (≤ 0 = covered).
 */
function fillAsk(state: GameState, asker: number, payer: number, deficit: number, items: TradeItem[]): number {
  const has = (k: TradeItem['kind']) => items.some((i) => i.kind === k);
  const add = (i: TradeItem) => {
    items.push(i);
    deficit -= itemValue(state, asker, i);
  };
  if (deficit > 0 && !has('gold')) {
    const amount = Math.floor(Math.min(state.players[payer].gold, deficit) / 5) * 5;
    if (amount >= 5) add({ kind: 'gold', amount });
  }
  if (deficit > 0 && !has('tech')) {
    const techs = TECHS.map((_, tech) => ({ kind: 'tech', tech }) as TradeItem)
      .filter((i) => canGive(state, payer, asker, i))
      .sort((a, b) => itemValue(state, asker, a) - itemValue(state, asker, b));
    const pick = techs.find((i) => itemValue(state, asker, i) >= deficit) ?? techs[techs.length - 1];
    if (pick) add(pick);
  }
  if (deficit > 0 && !has('goldPerTurn')) {
    for (const turns of TRIBUTE_TURNS) {
      const i: TradeItem = { kind: 'goldPerTurn', amount: Math.ceil(deficit / (turns * 0.8)), turns };
      if (canGive(state, payer, asker, i)) {
        add(i);
        break;
      }
    }
  }
  if (deficit > 0 && !has('city')) {
    const cities = state.cities
      .filter((c) => canGive(state, payer, asker, { kind: 'city', city: c.id }) && state.players[asker].explored[c.tile])
      .sort((a, b) => cityValue(a) - cityValue(b) || a.id - b.id);
    const pick = cities.find((c) => cityValue(c) >= deficit) ?? cities[cities.length - 1];
    if (pick) add({ kind: 'city', city: pick.id });
  }
  return deficit;
}

/**
 * The AI's counter-proposal to a rejected deal from `from`: the same deal plus what it would want on top – as an offer
 * from the AI (its `give` = what it hands over). null = no price would change its mind.
 */
export function counterOffer(state: GameState, ai: number, from: number, p: Proposal): Deal | null {
  const d = asDeal(p);
  if (isDemand(d) || d.ultimatum || state.players[ai].cityState) return null;
  const a = assess(state, ai, from, d);
  if (a.blocked || a.balance >= 0) return null;
  const want = [...d.give];
  if (fillAsk(state, ai, from, -a.balance, want) > 0) return null;
  const clauses = { ...(d.peace ? { peace: true } : {}), ...(d.openBorders ? { openBorders: true } : {}), ...(d.alliance ? { alliance: true } : {}) };
  const counter: Deal = { kind: 'deal', give: d.get, get: want, ...clauses };
  const back: Deal = { kind: 'deal', give: want, get: d.get, ...clauses };
  return evaluate(state, ai, from, back).accept ? counter : null;
}

/** Peace terms `a` offers `b`: compensation if `a` has the upper hand, a payment if it is clearly losing. */
export function peaceTerms(state: GameState, a: number, b: number): Deal {
  const deal: Deal = { kind: 'deal', give: [], get: [], peace: true };
  const value = peaceValue(state, a, b);
  if (value < 0) fillAsk(state, a, b, -value, deal.get);
  else if (militaryPower(state, a) < militaryPower(state, b) * 0.6) {
    const amount = Math.floor(Math.min(state.players[a].gold * 0.5, value) / 5) * 5;
    if (amount >= 5) deal.give.push({ kind: 'gold', amount });
  }
  // Only terms the other side can deliver.
  deal.get = deal.get.filter((i) => canGive(state, b, a, i));
  return deal;
}

function transferItem(state: GameState, giver: number, receiver: number, item: TradeItem, events: TurnEvent[]): void {
  switch (item.kind) {
    case 'gold':
      state.players[giver].gold -= item.amount;
      state.players[receiver].gold += item.amount;
      break;
    case 'goldPerTurn':
      state.diplomacy.treaties.push({ from: giver, to: receiver, amount: item.amount, turnsLeft: item.turns });
      break;
    case 'tech':
      state.players[receiver].techs[item.tech] = 1;
      break;
    case 'city': {
      const c = state.cities.find((x) => x.id === item.city);
      if (c) cedeCity(state, c, receiver, events);
      break;
    }
  }
}

/** Do two civilizations share an enemy at war? */
function commonEnemy(state: GameState, a: number, b: number): boolean {
  return civs(state).some((c) => c.id !== a && c.id !== b && relation(state, a, c.id).war && relation(state, b, c.id).war);
}

/** Execute an offer (both sides have agreed). */
export function execute(state: GameState, from: number, to: number, p: Proposal, events: TurnEvent[]): void {
  const d = asDeal(p);
  const r = relation(state, from, to);
  for (const i of d.give) transferItem(state, from, to, i, events);
  for (const i of d.get) transferItem(state, to, from, i, events);
  if (d.peace) makePeace(state, from, to, events);
  if (d.alliance) {
    r.alliance = true;
    r.openBorders = true;
    tell(events, [from, to], msg('event.alliance', { a: { player: from }, b: { player: to } }));
  } else if (d.openBorders && !r.openBorders) {
    r.openBorders = true;
    tell(events, [from, to], msg('event.openBorders', { a: { player: from }, b: { player: to } }));
  }
  if (isDemand(d)) {
    remember(state, to, from, -2);
    tell(events, [from, to], msg('event.demandMet', { giver: { player: to }, demander: { player: from } }));
  } else if (d.give.length || d.get.length) {
    remember(state, to, from, 1);
    remember(state, from, to, 1);
    tell(events, [from, to], msg('event.trade', { a: { player: from }, b: { player: to } }));
  }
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
  payTributes(state, events);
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
      } else if (state.turn - r.since >= 10 && !nearVictory(state, b.id) &&
        ((myPower < theirPower * 0.9 || state.turn - r.since > 30) && state.rng.next() < 0.25 ||
          // Winning clearly: dictate terms now and then.
          (myPower > theirPower * 1.5 && state.turn - r.since >= 15 && state.rng.next() < 0.1))) {
        // Offer peace – with terms if there is something to ask for or pay.
        const terms = peaceTerms(state, a.id, b.id);
        if (b.human) {
          if (!state.diplomacy.pending.some((p) => p.from === a.id && p.to === b.id)) {
            state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: a.id, to: b.id, proposal: terms, turn: state.turn });
            events.push({ player: b.id, msg: msg('event.aiOffersPeace', { from: { player: a.id } }), tile: -1 });
          }
        } else if (evaluate(state, b.id, a.id, terms).accept) {
          execute(state, a.id, b.id, terms, events);
        } else if ((terms.give.length || terms.get.length) && peaceValue(state, a.id, b.id) >= 0 && evaluate(state, b.id, a.id, { kind: 'peace' }).accept) {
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
  // Unanswered offers expire after 5 turns; peace offers also when there is no longer a war. An AI's counter-proposal
  // answers a negotiation in this turn – it ends with the turn.
  state.diplomacy.pending = state.diplomacy.pending.filter(
    (p) => state.turn - p.turn <= 5 && (!asDeal(p.proposal).peace || relation(state, p.from, p.to).war) &&
      !(p.counter && !state.players[p.from].human),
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
