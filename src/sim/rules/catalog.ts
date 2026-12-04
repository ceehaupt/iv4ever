// Game content as tables – a single source for the handbook (F1) and docs/RULES-DATA.md.
// Pure and DOM-free so it also runs in tests/Node. Texts in the current language (src/i18n); the docs are always
// generated in English. Not used by the simulation itself.
import { t, withLang } from '../../i18n';
import * as N from '../../i18n/rules';
import { BUILDINGS } from './buildings';
import { DOCTRINES } from './doctrines';
import { CLEAR_TECH, IMPROVEMENTS, RESOURCE_IMPROVEMENT, ROAD_TECH } from './improvements';
import { PROCESSES } from './processes';
import { RESOURCES } from './resources';
import { TECHS, techCost } from './techs';
import { FEATURE, RELIEF, TERRAIN } from './terrain';
import { UNIT_TYPES, upgradeOf } from './units';
import { AWARDS, RANKS, xpForLevel } from './veterancy';
import { TENETS } from '../religion';
import { PERSONAS } from './leaders';
import { TRAITS, type TraitKey } from './traits';

export type CatalogTab = 'peoples' | 'traits' | 'terrain' | 'resources' | 'units' | 'veterancy' | 'buildings' | 'wonders' | 'techs' | 'doctrines' | 'tenets';

/** Stable column IDs (the UI finds columns by ID, never by their translated heading). */
export type CatalogCol =
  | 'name' | 'leaders' | 'unique' | 'capital' | 'yields' | 'note' | 'kind' | 'bonus' | 'requires' | 'class' | 'cost'
  | 'strength' | 'ranged' | 'moves' | 'tech' | 'resources' | 'special' | 'effect' | 'earned' | 'tier' | 'prereqs'
  | 'unlocks' | 'category';

export interface CatalogTable {
  title: string;
  cols: CatalogCol[];
  head: string[];
  /** Cells; multiple entries in one cell are separated by "\n". */
  rows: string[][];
}

/** What a technology unlocks – derived from the rule tables. */
export function techUnlocks(id: number): string[] {
  const out: string[] = [];
  BUILDINGS.forEach((b, i) => {
    if (b.tech === id) out.push(b.wonder ? t('cat.unlockWonder', { icon: b.icon, name: N.buildingName(i) }) : `${b.icon} ${N.buildingName(i)}`);
  });
  IMPROVEMENTS.forEach((imp, i) => {
    if (imp && imp.tech === id) out.push(`${imp.icon} ${N.improvementName(i)}`);
  });
  UNIT_TYPES.forEach((u, i) => {
    if (u.tech === id) out.push(`${u.icon} ${N.unitName(i)}${u.replaces !== undefined ? ` (${peopleWith(u)})` : ''}`);
  });
  DOCTRINES.forEach((d, i) => {
    if (d.tech === id) out.push(`📜 ${N.doctrineName(i)}`);
  });
  PROCESSES.forEach((p, i) => {
    if (p.tech === id) out.push(t('cat.unlockProcess', { icon: p.icon, name: N.processName(i) }));
  });
  if (id === ROAD_TECH) out.push(`🛤️ ${N.jobName('road')}`);
  if (id === CLEAR_TECH) out.push(`🪓 ${N.jobName('clear')}`);
  const effect = N.techEffect(id);
  if (effect) out.push(`✨ ${effect}`);
  return out;
}

/** Special features of a unit (abilities, bonuses, starting advantages) – one line per entry. */
export function unitTraits(u: (typeof UNIT_TYPES)[number]): string {
  const out: string[] = [];
  if (u.canFound) out.push(t('cat.trait.founds'));
  if (u.canWork) out.push(u.workRate && u.workRate !== 1 ? t('cat.trait.worksFaster', { pct: Math.round((u.workRate - 1) * 100) }) : t('cat.trait.works'));
  if (u.trade) out.push(t('cat.trait.trade'));
  if (u.missionary) out.push(t('cat.trait.missionary'));
  for (const [cls, pct] of Object.entries(u.vs ?? {})) out.push(t('cat.trait.vs', { pct: pct as number, cls: N.className(cls as Parameters<typeof N.className>[0]) }));
  if (u.vsCity) out.push(t('cat.trait.vsCity', { pct: u.vsCity }));
  if (u.cityDefense) out.push(t('cat.trait.cityDefense', { pct: u.cityDefense }));
  if (u.naval) out.push(u.ocean ? t('cat.trait.ocean') : t('cat.trait.coastal'));
  if (u.cargo) out.push(t('cat.trait.cargo', { n: u.cargo }));
  if (u.airCargo) out.push(t('cat.trait.airCargo', { n: u.airCargo }));
  if (u.air) out.push(t('cat.trait.air'));
  if (u.interceptor) out.push(t('cat.trait.interceptor'));
  if (u.antiAir) out.push(t('cat.trait.antiAir', { radius: u.antiAir }));
  if (u.sight > 1 && !u.naval && !u.air) out.push(t('cat.trait.sight', { n: u.sight }));
  for (const a of u.startAwards ?? []) out.push(t('cat.trait.startAward', { award: N.awardName(a) }));
  if (u.startRank) out.push(t('cat.trait.startRank', { rank: N.rankName(u.startRank) }));
  const next = upgradeOf(UNIT_TYPES.indexOf(u));
  if (next !== undefined) out.push(t('cat.trait.upgrade', { unit: N.unitName(next) }));
  return out.join('\n') || '–';
}

