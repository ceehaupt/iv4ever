import { cityStateStatus, questMsg } from '../sim/cityStates';
import { GIFT_AMOUNTS, giftInfluence } from '../sim/rules/cityStates';
import { isMajor } from '../sim/players';
import { type Msg, msg } from '../i18n/msg';
import { buyBlocker, buyPrice } from '../sim/purchase';
import { peopleOf, playerTraits, unitForPeople } from '../sim/rules/leaders';
import type { CityView, GameMode, GameView, MapLayers, NewGameOptions, PlayerView } from '../protocol';
import { type GameMap, MAP_FIELDS } from '../sim/map';
import { MEMORY_FIELDS, type SeenCity, wallsOf } from '../sim/memory';
import { Dir, neighborOf } from '../sim/hex';
import { availableItems, lockedUnits, buildCost, type City, cityReport, playerContext, type PlayerContext, cultureToNextRadius, foodToGrow, knowsFn, tradeNetwork, type TurnEvent, workableTiles } from '../sim/city';
import { currentResearch, economy, type GameState, type MoveEvent } from '../sim/game';
import { eraOfTechs } from '../sim/rules/eras';
import { xpForLevel } from '../sim/rules/veterancy';
import { awardChoices, awardProgress, rankOf } from '../sim/veterancy';
import { type CombatEvent, cityDefenseAt } from '../sim/war';
import { asDeal, attitude, attitudeLabel, canGive, isDemand, militaryPower, type Proposal, relation, type TradeItem } from '../sim/diplomacy';
import { DEFAULT_TURN_LIMIT, progress, score } from '../sim/victory';
import { TECHS } from '../sim/rules/techs';
import { jobTurns } from '../sim/work';
import { upgradeOption } from '../sim/upgrade';
import { BuildingId } from '../sim/rules/buildings';
import { maxMoves } from '../sim/rules/units';
import { cityPollution } from '../sim/environment';
import { faithPerTurn, foundBlocker, religionById, stateReligion } from '../sim/religion';

/**
 * A player's view of the game state – shared by the worker (single player, hotseat) and the server.
 * Pure: no DOM, no worker, no I/O.
 */

/** Frame the host (worker/server) contributes to the view. */
export interface ViewContext {
  mode: GameMode;
  /** Human players (ids). */
  humans: number[];
  /** Humans who have not ended the turn yet (online only). */
  waitingFor: number[];
  /** Development only (local): map layers unfiltered (key X). The server never sets this. */
  revealAll?: boolean;
}

/** Result of a command or a turn processing, as far as a player may learn about it. */
export interface Outcome {
  moves: MoveEvent[];
  events: TurnEvent[];
  combats: CombatEvent[];
}

/** A foreign city in the fog, as last seen. */
function seenCityView(s: GameState, tile: number, c: SeenCity): CityView {
  return {
    id: c.id, owner: c.owner, name: c.name, tile, size: c.size, capital: c.capital, defense: c.defense,
    religion: religionById(s, c.religion ?? undefined)?.name ?? null, holy: c.holy, era: c.era, walls: c.walls ?? 0,
  };
}

/** Cities from `viewer`'s point of view: own ones with all details, visible foreign ones current, foreign ones in the fog as last seen. */
function citiesFor(s: GameState, viewer: number, revealAll: boolean): CityView[] {
  const p = s.players[viewer];
  const mem = p.memory;
  // Computed once for all own cities (path search over the map).
  const net = tradeNetwork(s, viewer, knowsFn(s, viewer)).connected;
  if (!mem || revealAll) return s.cities.map((c) => cityView(s, c, viewer, net)).filter((c): c is CityView => c !== null);
  const out: CityView[] = [];
  for (const c of s.cities) if (c.owner === viewer || p.visible[c.tile]) out.push(cityView(s, c, viewer, net)!);
  for (const key of Object.keys(mem.cities)) {
    const tile = Number(key);
    if (!p.visible[tile]) out.push(seenCityView(s, tile, mem.cities[tile]));
  }
  return out;
}

