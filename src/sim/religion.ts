import { isMajor } from './players';
import { type Msg, msg } from '../i18n/msg';
import { playerTraits } from './rules/leaders';
// Religion (our own design, see docs/RULES.md):
// - Faith points from Shrine, Cathedral and Eternal Flame. With 40 points (and Mysticism) a civilization founds a religion
//   as long as one is still available (at most half as many as civilizations, at least 2, at most 5).
// - The founder picks a tenet; it applies in all cities following the religion – including those of other civilizations.
// - Cities exert religious pressure on cities nearby (holy city triple, trade routes amplify);
//   if a religion's pressure exceeds the threshold and clearly exceeds the current one's, the city converts.
// - Missionaries convert a city immediately. A shared state religion improves attitude, different ones worsen it.
import type { City, TurnEvent } from './city';
import type { GameState } from './game';
import { tileDistance } from './hex';
import { BUILDINGS, BuildingId } from './rules/buildings';
import { TechId } from './rules/techs';

export type TenetKey = 'pilgrimage' | 'charity' | 'scholars' | 'fellowship' | 'tithe';

export interface Tenet {
  key: TenetKey;
  name: string;
  description: string;
  culture?: number;
  mood?: number;
  researchPct?: number;
  supply?: number;
  /** Gold per following city (any owner) for the founder. */
  titheGold?: number;
}

export const TENETS: readonly Tenet[] = [
  { key: 'pilgrimage', name: 'Pilgrimage', description: '+2 culture in every city of the religion', culture: 2 },
  { key: 'charity', name: 'Charity', description: '+1 mood in every city of the religion', mood: 1 },
  { key: 'scholars', name: 'Monastic Schools', description: '+10% research in every city of the religion', researchPct: 10 },
  { key: 'fellowship', name: 'Fellowship', description: '+1 supply in every city of the religion', supply: 1 },
  { key: 'tithe', name: 'Tithe', description: 'The founder receives +1 gold per city of the religion (including abroad)', titheGold: 1 },
];

/** Invented names, assigned in founding order. */
export const RELIGION_NAMES = ['Teaching of the Spring', 'Covenant of the Stars', 'Way of the Grove', 'Circle of the Ancestors', 'Order of the Flame'];

export interface Religion {
  id: number;
  name: string;
  founder: number;
  holyCity: number;
  tenet: TenetKey;
  founded: number;
}

export const FAITH_TO_FOUND = 40;
/** Pressure at which a city converts. */
export const CONVERT_PRESSURE = 20;
const PRESSURE_RADIUS = 10;
/** Faith points per building (Shrine, Cathedral, Eternal Flame). */
export const FAITH_BUILDINGS: Partial<Record<number, number>> = {
  [BuildingId.Shrine]: 1, [BuildingId.Cathedral]: 2, [BuildingId.EternalFlame]: 2,
};

export const maxReligions = (state: GameState) =>
  Math.max(2, Math.min(5, Math.floor(state.players.filter((p) => isMajor(p)).length / 2)));

export function tenetOf(r: Religion): Tenet {
  return TENETS.find((t) => t.key === r.tenet)!;
}

export function religionById(state: GameState, id: number | undefined): Religion | undefined {
  return id === undefined ? undefined : state.religions.find((r) => r.id === id);
}

/** State religion = religion of the capital (otherwise of the first city). */
export function stateReligion(state: GameState, pid: number): number | undefined {
  const own = state.cities.filter((c) => c.owner === pid);
  const capital = own.find((c) => c.buildings.includes(BuildingId.Palace)) ?? own[0];
  return capital?.religion;
}

export function faithPerTurn(state: GameState, pid: number): number {
  let f = 0;
  for (const c of state.cities) if (c.owner === pid) for (const b of c.buildings) f += FAITH_BUILDINGS[b] ?? 0;
  return f * (1 + playerTraits(state.players[pid]).faithPct / 100);
}

/** Why no religion can be founded (yet) – or null. */
export function foundBlocker(state: GameState, pid: number): Msg | null {
  const p = state.players[pid];
  if (state.religions.some((r) => r.founder === pid)) return msg('blocker.religionFounded');
  if (!p.techs[TechId.Mysticism]) return msg('blocker.requiresTech', { tech: { tech: TechId.Mysticism } });
  if (state.religions.length >= maxReligions(state)) return msg('blocker.religionAllFounded');
  if ((p.faith ?? 0) < FAITH_TO_FOUND) return msg('blocker.religionFaith', { need: FAITH_TO_FOUND, have: p.faith ?? 0 });
  if (!state.cities.some((c) => c.owner === pid)) return msg('blocker.noCity');
  return null;
}

