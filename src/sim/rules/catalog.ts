// Game content as tables – a single source for the handbook (F1) and docs/RULES-DATA.md.
// Pure and DOM-free so it also runs in tests/Node.
import { BUILDINGS } from './buildings';
import { CATEGORY_NAMES, DOCTRINES } from './doctrines';
import { CLEAR_TECH, IMPROVEMENTS, RESOURCE_IMPROVEMENT, ROAD_TECH } from './improvements';
import { RESOURCE_KIND_NAME, RESOURCES } from './resources';
import { TECHS, techCost } from './techs';
import { FEATURE, RELIEF, TERRAIN } from './terrain';
import { CLASS_NAMES, UNIT_TYPES } from './units';
import { AWARDS, RANKS, xpForLevel } from './veterancy';
import { TENETS } from '../religion';
import { PERSONAS } from './leaders';
import { TRAITS } from './traits';

export type CatalogTab = 'peoples' | 'terrain' | 'resources' | 'units' | 'veterancy' | 'buildings' | 'wonders' | 'techs' | 'doctrines' | 'tenets';

export interface CatalogTable {
  title: string;
  head: string[];
  /** Cells; multiple entries in one cell are separated by "\n". */
  rows: string[][];
}

/** What a technology unlocks – derived from the rule tables. */
export function techUnlocks(id: number): string[] {
  const out: string[] = [];
  BUILDINGS.forEach((b) => {
    if (b.tech === id) out.push(`${b.icon} ${b.name}${b.wonder ? ' (world wonder)' : ''}`);
  });
  IMPROVEMENTS.forEach((i) => {
    if (i && i.tech === id) out.push(`${i.icon} ${i.name}`);
  });
  UNIT_TYPES.forEach((u) => {
    if (u.tech === id) out.push(`${u.icon} ${u.name}${u.replaces !== undefined ? ` (${peopleWith(u)})` : ''}`);
  });
  DOCTRINES.forEach((d) => {
    if (d.tech === id) out.push(`📜 ${d.name}`);
  });
  if (id === ROAD_TECH) out.push('🛤️ Road');
  if (id === CLEAR_TECH) out.push('🪓 Clear');
  const effect = TECHS[id].effect;
  if (effect) out.push(`✨ ${effect}`);
  return out;
}

/** Special features of a unit (abilities, bonuses, starting advantages) – one line per entry. */
export function unitTraits(u: (typeof UNIT_TYPES)[number]): string {
  const out: string[] = [];
  if (u.canFound) out.push('Founds cities');
  if (u.canWork) out.push(`Improves tiles${u.workRate && u.workRate !== 1 ? ` (${Math.round((u.workRate - 1) * 100)}% faster)` : ''}`);
  if (u.trade) out.push('Establishes trade routes');
  if (u.missionary) out.push('Spreads the state religion');
  for (const [cls, pct] of Object.entries(u.vs ?? {})) out.push(`+${pct}% vs. ${CLASS_NAMES[cls as keyof typeof CLASS_NAMES]}`);
  if (u.vsCity) out.push(`+${u.vsCity}% when attacking cities`);
  if (u.cityDefense) out.push(`+${u.cityDefense}% defense in cities`);
  if (u.naval) out.push(u.ocean ? 'Ocean-going' : 'Coastal waters only');
  if (u.cargo) out.push(`Carries ${u.cargo} land units`);
  if (u.airCargo) out.push(`Carries ${u.airCargo} aircraft`);
  if (u.air) out.push('Takes off from a city or carrier');
  if (u.interceptor) out.push('Intercepts air strikes');
  if (u.antiAir) out.push(`Fires at aircraft within radius ${u.antiAir}`);
  if (u.sight > 1 && !u.naval && !u.air) out.push(`Sight ${u.sight}`);
  for (const a of u.startAwards ?? []) out.push(`Starts with "${AWARDS[a].name}"`);
  if (u.startRank) out.push(`Starts as ${RANKS[u.startRank].name}`);
  return out.join('\n') || '–';
}

/** Civilization owning a unique unit (for the handbook and rule tables). */
export const peopleWith = (u: (typeof UNIT_TYPES)[number]) => PERSONAS.find((p) => UNIT_TYPES[p.unique] === u)?.people ?? '?';

const y = (f: number, p: number, t: number) => `🌾${f} ⚒️${p} 💰${t}`;
const techName = (id: number | null) => (id === null ? '–' : TECHS[id].name);