/** A city from `viewer`'s point of view with its current state: own ones with all details, foreign ones only on explored tiles. */
export function cityView(s: GameState, c: City, viewer: number, net?: Set<number>): CityView | null {
  const explored = s.players[viewer].explored;
  if (c.owner !== viewer && !explored[c.tile]) return null;
  const base = {
    id: c.id, owner: c.owner, name: c.name, tile: c.tile, size: c.size, capital: c.buildings.includes(BuildingId.Palace),
    defense: cityDefenseAt(s, c.tile) ?? 0,
    religion: religionById(s, c.religion)?.name ?? null,
    holy: s.religions.some((r) => r.holyCity === c.id),
    era: eraOfTechs(s.players[c.owner].techs),
    walls: wallsOf(c.buildings),
  };
  if (c.owner !== viewer) return base;
  const report = cityReport(s, c);
  const item = c.queue[0];
  return {
    ...base,
    own: {
      foodStored: c.foodStored,
      connected: (net ?? tradeNetwork(s, viewer, knowsFn(s, viewer)).connected).has(c.id),
      pollution: cityPollution(c),
      prodStored: c.prodStored,
      culture: c.culture,
      cultureToNext: cultureToNextRadius(c),
      queue: c.queue.map((q) => ({ ...q })),
      buildings: c.buildings.slice(),
      worked: c.worked.slice(),
      locked: c.locked.slice(),
      workable: workableTiles(s, c),
      available: availableItems(s, c),
      lockedUnits: lockedUnits(s, c),
      report,
      turnsToGrow:
        report.surplus > 0 ? Math.max(1, Math.ceil((foodToGrow(c.size) - c.foodStored) / report.surplus)) : null,
      turnsToBuild:
        item && item.kind !== 'process' && report.yields.prod > 0 ? Math.max(1, Math.ceil((buildCost(item, playerTraits(s.players[c.owner])) - c.prodStored) / report.yields.prod)) : null,
      producing: item
        ? {
          item: item.kind === 'unit' ? { kind: 'unit', id: unitForPeople(peopleOf(s.players[c.owner]), item.id) } : item,
          cost: buildCost(item, playerTraits(s.players[c.owner])),
        }
        : null,
      buy: { price: buyPrice(s, c), bought: c.bought === s.turn, blocker: buyBlocker(s, c) },
      routes: s.routes
        .filter((r) => r.from === c.id || r.to === c.id)
        .map((r) => {
          const other = s.cities.find((x) => x.id === (r.from === c.id ? r.to : r.from));
          return `${r.from === c.id ? '→' : '←'} ${other?.name ?? '?'}`;
        }),
    },
  };
}

/** River bits that belong to the tile itself (E, SW, SE – see sim/map.ts). */
const OWNED_RIVER_DIRS = [Dir.E, Dir.SW, Dir.SE];

/**
 * Map layers from `viewer`'s point of view: visible tiles with their current state, explored ones with the last seen
 * state (sim/memory.ts), unknown ones are 0. Rivers on unknown tiles are only kept on edges to explored tiles
 * (those can be seen from the border).
 */
export function maskedLayers(s: GameState, viewer: number, revealAll = false): MapLayers {
  const m = s.map;
  const n = m.width * m.height;
  const p = s.players[viewer];
  const explored = p.explored;
  const visible = p.visible;
  const mem = p.memory;
  const out = {} as Record<(typeof MAP_FIELDS)[number], Uint8Array>;
  for (const f of MAP_FIELDS) out[f] = revealAll ? m[f].slice() : new Uint8Array(n);
  if (revealAll) return out;
  for (let i = 0; i < n; i++) {
    if (explored[i]) {
      for (const f of MAP_FIELDS) out[f][i] = m[f][i];
      if (mem && !visible[i]) for (const f of MEMORY_FIELDS) out[f][i] = mem[f][i];
      continue;
    }
    const r = m.river[i];
    if (!r) continue;
    let keep = 0;
    for (const d of OWNED_RIVER_DIRS) {
      if (!(r & (1 << d))) continue;
      const nb = neighborOf(m, i, d);
      if (nb >= 0 && explored[nb]) keep |= 1 << d;
    }
    out.river[i] = keep;
  }
  return out;
}

