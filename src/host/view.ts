import { PERSONAS, peopleOf, playerTraits, unitForPeople } from '../sim/rules/leaders';
import type { CityView, GameMode, GameView, MapLayers, NewGameOptions, PlayerView } from '../protocol';
import { type GameMap, MAP_FIELDS } from '../sim/map';
import { MEMORY_FIELDS, type SeenCity } from '../sim/memory';
import { Dir, neighborOf } from '../sim/hex';
import { availableItems, lockedUnits, buildCost, buildName, type City, cityReport, cultureToNextRadius, foodToGrow, type TurnEvent, workableTiles } from '../sim/city';
import { currentResearch, economy, type GameState, type MoveEvent } from '../sim/game';
import { eraOfTechs } from '../sim/rules/eras';
import { xpForLevel } from '../sim/rules/veterancy';
import { awardChoices, awardProgress, rankOf } from '../sim/veterancy';
import { type CombatEvent, cityDefenseAt } from '../sim/war';
import { attitude, attitudeLabel, canGive, militaryPower, type Proposal, relation, type TradeItem } from '../sim/diplomacy';
import { DEFAULT_TURN_LIMIT, progress, score } from '../sim/victory';
import { TECHS } from '../sim/rules/techs';
import { jobTurns } from '../sim/work';
import { BuildingId } from '../sim/rules/buildings';
import { maxMoves } from '../sim/rules/units';
import { cityPollution } from '../sim/environment';
import { faithPerTurn, foundBlocker, religionById, stateReligion, tenetOf } from '../sim/religion';

/**
 * Sicht eines Spielers auf den Spielzustand – gemeinsam für den Worker (Einzelspiel, Hotseat) und den Server.
 * Rein: kein DOM, kein Worker, keine Ein-/Ausgabe.
 */

/** Rahmen, den der Gastgeber (Worker/Server) zur Sicht beisteuert. */
export interface ViewContext {
  mode: GameMode;
  /** Menschliche Spieler (ids). */
  humans: number[];
  /** Menschen, die die Runde noch nicht beendet haben (nur online). */
  waitingFor: number[];
  /** Nur Entwicklung (lokal): Kartenebenen ungefiltert (Taste X). Der Server setzt das nie. */
  revealAll?: boolean;
}

/** Ergebnis eines Befehls oder einer Rundenauswertung, wie es ein Spieler erfahren darf. */
export interface Outcome {
  moves: MoveEvent[];
  events: TurnEvent[];
  combats: CombatEvent[];
}

/** Fremde Stadt im Nebel, wie zuletzt gesehen. */
function seenCityView(s: GameState, tile: number, c: SeenCity): CityView {
  return {
    id: c.id, owner: c.owner, name: c.name, tile, size: c.size, capital: c.capital, defense: c.defense,
    religion: religionById(s, c.religion ?? undefined)?.name ?? null, holy: c.holy, era: c.era,
  };
}

/** Städte aus Sicht von `viewer`: eigene mit allen Einzelheiten, fremde sichtbare aktuell, fremde im Nebel wie zuletzt gesehen. */
function citiesFor(s: GameState, viewer: number, revealAll: boolean): CityView[] {
  const p = s.players[viewer];
  const mem = p.memory;
  if (!mem || revealAll) return s.cities.map((c) => cityView(s, c, viewer)).filter((c): c is CityView => c !== null);
  const out: CityView[] = [];
  for (const c of s.cities) if (c.owner === viewer || p.visible[c.tile]) out.push(cityView(s, c, viewer)!);
  for (const key of Object.keys(mem.cities)) {
    const tile = Number(key);
    if (!p.visible[tile]) out.push(seenCityView(s, tile, mem.cities[tile]));
  }
  return out;
}