/** Civilization owning a unique unit (for the handbook and rule tables). */
export const peopleWith = (u: (typeof UNIT_TYPES)[number]): string => {
  const slot = PERSONAS.findIndex((p) => UNIT_TYPES[p.unique] === u);
  return slot >= 0 ? N.peopleName(slot) : '?';
};

const y = (f: number, p: number, tr: number) => `🍞${f} ⚒️${p} 💰${tr}`;
const techName = (id: number | null) => (id === null ? '–' : N.techName(id));
const move = (cost: number, defense: number) => (Number.isFinite(cost) ? t('cat.terrain.move', { cost, defense }) : t('cat.terrain.impassable'));

function table(title: string, cols: CatalogCol[], head: string[], rows: string[][]): CatalogTable {
  return { title, cols, head, rows };
}

export function catalog(tab: CatalogTab): CatalogTable {
  switch (tab) {
    case 'peoples':
      // Traits belong to the leader, the unique unit to the civilization.
      return table(t('cat.peoples.title'), ['name', 'leaders', 'unique', 'capital'],
        [t('cat.peoples.name'), t('cat.peoples.leaders'), t('cat.peoples.unique'), t('cat.peoples.capital')],
        PERSONAS.map((p, slot) => {
          const u = UNIT_TYPES[p.unique];
          return [N.peopleName(slot), p.leaders.map((l, r) => `${N.leaderName(slot, r)}: ${l.traits.map((k) => `${TRAITS[k].icon} ${N.traitName(k)}`).join(', ')}`).join('\n'),
            t('cat.peoples.uniqueCell', { icon: u.icon, unit: N.unitName(p.unique), base: N.unitName(u.replaces ?? p.unique) }), p.cities[0]];
        }));
    case 'traits':
      // Leader traits: effect and which leaders (of which civilization) have it.
      return table(t('cat.traits.title'), ['name', 'effect', 'leaders'], [t('cat.traits.name'), t('cat.buildings.effect'), t('cat.traits.leaders')],
        (Object.keys(TRAITS) as TraitKey[]).map((k) => [`${TRAITS[k].icon} ${N.traitName(k)}`, N.traitDescription(k),
          PERSONAS.flatMap((p, slot) => p.leaders.flatMap((l, r) => (l.traits.includes(k) ? [`${N.leaderName(slot, r)} (${N.peopleName(slot)})`] : []))).join('\n') || '–']));
    case 'terrain':
      return table(t('cat.terrain.title'), ['name', 'yields', 'note'], [t('cat.terrain.name'), t('cat.terrain.yields'), t('cat.terrain.note')], [
        ...TERRAIN.map((x, i) => [N.terrainName(i), y(x.yields.food, x.yields.prod, x.yields.trade), x.water ? t('cat.terrain.water') : '']),
        ...RELIEF.slice(1).map((r, i) => [N.reliefName(i + 1), `+${r.delta.prod} ⚒️`, move(r.moveCost, r.defense)]),
        ...FEATURE.slice(1).map((f, i) => [N.featureName(i + 1), y(f.delta.food, f.delta.prod, f.delta.trade), move(f.moveCost, f.defense)]),
      ]);
    case 'resources':
      return table(t('cat.resources.title'), ['name', 'kind', 'bonus', 'requires'],
        [t('cat.resources.name'), t('cat.resources.kind'), t('cat.resources.bonus'), t('cat.resources.requires')],
        RESOURCES.flatMap((r, i) => (r ? [[
          `${r.icon} ${N.resourceName(i)}`, N.resourceKindName(r.kind), y(r.delta.food, r.delta.prod, r.delta.trade),
          RESOURCE_IMPROVEMENT[r.key] ? N.improvementName(RESOURCE_IMPROVEMENT[r.key]) : '–',
        ]] : [])));
    case 'units':
      return table(t('cat.units.title'), ['name', 'class', 'cost', 'strength', 'ranged', 'moves', 'tech', 'resources', 'special'],
        [t('cat.units.name'), t('cat.units.class'), t('cat.units.cost'), t('cat.units.strength'), t('cat.units.ranged'), t('cat.units.moves'),
          t('cat.units.tech'), t('cat.units.resources'), t('cat.units.special')],
        UNIT_TYPES.map((u, i) => [`${u.icon} ${N.unitName(i)}${u.replaces !== undefined ? `\n${t('cat.units.uniqueOf', { people: peopleWith(u), base: N.unitName(u.replaces) })}` : ''}`,
          N.className(u.cls), String(u.cost), String(u.strength || '–'),
          u.ranged ? `${u.ranged} (${u.range})` : '–', String(u.moves), techName(u.tech),
          u.resources.map((k) => {
            const r = RESOURCES.findIndex((x) => x?.key === k);
            return r >= 0 ? N.resourceName(r) : k;
          }).join(', ') || '–', unitTraits(u)]));
    case 'veterancy':
      return table(t('cat.veterancy.title'), ['name', 'effect', 'earned'], [t('cat.veterancy.name'), t('cat.veterancy.effect'), t('cat.veterancy.earned')], [
        ...RANKS.slice(1).map((r, i) => [`${r.icon} ${N.rankName(i + 1)}`, t('cat.veterancy.rankEffect', { pct: r.strength }), t('cat.veterancy.xp', { xp: xpForLevel(i + 1) })]),
        ...AWARDS.map((a, i) => [`${a.icon} ${N.awardName(i)}`, N.awardDescription(i), `${a.need}× ${N.awardDeed(i)}`]),
      ]);
    case 'buildings':
      return table(t('cat.buildings.title'), ['name', 'cost', 'tech', 'effect'],
        [t('cat.buildings.name'), t('cat.buildings.cost'), t('cat.buildings.tech'), t('cat.buildings.effect')],
        [...BUILDINGS.flatMap((b, i) => (!b.wonder && !b.project ? [[`${b.icon} ${N.buildingName(i)}`, b.buildable ? String(b.cost) : '–', techName(b.tech), N.buildingDescription(i)]] : [])),
          // Conversions: in the build list like buildings, but they never finish.
          ...PROCESSES.map((p, i) => [t('cat.unlockProcess', { icon: p.icon, name: N.processName(i) }), '–', techName(p.tech), N.processDescription(i)])]);
    case 'wonders':
      return table(t('cat.wonders.title'), ['name', 'cost', 'tech', 'effect'],
        [t('cat.wonders.name'), t('cat.buildings.cost'), t('cat.buildings.tech'), t('cat.buildings.effect')],
        BUILDINGS.flatMap((b, i) => (b.wonder || b.project ? [[`${b.icon} ${N.buildingName(i)}`, String(b.cost), techName(b.tech), N.buildingDescription(i)]] : [])));
    case 'techs':
      return table(t('cat.techs.title'), ['name', 'tier', 'cost', 'prereqs', 'unlocks'],
        [t('cat.techs.name'), t('cat.techs.tier'), t('cat.techs.cost'), t('cat.techs.prereqs'), t('cat.techs.unlocks')],
        TECHS.map((x, id) => [N.techName(id), String(x.tier), String(techCost(id)), x.prereqs.map((p) => N.techName(p)).join(', ') || '–', techUnlocks(id).join('\n') || '–']));
    case 'tenets':
      return table(t('cat.tenets.title'), ['name', 'effect'], [t('cat.tenets.name'), t('cat.buildings.effect')],
        TENETS.map((x) => [N.tenetName(x.key), N.tenetDescription(x.key)]));
    case 'doctrines':
      return table(t('cat.doctrines.title'), ['name', 'category', 'tech', 'effect'],
        [t('cat.doctrines.name'), t('cat.doctrines.category'), t('cat.buildings.tech'), t('cat.buildings.effect')],
        DOCTRINES.map((d, i) => [N.doctrineName(i), N.doctrineCategoryName(d.category), techName(d.tech), N.doctrineDescription(i)]));
  }
}

export const CATALOG_TABS: CatalogTab[] = ['peoples', 'traits', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'];

const mdCell = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, '<br>');

/** All tables as Markdown (content of docs/RULES-DATA.md) – always English. */
export function catalogMarkdown(): string {
  return withLang('en', () => {
    const parts = [
      '# iv4ever – Game data',
      '',
      'Generated automatically from `src/sim/rules/` (`npm run docs`). Do not edit by hand – rules and explanations are in `RULES.md`.',
    ];
    for (const tab of CATALOG_TABS) {
      const x = catalog(tab);
      parts.push('', `## ${x.title}`, '', `| ${x.head.join(' | ')} |`, `|${x.head.map(() => '---').join('|')}|`);
      for (const r of x.rows) parts.push(`| ${r.map(mdCell).join(' | ')} |`);
    }
    return parts.join('\n') + '\n';
  });
}
