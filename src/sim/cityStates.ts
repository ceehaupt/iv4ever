// City-states: one city each, no expansion, no victory. Civilizations gain influence with gold gifts and quests;
// friends and the ally receive a bonus depending on the city-state's kind, and the ally's wars become the city-state's.
import { type Msg, msg } from '../i18n/msg';
import { attackOdds } from './ai';
import { isMilitary, moveTo, type Out, power, run } from './aiCommon';
import { availableItems, type BuildItem, type City, foundCity, playerContext, type TurnEvent } from './city';
import { declareWar, isHostile, makePeace, relation } from './diplomacy';
import { addUnit, type GameState, newPlayer, Orders, type Player, ROUTE_MIN_DISTANCE } from './game';
import { tileDistance, tilesAround } from './hex';
import { isMajor } from './players';
import { buyBlocker } from './purchase';
import { religionById } from './religion';
import { BUILDINGS, BuildingId } from './rules/buildings';
import {
  CITY_STATE_BONUS, CITY_STATE_KINDS, CITY_STATE_NAMES, cityStateDefenders, type CityStateKind, CONQUEST_PENALTY, INFLUENCE_ALLY,
  INFLUENCE_DRIFT, INFLUENCE_FRIEND, INFLUENCE_MAX, INFLUENCE_MIN, QUEST_CAMP_RANGE, QUEST_PAUSE_MAX, QUEST_PAUSE_MIN, QUEST_REWARD,
  QUEST_TURNS, WAR_PENALTY_OTHERS,
} from './rules/cityStates';
import { PLAYER_COLOR_COUNT } from './rules/leaders';
import { ProcessId } from './rules/processes';
import { canResearch, TECHS, techCost } from './rules/techs';
import { isNaval, UNIT_TYPES, UnitTypeId } from './rules/units';
import { Rng } from './rng';

export type Quest =
  /** Destroy the raider camp on `tile`. */
  | { kind: 'camp'; tile: number; until: number }
  /** Establish a trade route to the city-state. */
  | { kind: 'route'; until: number }
  /** Complete the world wonder `building`. */
  | { kind: 'wonder'; building: number; until: number }
  /** Bring your religion to the city-state (`from` = its religion when the quest was issued, -1 = none). */
  | { kind: 'religion'; from: number; until: number };

export interface CityStateData {
  kind: CityStateKind;
  /** Influence per player ID (only civilizations collect any). */
  influence: number[];
  /** Current ally (player ID) or -1. */
  ally: number;
  quest: Quest | null;
  /** From this turn on a new quest may be issued. */
  nextQuest: number;
  /** Turn of the last gifted unit per player ID (martial city-states). */
  lastUnit: number[];
}

export type CityStateStatus = 'angry' | 'neutral' | 'friend' | 'ally';

/** Extra colors (slots from PLAYER_COLOR_COUNT on) for city-states once the civilizations' colors are used up. */
export const CITY_STATE_EXTRA_COLORS = 6;

// --- Setup ---------------------------------------------------------------------------------------------------------

/**
 * Adds the city-states as players behind the raiders and founds their cities right away (2 warriors each).
 * Names and kinds by seed; kinds are spread evenly.
 */