export function catalog(tab: CatalogTab): CatalogTable {
  switch (tab) {
    case 'peoples':
      return {
        title: 'Civilizations',
        // Traits belong to the leader, the unique unit to the civilization.
        head: ['Civilization', 'Leaders and traits', 'Unique unit', 'Capital'],
        rows: PERSONAS.map((p) => {
          const u = UNIT_TYPES[p.unique];
          return [p.people, p.leaders.map((l) => `${l.name}: ${l.traits.map((t) => `${TRAITS[t].icon} ${TRAITS[t].name}`).join(', ')}`).join('\n'),
            `${u.icon} ${u.name} (replaces ${UNIT_TYPES[u.replaces ?? p.unique].name})`, p.cities[0]];
        }),
      };
    case 'terrain':
      return {
        title: 'Terrain',
        head: ['Terrain', 'Yields', 'Note'],
        rows: [
          ...TERRAIN.map((t) => [t.name, y(t.yields.food, t.yields.prod, t.yields.trade), t.water ? 'Water – ships only' : '']),
          ...RELIEF.slice(1).map((r) => [r.name, `+${r.delta.prod} ⚒️`, Number.isFinite(r.moveCost) ? `Movement ${r.moveCost}, defense +${r.defense}%` : 'impassable']),
          ...FEATURE.slice(1).map((f) => [f.name, y(f.delta.food, f.delta.prod, f.delta.trade), Number.isFinite(f.moveCost) ? `Movement ${f.moveCost}, defense +${f.defense}%` : 'impassable']),
        ],
      };
    case 'resources':
      return {
        title: 'Resources',
        head: ['Resource', 'Kind', 'Bonus', 'Requires'],
        rows: RESOURCES.filter((r) => r !== null).map((r) => [
          `${r!.icon} ${r!.name}`, RESOURCE_KIND_NAME[r!.kind], y(r!.delta.food, r!.delta.prod, r!.delta.trade),
          RESOURCE_IMPROVEMENT[r!.key] ? IMPROVEMENTS[RESOURCE_IMPROVEMENT[r!.key]]!.name : 'Fishing',
        ]),
      };
    case 'units':
      return {
        title: 'Units',
        head: ['Unit', 'Class', 'Cost', 'Strength', 'Ranged', 'Movement', 'Technology', 'Resources', 'Special'],
        rows: UNIT_TYPES.map((u) => [`${u.icon} ${u.name}${u.replaces !== undefined ? `\n${peopleWith(u)} only, replaces ${UNIT_TYPES[u.replaces].name}` : ''}`, CLASS_NAMES[u.cls], String(u.cost), String(u.strength || '–'),
          u.ranged ? `${u.ranged} (${u.range})` : '–', String(u.moves), techName(u.tech),
          u.resources.map((k) => RESOURCES.find((r) => r?.key === k)?.name ?? k).join(', ') || '–', unitTraits(u)]),
      };
    case 'veterancy':
      return {
        title: 'Ranks and awards',
        head: ['Rank / award', 'Effect', 'Earned by'],
        rows: [
          ...RANKS.slice(1).map((r, i) => [`${r.icon} ${r.name}`, `+${r.strength}% strength, one free award`, `${xpForLevel(i + 1)} XP`]),
          ...AWARDS.map((a) => [`${a.icon} ${a.name}`, a.description, `${a.need}× ${a.deed}`]),
        ],
      };
    case 'buildings':
      return {
        title: 'Buildings',
        head: ['Building', 'Cost', 'Technology', 'Effect'],
        rows: BUILDINGS.filter((b) => !b.wonder && !b.project).map((b) => [`${b.icon} ${b.name}`, b.buildable ? String(b.cost) : '–', techName(b.tech), b.description]),
      };
    case 'wonders':
      return {
        title: 'Wonders and project',
        head: ['Wonder / project', 'Cost', 'Technology', 'Effect'],
        rows: BUILDINGS.filter((b) => b.wonder || b.project).map((b) => [`${b.icon} ${b.name}`, String(b.cost), techName(b.tech), b.description]),
      };
    case 'techs':
      return {
        title: 'Technologies',
        head: ['Technology', 'Tier', 'Cost', 'Prerequisites', 'Unlocks'],
        rows: TECHS.map((t, id) => [t.name, String(t.tier), String(techCost(id)), t.prereqs.map((p) => TECHS[p].name).join(', ') || '–', techUnlocks(id).join('\n') || '–']),
      };
    case 'tenets':
      return {
        title: 'Religious tenets',
        head: ['Tenet', 'Effect'],
        rows: TENETS.map((t) => [t.name, t.description]),
      };
    case 'doctrines':
      return {
        title: 'Doctrines',
        head: ['Doctrine', 'Category', 'Technology', 'Effect'],
        rows: DOCTRINES.map((d) => [d.name, CATEGORY_NAMES[d.category], techName(d.tech), d.description]),
      };
  }
}

export const CATALOG_TABS: CatalogTab[] = ['peoples', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'];

const mdCell = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, '<br>');

/** All tables as Markdown (content of docs/RULES-DATA.md). */
export function catalogMarkdown(): string {
  const parts = [
    '# iv4ever – Game data',
    '',
    'Generated automatically from `src/sim/rules/` (`npm run docs`). Do not edit by hand – rules and explanations are in `RULES.md`.',
  ];
  for (const tab of CATALOG_TABS) {
    const t = catalog(tab);
    parts.push('', `## ${t.title}`, '', `| ${t.head.join(' | ')} |`, `|${t.head.map(() => '---').join('|')}|`);
    for (const r of t.rows) parts.push(`| ${r.map(mdCell).join(' | ')} |`);
  }
  return parts.join('\n') + '\n';
}