/** Map for the main thread: only what is explored; `seed` replaces the world seed (only for rendering noise). */
export function maskedMap(s: GameState, viewer: number, seed: number, revealAll = false): GameMap {
  const m = s.map;
  return { width: m.width, height: m.height, wrapX: m.wrapX, seed, ...maskedLayers(s, viewer, revealAll) };
}

/** Game options for the main thread; without the seed if the map must stay secret (server). */
export function publicOptions(options: GameState['options'], hideSeed: boolean): NewGameOptions {
  const o = { ...options } as NewGameOptions;
  if (hideSeed) o.seed = 0;
  return o;
}

/** Players from `viewer`'s point of view: unknown civilizations without name, leader and emblem (the color stays – borders are visible). */
function playerView(s: GameState, viewer: number, pl: GameState['players'][number]): PlayerView {
  const known = pl.id === viewer || !!pl.barbarian || relation(s, viewer, pl.id).met;
  const color = pl.color ?? pl.slot;
  // The lobby name of a human is public (lobby, chat) – only the civilization stays hidden.
  if (!known) return { id: pl.id, name: 'Unknown civilization', human: false, barbarian: false, alive: pl.alive, color, unknown: true, ...(pl.user ? { user: pl.user } : {}) };
  return {
    id: pl.id, name: pl.name, human: pl.human, barbarian: !!pl.barbarian, alive: pl.alive,
    // Humans: only a custom name (the browser names the civilization's leader in its language from slot/ruler).
    leader: pl.leaderName ?? pl.persona?.leader,
    slot: pl.slot, ruler: pl.ruler, color,
    ...(pl.user ? { user: pl.user } : {}), ...(pl.peopleName ? { peopleName: pl.peopleName } : {}),
    ...(pl.numbered ? { numbered: true } : {}), ...(pl.aiTakeover ? { aiTakeover: true } : {}),
    ...(pl.cityState ? { cityState: pl.cityState.kind } : {}),
  };
}