export function placeCityStates(state: GameState, sites: readonly number[]): void {
  if (!sites.length) return;
  const rng = new Rng(state.options.seed ^ 0x5c17e5);
  const n = state.map.width * state.map.height;
  const names = shuffle(CITY_STATE_NAMES.slice(), rng);
  const kinds = shuffle(CITY_STATE_KINDS.slice(), rng);
  const used = new Set(state.players.map((p) => p.color).filter((c): c is number => c !== undefined));
  const total = state.players.length + sites.length;
  sites.forEach((tile, k) => {
    const id = state.players.length;
    let color = 0;
    while (used.has(color) && color < PLAYER_COLOR_COUNT + CITY_STATE_EXTRA_COLORS - 1) color++;
    used.add(color);
    const p: Player = {
      ...newPlayer(id, n, names[k % names.length], false),
      color,
      rate: 0, // all trade becomes gold (city-states don't research, they catch up)
      cityState: {
        kind: kinds[k % kinds.length], influence: new Array(total).fill(0), ally: -1, quest: null,
        nextQuest: 10 + rng.int(QUEST_PAUSE_MAX), lastUnit: new Array(total).fill(0),
      },
    };
    state.players.push(p);
    const city = foundCity(state, id, tile);
    city.name = p.name;
    for (let i = 0; i < 2; i++) addUnit(state, id, UnitTypeId.Warrior, tile).orders = Orders.Fortify;
    for (const t of tilesAround(state.map, tile, 3)) p.explored[t] = 1;
  });
  // Influence arrays cover every player (also those added after them).
  for (const p of state.players) {
    if (!p.cityState) continue;
    p.cityState.influence.length = state.players.length;
    p.cityState.lastUnit.length = state.players.length;
    p.cityState.influence.fill(0);
    p.cityState.lastUnit.fill(0);
  }
  // No tribal village right next to a city-state.
  state.villages = state.villages.filter((v) => !sites.some((s) => tileDistance(state.map, s, v) < 3));
}

