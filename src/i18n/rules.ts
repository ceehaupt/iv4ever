import { TENETS, type TenetKey } from '../sim/religion';
import { BUILDINGS } from '../sim/rules/buildings';
import { CATEGORY_NAMES, type DoctrineCategory, DOCTRINES } from '../sim/rules/doctrines';
import { ERAS } from '../sim/rules/eras';
import { IMPROVEMENTS, JOB_NAMES, type JobKind } from '../sim/rules/improvements';
import { DIFFICULTY_NAMES, type Difficulty, PERSONAS } from '../sim/rules/leaders';
import { PROCESSES } from '../sim/rules/processes';
import { RESOURCE_KIND_NAME, RESOURCES } from '../sim/rules/resources';
import { TECHS } from '../sim/rules/techs';
import { FEATURE, RELIEF, TERRAIN } from '../sim/rules/terrain';
import { type TraitKey, TRAITS } from '../sim/rules/traits';
import { CLASS_NAMES, type UnitClass, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { rules as deRules } from './de/rules';
import { lang } from './index';

/**
 * Names and descriptions of rule entries in the current language. English lives in the rule tables (they also generate
 * docs/RULES-DATA.md), other languages in `<lang>/rules.ts`, keyed by the entry's `key`. The UI never reads
 * `UNIT_TYPES[id].name` etc. directly – always through these helpers. A test checks that German covers every key.
 */
export interface RulesTranslation {
  units: Record<string, string>;
  classes: Record<UnitClass, string>;
  buildings: Record<string, { name: string; description: string }>;
  techs: Record<string, { name: string; effect?: string; description: string }>;
  improvements: Record<string, string>;
  jobs: Record<JobKind, string>;
  terrain: Record<string, string>;
  relief: Record<string, string>;
  features: Record<string, string>;
  resources: Record<string, string>;
  /** Bonus, luxury, strategic. */
  resourceKinds: readonly [string, string, string];
  doctrines: Record<string, { name: string; description: string }>;
  doctrineCategories: Record<DoctrineCategory, string>;
  eras: Record<string, string>;
  traits: Record<TraitKey, { name: string; description: string }>;
  /** By rank index (Recruit … ). */
  ranks: readonly string[];
  awards: Record<string, { name: string; deed: string; description: string }>;
  /** By people key (`peopleKey`): the people's name and their leaders' names (by leader key). */
  peoples: Record<string, { people: string; leaders: Record<string, string> }>;
  difficulties: Record<Difficulty, string>;
  tenets: Record<TenetKey, { name: string; description: string }>;
  /** Conversions of the production (rules/processes.ts), by key. */
  processes: Record<string, { name: string; description: string }>;
}

const other = (): RulesTranslation | null => (lang() === 'de' ? deRules : null);

/** Stable key of a civilization (PERSONAS has none): its English name in lower case. */
export const peopleKey = (slot: number): string => slug(PERSONAS[slot]?.people || '');
/** Stable key of a leader within a civilization. */
export const leaderKey = (slot: number, ruler: number): string => slug(PERSONAS[slot]?.leaders[ruler]?.name || '');

function slug(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function unitName(type: number): string {
  const u = UNIT_TYPES[type];
  if (!u) return '?';
  return other()?.units[u.key] || u.name;
}

export const className = (c: UnitClass): string => other()?.classes[c] || CLASS_NAMES[c];

export function buildingName(id: number): string {
  const b = BUILDINGS[id];
  if (!b) return '?';
  return other()?.buildings[b.key]?.name || b.name;
}

export function buildingDescription(id: number): string {
  const b = BUILDINGS[id];
  if (!b) return '';
  return other()?.buildings[b.key]?.description || b.description;
}

export function techName(id: number): string {
  const tt = TECHS[id];
  if (!tt) return '?';
  return other()?.techs[tt.key]?.name || tt.name;
}

/** Short descriptive text of a technology. */
export function techDescription(id: number): string {
  const tt = TECHS[id];
  if (!tt) return '';
  return other()?.techs[tt.key]?.description || tt.description;
}

/** Special effect of a technology (missing for most). */
export function techEffect(id: number): string | undefined {
  const tt = TECHS[id];
  if (!tt?.effect) return undefined;
  return other()?.techs[tt.key]?.effect || tt.effect;
}

export function improvementName(id: number): string {
  const i = IMPROVEMENTS[id];
  if (!i) return '';
  return other()?.improvements[i.key] || i.name;
}

export const jobName = (j: JobKind): string => other()?.jobs[j] || JOB_NAMES[j];

export function terrainName(id: number): string {
  const x = TERRAIN[id];
  if (!x) return '?';
  return other()?.terrain[x.key] || x.name;
}

export function reliefName(id: number): string {
  const x = RELIEF[id];
  if (!x) return '';
  return other()?.relief[x.key] || x.name;
}

/** Name of a feature (forest, jungle …); empty for "none". */
export function featureName(id: number): string {
  const x = FEATURE[id];
  if (!x?.name) return '';
  return other()?.features[x.key] || x.name;
}

export function resourceName(id: number): string {
  const r = RESOURCES[id];
  if (!r) return '';
  return other()?.resources[r.key] || r.name;
}

export const resourceKindName = (kind: number): string => other()?.resourceKinds[kind] || RESOURCE_KIND_NAME[kind] || '';

export function doctrineName(id: number): string {
  const d = DOCTRINES[id];
  if (!d) return '?';
  return other()?.doctrines[d.key]?.name || d.name;
}

export function doctrineDescription(id: number): string {
  const d = DOCTRINES[id];
  if (!d) return '';
  return other()?.doctrines[d.key]?.description || d.description;
}

export const doctrineCategoryName = (c: DoctrineCategory): string => other()?.doctrineCategories[c] || CATEGORY_NAMES[c];

export function eraName(id: number): string {
  const e = ERAS[id];
  if (!e) return '?';
  return other()?.eras[e.key] || e.name;
}

export const traitName = (k: TraitKey): string => other()?.traits[k]?.name || TRAITS[k].name;
export const traitDescription = (k: TraitKey): string => other()?.traits[k]?.description || TRAITS[k].description;

export const rankName = (rank: number): string => other()?.ranks[rank] || RANKS[rank]?.name || '?';

export function awardName(id: number): string {
  const a = AWARDS[id];
  if (!a) return '?';
  return other()?.awards[a.key]?.name || a.name;
}

/** The deed that earns an award ("won battles"). */
export function awardDeed(id: number): string {
  const a = AWARDS[id];
  if (!a) return '';
  return other()?.awards[a.key]?.deed || a.deed;
}

export function awardDescription(id: number): string {
  const a = AWARDS[id];
  if (!a) return '';
  return other()?.awards[a.key]?.description || a.description;
}

/** Name of a civilization ("Romans"). */
export function peopleName(slot: number): string {
  const p = PERSONAS[slot];
  if (!p) return '?';
  return other()?.peoples[peopleKey(slot)]?.people || p.people;
}

/** Name of a leader ("Cnut the Great"). */
export function leaderName(slot: number, ruler = 0): string {
  const l = PERSONAS[slot]?.leaders[ruler];
  if (!l) return '?';
  return other()?.peoples[peopleKey(slot)]?.leaders[leaderKey(slot, ruler)] || l.name;
}

export const difficultyName = (d: Difficulty): string => other()?.difficulties[d] || DIFFICULTY_NAMES[d];

export function tenetName(k: TenetKey): string {
  return other()?.tenets[k]?.name || TENETS.find((x) => x.key === k)?.name || k;
}

export function tenetDescription(k: TenetKey): string {
  return other()?.tenets[k]?.description || TENETS.find((x) => x.key === k)?.description || '';
}

export function processName(id: number): string {
  const p = PROCESSES[id];
  return p ? other()?.processes[p.key]?.name || p.name : '?';
}

export function processDescription(id: number): string {
  const p = PROCESSES[id];
  return p ? other()?.processes[p.key]?.description || p.description : '';
}

/** Name of a build item (unit, building or conversion). */
export function buildItemName(item: { kind: 'unit' | 'building' | 'process'; id: number }): string {
  return item.kind === 'unit' ? unitName(item.id) : item.kind === 'process' ? processName(item.id) : buildingName(item.id);
}

/** Name of a tile ("Grassland · Hill · Forest") in the current language – like rules/terrain.ts tileName. */
export function tileName(terrain: number, relief: number, feature: number): string {
  const parts = [terrainName(terrain)];
  if (relief !== 0) parts.push(reliefName(relief));
  const f = featureName(feature);
  if (f) parts.push(f);
  return parts.join(' · ');
}