export function foundReligion(state: GameState, pid: number, tenet: TenetKey, events: TurnEvent[]): Religion {
  const own = state.cities.filter((c) => c.owner === pid);
  // Holy city: the city with the most faith (on a tie the capital or the oldest).
  const faith = (c: City) => c.buildings.reduce((s, b) => s + (FAITH_BUILDINGS[b] ?? 0), 0) + (c.buildings.includes(BuildingId.Palace) ? 0.5 : 0);
  const holy = own.slice().sort((a, b) => faith(b) - faith(a) || a.id - b.id)[0];
  const r: Religion = { id: state.religions.length, name: RELIGION_NAMES[state.religions.length % RELIGION_NAMES.length], founder: pid, holyCity: holy.id, tenet, founded: state.turn };
  state.religions.push(r);
  state.players[pid].faith = (state.players[pid].faith ?? 0) - FAITH_TO_FOUND;
  convert(holy, r.id, 3 * CONVERT_PRESSURE);
  for (const p of state.players) {
    if (p.barbarian) continue;
    const m = p.id === pid
      ? msg('event.religionFoundedYou', { religion: r.name, tenet: { tenet: r.tenet }, city: holy.name })
      : msg('event.religionFounded', { who: { player: pid }, religion: r.name });
    events.push({ player: p.id, msg: m, tile: p.id === pid ? holy.tile : -1 });
  }
  return r;
}

function convert(c: City, religion: number, pressure: number): void {
  c.religion = religion;
  c.pressure = { ...(c.pressure ?? {}), [religion]: Math.max(pressure, c.pressure?.[religion] ?? 0) };
}

/** Missionary: convert a city immediately. */
export function missionize(state: GameState, c: City, religion: number, events: TurnEvent[]): void {
  convert(c, religion, 2 * CONVERT_PRESSURE);
  const r = religionById(state, religion)!;
  events.push({ player: c.owner, msg: msg('event.missionized', { city: c.name, religion: r.name }), tile: c.tile });
}

/** Effect of a city's religion (tenet). */
export function religionEffect(state: GameState, c: City): { culture: number; mood: number; researchPct: number; supply: number } {
  const r = religionById(state, c.religion);
  if (!r) return { culture: 0, mood: 0, researchPct: 0, supply: 0 };
  const t = tenetOf(r);
  return { culture: t.culture ?? 0, mood: t.mood ?? 0, researchPct: t.researchPct ?? 0, supply: t.supply ?? 0 };
}

/** Every turn: collect faith, tithe, spread through pressure, AI founds religions. */
export function religionTurn(state: GameState, events: TurnEvent[]): void {
  for (const p of state.players) {
    if (p.barbarian || !p.alive) continue;
    p.faith = (p.faith ?? 0) + faithPerTurn(state, p.id);
  }
  // Tithe
  for (const r of state.religions) {
    const gold = tenetOf(r).titheGold ?? 0;
    if (!gold) continue;
    const n = state.cities.filter((c) => c.religion === r.id).length;
    if (state.players[r.founder]?.alive) state.players[r.founder].gold += gold * n;
  }
  if (!state.religions.length) return;
  // Pressure: every city with a religion on cities nearby; holy city triple, trade route +2.
  const add = new Map<number, Map<number, number>>();
  for (const src of state.cities) {
    if (src.religion === undefined) continue;
    const r = religionById(state, src.religion)!;
    const strength = r.holyCity === src.id ? 3 : 1;
    for (const dst of state.cities) {
      if (dst === src || tileDistance(state.map, src.tile, dst.tile) > PRESSURE_RADIUS) continue;
      const route = state.routes.some((x) => (x.from === src.id && x.to === dst.id) || (x.to === src.id && x.from === dst.id)) ? 2 : 0;
      const m = add.get(dst.id) ?? new Map<number, number>();
      m.set(src.religion, (m.get(src.religion) ?? 0) + strength + route);
      add.set(dst.id, m);
    }
  }
  for (const c of state.cities) {
    const pr: Record<number, number> = {};
    // Existing pressure decays by 10%, new pressure is added (integer, deterministic).
    for (const [k, v] of Object.entries(c.pressure ?? {})) pr[Number(k)] = Math.floor(v * 0.9);
    for (const [k, v] of add.get(c.id) ?? []) pr[k] = (pr[k] ?? 0) + v;
    c.pressure = pr;
    let best = -1;
    let bestV = 0;
    for (const [k, v] of Object.entries(pr)) {
      if (v > bestV || (v === bestV && Number(k) < best)) {
        best = Number(k);
        bestV = v;
      }
    }
    const current = c.religion === undefined ? 0 : pr[c.religion] ?? 0;
    const holy = state.religions.some((r) => r.holyCity === c.id);
    if (best >= 0 && best !== c.religion && !holy && bestV >= CONVERT_PRESSURE && bestV > current * 1.2) {
      c.religion = best;
      const r = religionById(state, best)!;
      events.push({ player: c.owner, msg: msg('event.religionSpreads', { city: c.name, religion: r.name }), tile: c.tile });
    }
  }
}

/** Attitude bonus from the state religion: same +1, different −1, otherwise 0. */
export function religionAttitude(state: GameState, a: number, b: number): number {
  const ra = stateReligion(state, a);
  const rb = stateReligion(state, b);
  if (ra === undefined || rb === undefined) return 0;
  return ra === rb ? 1 : -1;
}

/** Faith buildings as text (for hints). */
export const faithSources = () =>
  Object.entries(FAITH_BUILDINGS).map(([id, v]) => `${BUILDINGS[Number(id)].name} +${v}`).join(', ');
