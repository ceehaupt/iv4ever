// Spielinhalte als Tabellen – eine Quelle für das Handbuch (F1) und docs/REGELN-DATEN.md.
// Rein und ohne DOM, damit es auch in Tests/Node läuft.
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
  /** Zellen; mehrere Einträge in einer Zelle sind durch "\n" getrennt. */
  rows: string[][];
}

/** Was eine Technologie freischaltet – aus den Regeltabellen abgeleitet. */
export function techUnlocks(id: number): string[] {
  const out: string[] = [];
  BUILDINGS.forEach((b) => {
    if (b.tech === id) out.push(`${b.icon} ${b.name}${b.wonder ? ' (Weltwunder)' : ''}`);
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
  if (id === ROAD_TECH) out.push('🛤️ Straße');
  if (id === CLEAR_TECH) out.push('🪓 Roden');
  const effect = TECHS[id].effect;
  if (effect) out.push(`✨ ${effect}`);
  return out;
}

/** Volk, dem eine Spezialeinheit gehört. */
/** Besonderheiten einer Einheit (Fähigkeiten, Boni, Startvorteile) – je Eintrag eine Zeile. */
export function unitTraits(u: (typeof UNIT_TYPES)[number]): string {
  const out: string[] = [];
  if (u.canFound) out.push('Gründet Städte');
  if (u.canWork) out.push(`Verbessert Felder${u.workRate && u.workRate !== 1 ? ` (${Math.round((u.workRate - 1) * 100)} % schneller)` : ''}`);
  if (u.trade) out.push('Errichtet Handelsrouten');
  if (u.missionary) out.push('Verbreitet die Staatsreligion');
  for (const [cls, pct] of Object.entries(u.vs ?? {})) out.push(`+${pct} % gegen ${CLASS_NAMES[cls as keyof typeof CLASS_NAMES]}`);
  if (u.vsCity) out.push(`+${u.vsCity} % beim Angriff auf Städte`);
  if (u.cityDefense) out.push(`+${u.cityDefense} % Verteidigung in Städten`);
  if (u.naval) out.push(u.ocean ? 'Hochseetauglich' : 'Nur Küstengewässer');
  if (u.cargo) out.push(`Transportiert ${u.cargo} Landeinheiten`);
  if (u.airCargo) out.push(`Trägt ${u.airCargo} Flugzeuge`);
  if (u.air) out.push('Startet von Stadt oder Träger');
  if (u.interceptor) out.push('Fängt Luftangriffe ab');
  if (u.antiAir) out.push(`Beschießt Flugzeuge im Umkreis ${u.antiAir}`);
  if (u.sight > 1 && !u.naval && !u.air) out.push(`Sichtweite ${u.sight}`);
  for (const a of u.startAwards ?? []) out.push(`Startet mit „${AWARDS[a].name}“`);
  if (u.startRank) out.push(`Startet als ${RANKS[u.startRank].name}`);
  return out.join('\n') || '–';
}

/** Volk, dem eine Spezialeinheit gehört (für Handbuch und Regeltabellen). */
export const peopleWith = (u: (typeof UNIT_TYPES)[number]) => PERSONAS.find((p) => UNIT_TYPES[p.unique] === u)?.people ?? '?';

const y = (f: number, p: number, t: number) => `🌾${f} ⚒️${p} 💰${t}`;
const techName = (id: number | null) => (id === null ? '–' : TECHS[id].name);

export function catalog(tab: CatalogTab): CatalogTable {
  switch (tab) {
    case 'peoples':
      return {
        title: 'Völker',
        // Eigenschaften gehören zum Herrscher, die Spezialeinheit zum Volk.
        head: ['Volk', 'Herrscher und Eigenschaften', 'Spezialeinheit', 'Hauptstadt'],
        rows: PERSONAS.map((p) => {
          const u = UNIT_TYPES[p.unique];
          return [p.people, p.leaders.map((l) => `${l.name}: ${l.traits.map((t) => `${TRAITS[t].icon} ${TRAITS[t].name}`).join(', ')}`).join('\n'),
            `${u.icon} ${u.name} (statt ${UNIT_TYPES[u.replaces ?? p.unique].name})`, p.cities[0]];
        }),
      };
    case 'terrain':
      return {
        title: 'Gelände',
        head: ['Gelände', 'Erträge', 'Hinweis'],
        rows: [
          ...TERRAIN.map((t) => [t.name, y(t.yields.food, t.yields.prod, t.yields.trade), t.water ? 'Wasser – nur Schiffe' : '']),
          ...RELIEF.slice(1).map((r) => [r.name, `+${r.delta.prod} ⚒️`, Number.isFinite(r.moveCost) ? `Bewegung ${r.moveCost}, Verteidigung +${r.defense} %` : 'unpassierbar']),
          ...FEATURE.slice(1).map((f) => [f.name, y(f.delta.food, f.delta.prod, f.delta.trade), Number.isFinite(f.moveCost) ? `Bewegung ${f.moveCost}, Verteidigung +${f.defense} %` : 'unpassierbar']),
        ],
      };
    case 'resources':
      return {
        title: 'Ressourcen',
        head: ['Ressource', 'Art', 'Bonus', 'Braucht'],
        rows: RESOURCES.filter((r) => r !== null).map((r) => [
          `${r!.icon} ${r!.name}`, RESOURCE_KIND_NAME[r!.kind], y(r!.delta.food, r!.delta.prod, r!.delta.trade),
          RESOURCE_IMPROVEMENT[r!.key] ? IMPROVEMENTS[RESOURCE_IMPROVEMENT[r!.key]]!.name : 'Fischerei',
        ]),
      };
    case 'units':
      return {
        title: 'Einheiten',
        head: ['Einheit', 'Klasse', 'Kosten', 'Stärke', 'Fernkampf', 'Bewegung', 'Technologie', 'Ressourcen', 'Besonderheit'],
        rows: UNIT_TYPES.map((u) => [`${u.icon} ${u.name}${u.replaces !== undefined ? `\nnur ${peopleWith(u)}, statt ${UNIT_TYPES[u.replaces].name}` : ''}`, CLASS_NAMES[u.cls], String(u.cost), String(u.strength || '–'),
          u.ranged ? `${u.ranged} (${u.range})` : '–', String(u.moves), techName(u.tech),
          u.resources.map((k) => RESOURCES.find((r) => r?.key === k)?.name ?? k).join(', ') || '–', unitTraits(u)]),
      };
    case 'veterancy':
      return {
        title: 'Ränge und Auszeichnungen',
        head: ['Rang / Auszeichnung', 'Wirkung', 'Erreicht durch'],
        rows: [
          ...RANKS.slice(1).map((r, i) => [`${r.icon} ${r.name}`, `+${r.strength} % Stärke, eine Auszeichnung frei`, `${xpForLevel(i + 1)} EP`]),
          ...AWARDS.map((a) => [`${a.icon} ${a.name}`, a.description, `${a.need}× ${a.deed}`]),
        ],
      };
    case 'buildings':
      return {
        title: 'Gebäude',
        head: ['Gebäude', 'Kosten', 'Technologie', 'Wirkung'],
        rows: BUILDINGS.filter((b) => !b.wonder && !b.project).map((b) => [`${b.icon} ${b.name}`, b.buildable ? String(b.cost) : '–', techName(b.tech), b.description]),
      };
    case 'wonders':
      return {
        title: 'Wunder und Projekt',
        head: ['Wunder / Projekt', 'Kosten', 'Technologie', 'Wirkung'],
        rows: BUILDINGS.filter((b) => b.wonder || b.project).map((b) => [`${b.icon} ${b.name}`, String(b.cost), techName(b.tech), b.description]),
      };
    case 'techs':
      return {
        title: 'Technologien',
        head: ['Technologie', 'Stufe', 'Kosten', 'Voraussetzungen', 'Schaltet frei'],
        rows: TECHS.map((t, id) => [t.name, String(t.tier), String(techCost(id)), t.prereqs.map((p) => TECHS[p].name).join(', ') || '–', techUnlocks(id).join('\n') || '–']),
      };
    case 'tenets':
      return {
        title: 'Lehren der Religionen',
        head: ['Lehre', 'Wirkung'],
        rows: TENETS.map((t) => [t.name, t.description]),
      };
    case 'doctrines':
      return {
        title: 'Leitbilder',
        head: ['Leitbild', 'Bereich', 'Technologie', 'Wirkung'],
        rows: DOCTRINES.map((d) => [d.name, CATEGORY_NAMES[d.category], techName(d.tech), d.description]),
      };
  }
}

export const CATALOG_TABS: CatalogTab[] = ['peoples', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'];

const mdCell = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, '<br>');

/** Alle Tabellen als Markdown (Inhalt von docs/REGELN-DATEN.md). */
export function catalogMarkdown(): string {
  const parts = [
    '# iv4ever – Spieldaten',
    '',
    'Automatisch aus `src/sim/rules/` erzeugt (`npm run docs`). Nicht von Hand bearbeiten – Regeln und Erklärungen stehen in `REGELN.md`.',
  ];
  for (const tab of CATALOG_TABS) {
    const t = catalog(tab);
    parts.push('', `## ${t.title}`, '', `| ${t.head.join(' | ')} |`, `|${t.head.map(() => '---').join('|')}|`);
    for (const r of t.rows) parts.push(`| ${r.map(mdCell).join(' | ')} |`);
  }
  return parts.join('\n') + '\n';
}