function shuffle<T>(a: T[], rng: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --- Influence -----------------------------------------------------------------------------------------------------

export function cityStates(state: GameState): Player[] {
  return state.players.filter((p) => p.cityState && p.alive);
}

export function influenceOf(state: GameState, cs: number, pid: number): number {
  return state.players[cs].cityState?.influence[pid] ?? 0;
}

export function cityStateStatus(state: GameState, cs: number, pid: number): CityStateStatus {
  const d = state.players[cs].cityState;
  if (!d) return 'neutral';
  if (d.ally === pid) return 'ally';
  const v = d.influence[pid] ?? 0;
  if (relation(state, cs, pid).war || v < 0) return 'angry';
  return v >= INFLUENCE_FRIEND ? 'friend' : 'neutral';
}

/** Change influence (clamped) and report a friendship gained or lost; the ally is recomputed. */
export function addInfluence(state: GameState, cs: number, pid: number, delta: number, events: TurnEvent[]): void {
  const d = state.players[cs].cityState;
  if (!d || !isMajor(state.players[pid]) || delta === 0) return;
  const before = cityStateStatus(state, cs, pid);
  d.influence[pid] = Math.max(INFLUENCE_MIN, Math.min(INFLUENCE_MAX, (d.influence[pid] ?? 0) + delta));
  updateAlly(state, cs, events);
  const after = cityStateStatus(state, cs, pid);
  if (before === after || after === 'ally' || before === 'ally') return;
  if (after === 'friend') events.push({ player: pid, msg: msg('event.cityStateFriend', { cs: { player: cs } }), tile: capitalTile(state, cs) });
  else if (before === 'friend') events.push({ player: pid, msg: msg('event.cityStateFriendLost', { cs: { player: cs } }), tile: capitalTile(state, cs) });
}

/** Ally = most influence at or above INFLUENCE_ALLY, not at war; on a tie the current ally stays. */
export function updateAlly(state: GameState, cs: number, events: TurnEvent[]): void {
  const d = state.players[cs].cityState;
  if (!d) return;
  let best = -1;
  let bestV = -Infinity;
  for (const p of state.players) {
    if (!isMajor(p) || !p.alive || relation(state, cs, p.id).war) continue;
    const v = d.influence[p.id] ?? 0;
    if (v < INFLUENCE_ALLY) continue;
    if (v > bestV || (v === bestV && p.id === d.ally)) {
      best = p.id;
      bestV = v;
    }
  }
  if (best === d.ally) return;
  const old = d.ally;
  d.ally = best;
  const tile = capitalTile(state, cs);
  if (old >= 0) events.push({ player: old, msg: msg('event.cityStateAllyLost', { cs: { player: cs } }), tile });
  if (best >= 0) events.push({ player: best, msg: msg('event.cityStateAlly', { cs: { player: cs } }), tile });
}

/** A civilization declares war on a city-state: it is furious, the other city-states grow wary. */
export function onWarOnCityState(state: GameState, aggressor: number, cs: number, events: TurnEvent[]): void {
  const d = state.players[cs].cityState;
  if (!d || !isMajor(state.players[aggressor])) return;
  addInfluence(state, cs, aggressor, INFLUENCE_MIN - (d.influence[aggressor] ?? 0), events);
  for (const o of cityStates(state)) {
    if (o.id !== cs && relation(state, o.id, aggressor).met) addInfluence(state, o.id, aggressor, -WAR_PENALTY_OTHERS, events);
  }
}

/** A civilization conquered a city-state: all other city-states trust it less. */
export function onCityStateConquered(state: GameState, conqueror: number, events: TurnEvent[]): void {
  if (!isMajor(state.players[conqueror])) return;
  for (const o of cityStates(state)) addInfluence(state, o.id, conqueror, -CONQUEST_PENALTY, events);
}

/** Gift gold: influence by amount and game progress (giftInfluence). */
export function giftGold(state: GameState, pid: number, cs: number, gold: number, gain: number, events: TurnEvent[]): void {
  state.players[pid].gold -= gold;
  state.players[cs].gold += gold;
  addInfluence(state, cs, pid, gain, events);
  events.unshift({ player: pid, msg: msg('event.cityStateGift', { cs: { player: cs }, gold, influence: gain }), tile: capitalTile(state, cs) });
}

function capitalTile(state: GameState, pid: number): number {
  return state.cities.find((c) => c.owner === pid)?.tile ?? -1;
}

function capitalOf(state: GameState, pid: number): City | undefined {
  const own = state.cities.filter((c) => c.owner === pid);
  return own.find((c) => c.buildings.includes(BuildingId.Palace)) ?? own[0];
}

// --- Quests ----------------------------------------------------------------------------------------------------------

export function questMsg(state: GameState, cs: number, q: Quest): Msg {
  const city = state.cities.find((c) => c.owner === cs)?.name ?? state.players[cs].name;
  switch (q.kind) {
    case 'camp': return msg('quest.camp', { city });
    case 'route': return msg('quest.route', { city, min: ROUTE_MIN_DISTANCE });
    case 'wonder': return msg('quest.wonder', { building: { building: q.building } });
    case 'religion': return msg('quest.religion', { city });
  }
}

function metMajors(state: GameState, cs: number): Player[] {
  return state.players.filter((p) => isMajor(p) && p.alive && relation(state, cs, p.id).met);
}

function completeQuest(state: GameState, cs: number, pid: number, events: TurnEvent[]): void {
  const d = state.players[cs].cityState!;
  const q = d.quest;
  d.quest = null;
  d.nextQuest = state.turn + QUEST_PAUSE_MIN + state.rng.int(QUEST_PAUSE_MAX - QUEST_PAUSE_MIN + 1);
  if (!q || !isMajor(state.players[pid]) || !relation(state, cs, pid).met || relation(state, cs, pid).war) return;
  events.push({ player: pid, msg: msg('event.cityStateQuestDone', { cs: { player: cs }, quest: { msg: questMsg(state, cs, q) }, influence: QUEST_REWARD }), tile: capitalTile(state, cs) });
  for (const o of metMajors(state, cs)) {
    if (o.id !== pid) events.push({ player: o.id, msg: msg('event.cityStateQuestTaken', { cs: { player: cs }, by: { player: pid } }), tile: -1 });
  }
  addInfluence(state, cs, pid, QUEST_REWARD, events);
}

function cancelQuest(state: GameState, cs: number): void {
  const d = state.players[cs].cityState!;
  d.quest = null;
  d.nextQuest = state.turn + QUEST_PAUSE_MIN;
}

/** Hook: a camp was destroyed by `owner`. */
export function onCampRazed(state: GameState, owner: number, tile: number, events: TurnEvent[]): void {
  for (const cs of cityStates(state)) {
    const q = cs.cityState!.quest;
    if (q?.kind !== 'camp' || q.tile !== tile) continue;
    if (isMajor(state.players[owner])) completeQuest(state, cs.id, owner, events);
    else cancelQuest(state, cs.id);
  }
}

/** Hook: `owner` established a trade route to `target`. */
export function onRouteEstablished(state: GameState, owner: number, target: City, events: TurnEvent[]): void {
  const q = state.players[target.owner].cityState?.quest;
  if (q?.kind === 'route') completeQuest(state, target.owner, owner, events);
}

function questCandidates(state: GameState, cs: Player, city: City): Quest[] {
  const until = state.turn + QUEST_TURNS;
  const out: Quest[] = [];
  const camp = state.camps
    .filter((c) => tileDistance(state.map, c.tile, city.tile) <= QUEST_CAMP_RANGE)
    .sort((a, b) => tileDistance(state.map, a.tile, city.tile) - tileDistance(state.map, b.tile, city.tile))[0];
  if (camp) out.push({ kind: 'camp', tile: camp.tile, until });
  const met = metMajors(state, cs.id);
  if (met.some((p) => state.cities.some((c) => c.owner === p.id && tileDistance(state.map, c.tile, city.tile) >= ROUTE_MIN_DISTANCE))) {
    out.push({ kind: 'route', until });
  }
  const built = new Set(state.cities.flatMap((c) => c.buildings));
  const wonders = BUILDINGS.map((b, id) => ({ b, id }))
    .filter(({ b, id }) => b.wonder && !b.project && b.buildable && !built.has(id) && b.tech !== null && met.some((p) => p.techs[b.tech!]));
  if (wonders.length) out.push({ kind: 'wonder', building: wonders[state.rng.int(wonders.length)].id, until });
  if (state.religions.some((r) => r.id !== city.religion && met.some((p) => p.id === r.founder))) {
    out.push({ kind: 'religion', from: city.religion ?? -1, until });
  }
  return out;
}

function questTurn(state: GameState, cs: Player, city: City, events: TurnEvent[]): void {
  const d = cs.cityState!;
  const q = d.quest;
  if (q) {
    if (state.turn > q.until) cancelQuest(state, cs.id);
    else if (q.kind === 'camp' && !state.camps.some((c) => c.tile === q.tile)) cancelQuest(state, cs.id);
    else if (q.kind === 'wonder') {
      const holder = state.cities.find((c) => c.buildings.includes(q.building));
      if (holder) {
        if (isMajor(state.players[holder.owner])) completeQuest(state, cs.id, holder.owner, events);
        else cancelQuest(state, cs.id);
      }
    } else if (q.kind === 'religion' && city.religion !== undefined && city.religion !== q.from) {
      const founder = religionById(state, city.religion)?.founder;
      if (founder !== undefined) completeQuest(state, cs.id, founder, events);
      else cancelQuest(state, cs.id);
    }
    return;
  }
  if (state.turn < d.nextQuest) return;
  const options = questCandidates(state, cs, city);
  if (!options.length) {
    d.nextQuest = state.turn + QUEST_PAUSE_MIN;
    return;
  }
  d.quest = options[state.rng.int(options.length)];
  for (const p of metMajors(state, cs.id)) {
    if (relation(state, cs.id, p.id).war) continue;
    events.push({ player: p.id, msg: msg('event.cityStateQuest', { cs: { player: cs.id }, quest: { msg: questMsg(state, cs.id, d.quest) } }), tile: city.tile });
  }
}

// --- Turn ------------------------------------------------------------------------------------------------------------

/** One turn of all city-states (after the civilizations' AI, before the economy). */
export function cityStatesTurn(state: GameState, out: Out): void {
  for (const cs of cityStates(state)) {
    const city = state.cities.find((c) => c.owner === cs.id);
    if (!city) continue;
    catchUpResearch(state, cs);
    syncWars(state, cs, out.events);
    manageCity(state, cs, city, out);
    moveUnits(state, cs, city, out);
    drift(state, cs, out.events);
    giveBonuses(state, cs, city, out.events);
    questTurn(state, cs, city, out.events);
  }
}

/** City-states don't research: they learn a technology per turn that half of the civilizations know. */
function catchUpResearch(state: GameState, cs: Player): void {
  const majors = state.players.filter((p) => isMajor(p) && p.alive);
  const need = Math.max(1, Math.ceil(majors.length / 2));
  let best = -1;
  for (let id = 0; id < TECHS.length; id++) {
    if (cs.techs[id] || !canResearch(cs.techs, id)) continue;
    if (majors.filter((p) => p.techs[id]).length < need) continue;
    if (best < 0 || techCost(id) < techCost(best)) best = id;
  }
  if (best >= 0) cs.techs[best] = 1;
}

/**
 * The ally's wars are the city-state's wars (against civilizations it has met); a war it joined that way ends
 * as soon as the ally makes peace or is no longer its ally.
 */
function syncWars(state: GameState, cs: Player, events: TurnEvent[]): void {
  const ally = cs.cityState!.ally;
  for (const x of state.players) {
    if (!isMajor(x) || !x.alive || x.id === ally) continue;
    const r = relation(state, cs.id, x.id);
    const allyAtWar = ally >= 0 && relation(state, ally, x.id).war;
    if (allyAtWar && !r.war && r.met) declareWar(state, cs.id, x.id, events);
    else if (!allyAtWar && r.war && r.aggressor === cs.id) makePeace(state, cs.id, x.id, events);
  }
}

function defendersIn(state: GameState, pid: number, tile: number): number {
  return state.units.filter((u) => u.owner === pid && u.tile === tile && isMilitary(u.type)).length;
}

function threatened(state: GameState, cs: Player, city: City): boolean {
  return state.units.some((u) => u.owner !== cs.id && isMilitary(u.type) && isHostile(state, cs.id, u.owner) &&
    tileDistance(state.map, u.tile, city.tile) <= 5);
}

function bestDefender(items: BuildItem[]): BuildItem | null {
  let best: BuildItem | null = null;
  let score = -Infinity;
  for (const i of items) {
    if (i.kind !== 'unit' || !isMilitary(i.id) || isNaval(i.id)) continue;
    const t = UNIT_TYPES[i.id];
    const s = t.strength + (t.cityDefense ?? 0) / 25 - t.cost / 100;
    if (s > score) {
      score = s;
      best = i;
    }
  }
  return best;
}

/** Simple building value for city-states: culture, growth, mood, defense – no wonders, projects or faith. */
function buildingWorth(id: number, c: City): number {
  const b = BUILDINGS[id];
  if (b.wonder || b.project) return 0;
  const v = b.culture * 2 + b.mood * (c.size >= 4 ? 3 : 1) + b.supply * (c.size >= 4 ? 2 : 0.5) + b.keepFood * 10 + b.defense * 0.06 +
    ((b.goldPct ?? 0) + (b.prodPct ?? 0)) * 0.05 * Math.max(1, c.size / 3);
  return (v / Math.max(20, b.cost)) * 40;
}

function chooseBuild(state: GameState, cs: Player, c: City, danger: boolean): BuildItem | null {
  const items = availableItems(state, c, playerContext(state, cs.id));
  if (defendersIn(state, cs.id, c.tile) < cityStateDefenders(c.size, danger)) {
    const u = bestDefender(items);
    if (u) return u;
  }
  const workers = state.units.filter((u) => u.owner === cs.id && UNIT_TYPES[u.type].canWork && !isNaval(u.type)).length;
  if (workers === 0 && c.size >= 2) {
    const w = items.find((i) => i.kind === 'unit' && i.id === UnitTypeId.Worker);
    if (w) return w;
  }
  let best: BuildItem | null = null;
  let bestV = 0.5;
  for (const i of items) {
    if (i.kind !== 'building') continue;
    const v = buildingWorth(i.id, c);
    if (v > bestV) {
      bestV = v;
      best = i;
    }
  }
  return best ?? items.find((i) => i.kind === 'process' && i.id === ProcessId.Wealth) ?? null;
}

function manageCity(state: GameState, cs: Player, c: City, out: Out): void {
  const danger = threatened(state, cs, c);
  const converting = c.queue.length === 1 && c.queue[0].kind === 'process';
  if (!c.queue.length || converting) {
    const item = chooseBuild(state, cs, c, danger);
    if (item && !(converting && item.kind === 'process')) run(state, cs.id, { type: 'build', city: c.id, item, append: false }, out);
  }
  // Short of defenders under threat: buy the one being built.
  const item = c.queue[0];
  if (danger && item?.kind === 'unit' && isMilitary(item.id) && defendersIn(state, cs.id, c.tile) < cityStateDefenders(c.size, true) &&
    !buyBlocker(state, c)) {
    run(state, cs.id, { type: 'buy', city: c.id }, out);
  }
}

/** Garrison stays fortified; other units fight enemies close to the city and otherwise return home. */
function moveUnits(state: GameState, cs: Player, c: City, out: Out): void {
  const need = cityStateDefenders(c.size, threatened(state, cs, c));
  let garrison = 0;
  for (const u of state.units.filter((x) => x.owner === cs.id)) {
    if (!state.units.includes(u)) continue;
    const t = UNIT_TYPES[u.type];
    if (t.canWork) {
      if (!u.auto) run(state, cs.id, { type: 'automate', unit: u.id }, out);
      continue;
    }
    if (!isMilitary(u.type)) continue;
    if (u.tile === c.tile && garrison < need) {
      garrison++;
      if (u.orders !== Orders.Fortify) run(state, cs.id, { type: 'fortify', unit: u.id }, out);
      continue;
    }
    if (u.moves <= 0) continue;
    const enemies = state.units
      .filter((o) => o.owner !== cs.id && isHostile(state, cs.id, o.owner) && cs.visible[o.tile] && tileDistance(state.map, o.tile, c.tile) <= 3)
      .map((o) => o.tile)
      .filter((tile) => tileDistance(state.map, u.tile, tile) <= Math.max(1, t.range))
      .sort((a, b) => attackOdds(state, u, b) - attackOdds(state, u, a));
    if (enemies.length && attackOdds(state, u, enemies[0]) >= 0.55) {
      run(state, cs.id, { type: 'attack', unit: u.id, target: enemies[0] }, out);
      continue;
    }
    if (tileDistance(state.map, u.tile, c.tile) > 1) moveTo(state, u, c.tile, out);
    else if (u.orders === Orders.None) run(state, cs.id, { type: 'fortify', unit: u.id }, out);
  }
}

/** Influence moves towards 0 (at war, anger does not fade). */
function drift(state: GameState, cs: Player, events: TurnEvent[]): void {
  const d = cs.cityState!;
  for (const p of state.players) {
    if (!isMajor(p) || !p.alive) continue;
    const v = d.influence[p.id] ?? 0;
    if (v > 0) addInfluence(state, cs.id, p.id, -Math.min(v, INFLUENCE_DRIFT), events);
    else if (v < 0 && !relation(state, cs.id, p.id).war) addInfluence(state, cs.id, p.id, Math.min(-v, INFLUENCE_DRIFT), events);
  }
  updateAlly(state, cs.id, events);
}

function giveBonuses(state: GameState, cs: Player, city: City, events: TurnEvent[]): void {
  const d = cs.cityState!;
  for (const p of state.players) {
    if (!isMajor(p) || !p.alive) continue;
    const status = cityStateStatus(state, cs.id, p.id);
    if (status !== 'friend' && status !== 'ally') continue;
    const bonus = CITY_STATE_BONUS[d.kind][status];
    const capital = capitalOf(state, p.id);
    if (!capital) continue;
    if (bonus.food) capital.foodStored += bonus.food;
    if (bonus.allyFoodOthers) for (const c of state.cities) if (c.owner === p.id && c !== capital) c.foodStored += bonus.allyFoodOthers;
    if (bonus.culture) capital.culture += bonus.culture;
    if (bonus.gold) p.gold += bonus.gold;
    if (bonus.unitEvery && state.turn - (d.lastUnit[p.id] ?? 0) >= bonus.unitEvery) {
      const items = availableItems(state, city, playerContext(state, cs.id));
      let type = -1;
      for (const i of items) if (i.kind === 'unit' && isMilitary(i.id) && (type < 0 || power(i.id) > power(type))) type = i.id;
      if (type < 0) continue;
      d.lastUnit[p.id] = state.turn;
      const home = state.cities.filter((c) => c.owner === p.id)
        .sort((a, b) => tileDistance(state.map, a.tile, city.tile) - tileDistance(state.map, b.tile, city.tile))[0];
      addUnit(state, p.id, type, home.tile);
      events.push({ player: p.id, msg: msg('event.cityStateUnit', { cs: { player: cs.id }, unit: { unit: type }, city: home.name }), tile: home.tile });
    }
  }
}