/** Everything `viewer` may see of the game state (fog of war). Typed arrays are freshly created. */
export function buildView(s: GameState, viewer: number, ctx: ViewContext): GameView {
  const p = s.players[viewer];
  const n = s.map.width * s.map.height;
  const fog = new Uint8Array(n);
  for (let i = 0; i < n; i++) fog[i] = p.visible[i] ? 2 : p.explored[i] ? 1 : 0;
  const tileOwner = new Int16Array(n);
  const mem = ctx.revealAll ? undefined : p.memory;
  for (let i = 0; i < n; i++) tileOwner[i] = !p.explored[i] ? -1 : mem && !p.visible[i] ? mem.owner[i] : s.tileOwner[i];
  const econ = economy(s, viewer);
  let ownCtx: PlayerContext | undefined; // for upgrades, only built when the viewer has units
  // Map layers: show the real state only on explored tiles.
  const layers = maskedLayers(s, viewer, ctx.revealAll);
  return {
    turn: s.turn,
    history: s.history.filter((event) => event.player === viewer),
    tileOwner,
    cities: citiesFor(s, viewer, !!ctx.revealAll),
    economy: { ...econ, gold: p.gold, researchTotal: p.research, rate: p.rate },
    research: {
      known: [...p.techs.keys()].filter((t) => p.techs[t]),
      goal: p.goal,
      current: currentResearch(s, viewer),
      progress: p.research,
      perTurn: econ.research,
    },
    layers,
    human: viewer,
    mode: ctx.mode,
    humans: ctx.humans.slice(),
    waitingFor: ctx.waitingFor.slice(),
    fog,
    players: s.players.map((pl) => playerView(s, viewer, pl)),
    units: s.units
      .filter((u) => u.owner === viewer || p.visible[u.tile])
      .map((u) => ({
        id: u.id,
        type: u.type,
        owner: u.owner,
        tile: u.tile,
        moves: u.moves,
        maxMoves: maxMoves(u.type),
        orders: u.orders,
        path: u.owner === viewer && u.path ? u.path.slice() : null,
        job:
          u.owner === viewer && u.job
            ? { kind: u.job, progress: Math.floor(s.jobs[`${u.tile}:${u.job}`] ?? 0), turns: jobTurns(u.job) }
            : null,
        hp: u.hp,
        xp: u.xp,
        rank: rankOf(u),
        awards: u.awards.slice(),
        xpNext: xpForLevel(u.level + 1),
        awardChoices: u.owner === viewer ? awardChoices(u) : [],
        picks: u.owner === viewer ? u.picks : 0,
        progress: u.owner === viewer ? awardProgress(u) : [],
        carriedBy: u.carriedBy ?? null,
        auto: u.owner === viewer && u.auto === true,
        upgrade: u.owner === viewer ? upgradeOption(s, u, (ownCtx ??= playerContext(s, viewer))) : null,
      })),
    camps: mem
      ? [...s.camps.filter((c) => p.visible[c.tile]).map((c) => c.tile), ...mem.camps.filter((t) => !p.visible[t])]
      : s.camps.filter((c) => p.explored[c.tile]).map((c) => c.tile),
    villages: mem
      ? [...s.villages.filter((t) => p.visible[t]), ...(mem.villages ?? []).filter((t) => !p.visible[t])]
      : s.villages.filter((t) => p.explored[t]),
    barbarian: s.barbarian,
    doctrines: { active: p.doctrines.slice(), upheaval: p.upheaval },
    religion: {
      faith: p.faith ?? 0,
      faithPerTurn: faithPerTurn(s, viewer),
      foundBlocker: foundBlocker(s, viewer),
      state: religionById(s, stateReligion(s, viewer))?.name ?? null,
      religions: s.religions.map((r) => ({
        id: r.id, name: r.name, founder: r.founder === viewer || relation(s, viewer, r.founder).met ? r.founder : null, tenet: r.tenet,
        cities: s.cities.filter((c) => c.religion === r.id).length, own: r.founder === viewer,
      })),
    },
    diplomacy: {
      civs: s.players
        .filter((o) => o.id !== viewer && isMajor(o) && o.alive && relation(s, viewer, o.id).met)
        .map((o) => {
          const r = relation(s, viewer, o.id);
          const att = attitude(s, o.id, viewer);
          // Cities one can ask for: only those the viewer has seen.
          const tradableCities = (giver: number, receiver: number) => s.cities
            .filter((c) => (giver === viewer || p.explored[c.tile]) && canGive(s, giver, receiver, { kind: 'city', city: c.id }))
            .map((c) => ({ id: c.id, name: c.name, size: c.size }));
          const techs = (giver: number, receiver: number) =>
            TECHS.map((_, id) => id).filter((id) => canGive(s, giver, receiver, { kind: 'tech', tech: id }));
          return {
            id: o.id, name: o.name, leader: o.persona?.leader ?? '', war: r.war, openBorders: r.openBorders, alliance: !!r.alliance,
            attitude: att, attitudeLabel: attitudeLabel(att),
            powerRatio: militaryPower(s, o.id) / Math.max(1, militaryPower(s, viewer)), gold: o.gold,
            techsToGet: techs(o.id, viewer), techsToGive: techs(viewer, o.id),
            citiesToGet: tradableCities(o.id, viewer), citiesToGive: tradableCities(viewer, o.id),
            treaties: s.diplomacy.treaties.filter((t) => (t.from === viewer && t.to === o.id) || (t.from === o.id && t.to === viewer))
              .map((t) => ({ youPay: t.from === viewer, amount: t.amount, turnsLeft: t.turnsLeft })),
          };
        }),
      cityStates: s.players
        .filter((o) => o.cityState && o.alive && relation(s, viewer, o.id).met)
        .map((o) => {
          const d = o.cityState!;
          const ally = d.ally < 0 ? -1 : d.ally === viewer || relation(s, viewer, d.ally).met ? d.ally : -2;
          return {
            id: o.id, name: o.name, kind: d.kind, influence: d.influence[viewer] ?? 0, status: cityStateStatus(s, o.id, viewer),
            ally, allyInfluence: d.ally >= 0 ? d.influence[d.ally] ?? 0 : 0, war: relation(s, viewer, o.id).war,
            quest: d.quest ? questMsg(s, o.id, d.quest) : null,
            gifts: GIFT_AMOUNTS.map((gold) => ({ gold, influence: giftInfluence(gold, s.turn) })),
          };
        }),
      gold: p.gold,
      pending: s.diplomacy.pending.filter((x) => x.to === viewer).map((x) => {
        const text = proposalText(s, x.proposal);
        return {
          id: x.id, from: x.from, kind: x.proposal.kind, deal: asDeal(x.proposal), ultimatum: !!asDeal(x.proposal).ultimatum, counter: !!x.counter,
          answer: !!x.counter && !s.players[x.from].human,
          text: x.counter ? msg('diplo.counter', { text: { msg: text } }) : text,
        };
      }),
    },
    victory: {
      progress: progress(s, viewer),
      winner: s.winner,
      humanAlive: p.alive,
      ranking: s.players.filter((o) => isMajor(o) && o.alive && (o.id === viewer || relation(s, viewer, o.id).met))
        .map((o) => ({ id: o.id, name: o.id === viewer ? 'You' : o.name, score: score(s, o.id) }))
        .sort((a, b) => b.score - a.score),
      turnLimit: s.options.turnLimit ?? DEFAULT_TURN_LIMIT,
    },
  };
}