/** Stadt aus Sicht von `viewer` mit aktuellem Stand: eigene mit allen Einzelheiten, fremde nur auf erkundeten Feldern. */
export function cityView(s: GameState, c: City, viewer: number): CityView | null {
  const explored = s.players[viewer].explored;
  if (c.owner !== viewer && !explored[c.tile]) return null;
  const base = {
    id: c.id, owner: c.owner, name: c.name, tile: c.tile, size: c.size, capital: c.buildings.includes(BuildingId.Palace),
    defense: cityDefenseAt(s, c.tile) ?? 0,
    religion: religionById(s, c.religion)?.name ?? null,
    holy: s.religions.some((r) => r.holyCity === c.id),
    era: eraOfTechs(s.players[c.owner].techs),
  };
  if (c.owner !== viewer) return base;
  const report = cityReport(s, c);
  const item = c.queue[0];
  return {
    ...base,
    own: {
      foodStored: c.foodStored,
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
        item && report.yields.prod > 0 ? Math.max(1, Math.ceil((buildCost(item, playerTraits(s.players[c.owner])) - c.prodStored) / report.yields.prod)) : null,
      producing: item
        ? {
          name: buildName(item.kind === 'unit' ? { kind: 'unit', id: unitForPeople(peopleOf(s.players[c.owner]), item.id) } : item),
          cost: buildCost(item, playerTraits(s.players[c.owner])),
        }
        : null,
      routes: s.routes
        .filter((r) => r.from === c.id || r.to === c.id)
        .map((r) => {
          const other = s.cities.find((x) => x.id === (r.from === c.id ? r.to : r.from));
          return `${r.from === c.id ? '→' : '←'} ${other?.name ?? '?'}`;
        }),
    },
  };
}

/** Flussbits, die am Feld selbst liegen (O, SW, SO – siehe sim/map.ts). */
const OWNED_RIVER_DIRS = [Dir.E, Dir.SW, Dir.SE];

/**
 * Kartenebenen aus Sicht von `viewer`: sichtbare Felder mit aktuellem Stand, erkundete mit dem zuletzt gesehenen
 * (sim/memory.ts), unbekannte sind 0. Flüsse auf unbekannten Feldern bleiben nur auf Kanten zu erkundeten Feldern
 * erhalten (die sieht man vom Rand aus).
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

/** Karte für den Hauptthread: nur Erkundetes; `seed` ersetzt den Weltseed (nur für Darstellungsrauschen). */
export function maskedMap(s: GameState, viewer: number, seed: number, revealAll = false): GameMap {
  const m = s.map;
  return { width: m.width, height: m.height, wrapX: m.wrapX, seed, ...maskedLayers(s, viewer, revealAll) };
}

/** Spieloptionen für den Hauptthread; ohne Seed, wenn die Karte geheim bleiben muss (Server). */
export function publicOptions(options: GameState['options'], hideSeed: boolean): NewGameOptions {
  const o = { ...options } as NewGameOptions;
  if (hideSeed) o.seed = 0;
  return o;
}

/** Spieler aus Sicht von `viewer`: Unbekannte Völker ohne Namen, Herrscher und Wappen (Farbe bleibt – Grenzen sind sichtbar). */
function playerView(s: GameState, viewer: number, pl: GameState['players'][number]): PlayerView {
  const known = pl.id === viewer || !!pl.barbarian || relation(s, viewer, pl.id).met;
  const color = pl.color ?? pl.slot;
  if (!known) return { id: pl.id, name: 'Unbekanntes Volk', human: false, barbarian: false, alive: pl.alive, color };
  return {
    id: pl.id, name: pl.name, human: pl.human, barbarian: !!pl.barbarian, alive: pl.alive,
    leader: pl.leaderName ?? pl.persona?.leader ?? (pl.human && pl.slot !== undefined ? PERSONAS[pl.slot]?.leader : undefined),
    slot: pl.slot, color,
  };
}