/** Transferable buffers of a view (for postMessage between worker and main thread). */
export function viewTransferables(v: GameView): ArrayBuffer[] {
  const out = [v.fog.buffer, v.tileOwner.buffer, ...Object.values(v.layers).map((a) => a.buffer)] as ArrayBuffer[];
  return out;
}

/** What `viewer` may learn about moves, events and combats. */
export function filterOutcome(s: GameState, viewer: number, o: Partial<Outcome>): Outcome {
  const visible = s.players[viewer].visible;
  return {
    // Show foreign moves only as far as they are within sight (otherwise steps in the fog reveal the route).
    moves: (o.moves ?? []).flatMap((m) => {
      if (m.owner === viewer) return [m];
      const steps = m.steps.filter((t) => visible[t]);
      return steps.length ? [{ ...m, steps }] : [];
    }),
    events: (o.events ?? []).filter((e) => e.player === viewer),
    combats: (o.combats ?? []).filter((c) => c.attackerOwner === viewer || c.defenderOwner === viewer || visible[c.tile] || visible[c.from]),
  };
}

export function itemText(s: GameState, i: TradeItem): Msg {
  switch (i.kind) {
    case 'gold':
      return msg('diplo.gold', { amount: i.amount });
    case 'goldPerTurn':
      return msg('diplo.goldPerTurn', { amount: i.amount, turns: i.turns });
    case 'tech':
      return msg('diplo.tech', { tech: { tech: i.tech } });
    case 'city':
      return msg('diplo.city', { city: s.cities.find((c) => c.id === i.city)?.name ?? '?' });
  }
}

/** Items joined with "and" (nested messages); empty = "nothing". */
function itemsText(s: GameState, items: TradeItem[]): Msg {
  if (!items.length) return msg('diplo.nothing');
  return items.map((i) => itemText(s, i)).reduce((a, b) => msg('diplo.and', { a: { msg: a }, b: { msg: b } }));
}

/** Readable content of an offer (from the recipient's point of view). */
export function proposalText(s: GameState, p: Proposal): Msg {
  const d = asDeal(p);
  const items = d.give.length > 0 || d.get.length > 0;
  if (isDemand(d)) return msg(d.ultimatum ? 'diplo.ultimatum' : 'diplo.demands', { get: { msg: itemsText(s, d.get) } });
  if (d.peace) return items ? msg('diplo.offersPeaceTerms', { give: { msg: itemsText(s, d.give) }, get: { msg: itemsText(s, d.get) } }) : msg('diplo.offersPeace');
  if (!items && d.alliance) return msg('diplo.offersAlliance');
  if (!items && d.openBorders) return msg('diplo.offersBorders');
  return msg('diplo.offersTrade', { give: { msg: itemsText(s, d.give) }, get: { msg: itemsText(s, d.get) } });
}