/** Alles, was `viewer` vom Spielzustand sehen darf (Nebel des Krieges). Typisierte Arrays sind frisch angelegt. */
export function buildView(s: GameState, viewer: number, ctx: ViewContext): GameView {
  const p = s.players[viewer];
  const n = s.map.width * s.map.height;
  const fog = new Uint8Array(n);
  for (let i = 0; i < n; i++) fog[i] = p.visible[i] ? 2 : p.explored[i] ? 1 : 0;
  const tileOwner = new Int16Array(n);
  const mem = ctx.revealAll ? undefined : p.memory;
  for (let i = 0; i < n; i++) tileOwner[i] = !p.explored[i] ? -1 : mem && !p.visible[i] ? mem.owner[i] : s.tileOwner[i];
  const econ = economy(s, viewer);
  // Kartenebenen: nur auf erkundeten Feldern den echten Stand zeigen.
  const layers = maskedLayers(s, viewer, ctx.revealAll);
  return {
    turn: s.turn,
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
      })),
    camps: mem
      ? [...s.camps.filter((c) => p.visible[c.tile]).map((c) => c.tile), ...mem.camps.filter((t) => !p.visible[t])]
      : s.camps.filter((c) => p.explored[c.tile]).map((c) => c.tile),
    barbarian: s.barbarian,
    doctrines: { active: p.doctrines.slice(), upheaval: p.upheaval },
    religion: {
      faith: p.faith ?? 0,
      faithPerTurn: faithPerTurn(s, viewer),
      foundBlocker: foundBlocker(s, viewer),
      state: religionById(s, stateReligion(s, viewer))?.name ?? null,
      religions: s.religions.map((r) => ({
        id: r.id, name: r.name, founder: r.founder === viewer ? 'du' : relation(s, viewer, r.founder).met ? s.players[r.founder].name : 'ein unbekanntes Volk', tenet: `${tenetOf(r).name}: ${tenetOf(r).description}`,
        cities: s.cities.filter((c) => c.religion === r.id).length, own: r.founder === viewer,
      })),
    },
    diplomacy: {
      civs: s.players
        .filter((o) => o.id !== viewer && !o.barbarian && o.alive && relation(s, viewer, o.id).met)
        .map((o) => {
          const r = relation(s, viewer, o.id);
          const att = attitude(s, o.id, viewer);
          const techs = (giver: number, receiver: number) =>
            TECHS.map((_, id) => id).filter((id) => canGive(s, giver, receiver, { kind: 'tech', tech: id }));
          return {
            id: o.id, name: o.name, leader: o.persona?.leader ?? '', war: r.war, openBorders: r.openBorders, alliance: !!r.alliance,
            attitude: att, attitudeLabel: attitudeLabel(att),
            powerRatio: militaryPower(s, o.id) / Math.max(1, militaryPower(s, viewer)), gold: o.gold,
            techsToGet: techs(o.id, viewer), techsToGive: techs(viewer, o.id),
          };
        }),
      pending: s.diplomacy.pending.filter((x) => x.to === viewer).map((x) => ({ id: x.id, from: x.from, kind: x.proposal.kind, text: proposalText(x.proposal) })),
    },
    victory: {
      progress: progress(s, viewer),
      winner: s.winner,
      humanAlive: p.alive,
      ranking: s.players.filter((o) => !o.barbarian && o.alive && (o.id === viewer || relation(s, viewer, o.id).met))
        .map((o) => ({ id: o.id, name: o.id === viewer ? 'Du' : o.name, score: score(s, o.id) }))
        .sort((a, b) => b.score - a.score),
      turnLimit: s.options.turnLimit ?? DEFAULT_TURN_LIMIT,
    },
  };
}

/** Transferable-Puffer einer Sicht (für postMessage zwischen Worker und Hauptthread). */
export function viewTransferables(v: GameView): ArrayBuffer[] {
  const out = [v.fog.buffer, v.tileOwner.buffer, ...Object.values(v.layers).map((a) => a.buffer)] as ArrayBuffer[];
  return out;
}

/** Was `viewer` von Bewegungen, Ereignissen und Kämpfen erfahren darf. */
export function filterOutcome(s: GameState, viewer: number, o: Partial<Outcome>): Outcome {
  const visible = s.players[viewer].visible;
  return {
    // Fremde Bewegungen nur zeigen, soweit sie im Sichtbereich liegen (Schritte im Nebel verraten sonst den Weg).
    moves: (o.moves ?? []).flatMap((m) => {
      if (m.owner === viewer) return [m];
      const steps = m.steps.filter((t) => visible[t]);
      return steps.length ? [{ ...m, steps }] : [];
    }),
    events: (o.events ?? []).filter((e) => e.player === viewer),
    combats: (o.combats ?? []).filter((c) => c.attackerOwner === viewer || c.defenderOwner === viewer || visible[c.tile] || visible[c.from]),
  };
}

export const itemText = (i: TradeItem) => (i.kind === 'gold' ? `${i.amount} Gold` : TECHS[i.tech].name);

/** Lesbarer Inhalt eines Angebots (aus Sicht des Empfängers). */
export function proposalText(p: Proposal): string {
  switch (p.kind) {
    case 'peace':
      return 'bietet Frieden an.';
    case 'openBorders':
      return 'bietet offene Grenzen an.';
    case 'alliance':
      return 'bietet ein Verteidigungsbündnis an (gemeinsame Sicht, Beistand bei Angriffen).';
    case 'demand':
      return `fordert ${p.get.map(itemText).join(' und ')} – ohne Gegenleistung.`;
    case 'trade':
      return `bietet ${p.give.map(itemText).join(' und ') || 'nichts'} für ${p.get.map(itemText).join(' und ') || 'nichts'}.`;
  }
}
