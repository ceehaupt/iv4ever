/**
 * Glossary for nested tooltips: for every term (trait, unit, building, technology, rank, award, improvement, resource kind, game concept)
 * an entry from the rule tables. Known terms in texts automatically become links (`<span data-tip="…">`)
 * that have a tooltip of their own. Pure and DOM-free. Texts in the current language (src/i18n).
 */
import { type Key, lang, type Lang, t, tUnchecked } from '../i18n';
import * as N from '../i18n/rules';
import { BUILDINGS } from '../sim/rules/buildings';
import { DOCTRINES } from '../sim/rules/doctrines';
import { CLEAR_TECH, CLEAR_TURNS, IMPROVEMENTS, RESOURCE_IMPROVEMENT, ROAD_TECH, ROAD_TURNS } from '../sim/rules/improvements';
import { PROCESSES } from '../sim/rules/processes';
import { RESOURCES } from '../sim/rules/resources';
import { peopleWith, techUnlocks, unitTraits } from '../sim/rules/catalog';
import { type People, PERSONAS, unitForPeople } from '../sim/rules/leaders';
import { emblemUrl } from '../render/emblems';
import { slotColor } from '../render/palette';
import { TECHS, techCost } from '../sim/rules/techs';
import { leaderBio } from './leaderBios';
import { techImage } from './techImages';
import { TRAITS, type TraitKey } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS, xpForLevel } from '../sim/rules/veterancy';

export interface TipEntry {
  title: string;
  icon?: string;
  /** Short category below the title (e.g. "Trait", "Building"). */
  kind: string;
  /** Text; lines separated by "\n". Known terms are linked when displayed. */
  body: string;
  /** Traits shown before the body – only their names, each with its own tooltip for the effect (leaders). */
  traits?: readonly TraitKey[];
  /** Plain text in small print below the body (sources, licenses); not linked. */
  credit?: string;
  /** Civilization (PERSONAS slot) a unique unit belongs to: shown with its emblem above the body. */
  people?: number;
}

/** Game concepts without a rule table of their own – texts (glossary.<concept>.*) follow docs/RULES.md. */
const CONCEPTS = ['experienced', 'wonder', 'traderoute', 'faith', 'doctrine', 'upheaval', 'award', 'mood', 'unrest', 'supply', 'tradenetwork', 'culture', 'upkeep', 'pollution'] as const;
type Concept = (typeof CONCEPTS)[number];
/** Title, body or spellings ("|"-separated) of a concept in the current language. */
const conceptText = (c: Concept, part: 'title' | 'body' | 'aliases'): string => tUnchecked(`glossary.${c}.${part}` satisfies Key);

/** Buildings with additional spellings (plural, glossary.plural.<key>). */
const BUILDING_PLURALS = ['palisade', 'castle', 'harbor'] as const;

/** Entry for a tooltip ID (`trait:martial`, `unit:3`, `building:palisade`, `tech:5`, `rank:1`, `award:woodsman`, `improvement:2`, `process:1`, `resource:5`, `leader:3.1`, `job:road`, `doctrine:3`, `resourcekind:1`, `concept:wonder`). */
export function tipEntry(id: string): TipEntry | null {
  const [kind, key] = id.split(':');
  switch (kind) {
    case 'trait': {
      const tr = TRAITS[key as TraitKey];
      return tr ? { title: N.traitName(tr.key), icon: tr.icon, kind: t('tip.kindTrait'), body: N.traitDescription(tr.key) } : null;
    }
    case 'unit': {
      const type = Number(key);
      const u = UNIT_TYPES[type];
      if (!u) return null;
      const traits = unitTraits(u);
      const lines = [
        t('tip.unitClassCost', { cls: N.className(u.cls), cost: u.cost }),
        t('tip.unitStats', { strength: String(u.strength || '–'), ranged: u.ranged ?? 0, range: u.range ?? 0, moves: u.moves, sight: u.sight }),
        u.popCost ? t('tip.unitPopCost', { n: u.popCost, size: u.popCost + 1 }) : '',
        u.tech !== null ? t('tip.requires', { tech: N.techName(u.tech) }) : '',
        traits !== '–' ? traits : '',
        u.replaces !== undefined ? t('tip.replaces', { unit: N.unitName(u.replaces) }) : '',
      ];
      const people = u.replaces !== undefined ? PERSONAS.findIndex((p) => p.unique === type) : -1;
      return { title: N.unitName(type), kind: t('tip.kindUnit'), body: lines.filter(Boolean).join('\n'), people: people >= 0 ? people : undefined };
    }
    case 'building': {
      const i = BUILDINGS.findIndex((x) => x.key === key);
      const b = BUILDINGS[i];
      if (!b) return null;
      const head = [b.buildable ? t('tip.cost', { cost: b.cost }) : t('tip.notBuildable'), b.tech !== null ? t('tip.requiresLower', { tech: N.techName(b.tech) }) : ''].filter(Boolean).join(' · ');
      return { title: N.buildingName(i), icon: b.icon, kind: b.wonder ? t('tip.kindWonder') : t('tip.kindBuilding'), body: `${head}\n${N.buildingDescription(i)}` };
    }
    case 'tech': {
      const id = Number(key);
      const x = TECHS[id];
      if (!x) return null;
      const unlocks = techUnlocks(id);
      const img = techImage(id);
      return {
        title: N.techName(id), kind: t('tip.kindTech', { tier: x.tier }),
        credit: img ? t('tip.leaderImage', { artist: img.artist, license: img.license }) : undefined,
        body: [N.techDescription(id), t('tip.cost', { cost: techCost(id) }), x.prereqs.length ? t('tip.prereqs', { list: x.prereqs.map((p) => N.techName(p)).join(', ') }) : '',
          unlocks.length ? t('tip.unlocks', { list: unlocks.map((s) => s.replace(/^\S+\s/, '')).join(', ') }) : ''].filter(Boolean).join('\n'),
      };
    }
    case 'rank': {
      const level = Number(key);
      const r = RANKS[level];
      if (!r || level === 0) return null;
      return { title: N.rankName(level), icon: r.icon, kind: t('tip.kindRank'), body: t('tip.rankBody', { xp: xpForLevel(level), strength: r.strength }) };
    }
    case 'award': {
      const i = AWARDS.findIndex((x) => x.key === key);
      const a = AWARDS[i];
      return a ? { title: N.awardName(i), icon: a.icon, kind: t('tip.kindAward'), body: t('tip.awardBody', { description: N.awardDescription(i), need: a.need, deed: N.awardDeed(i) }) } : null;
    }
    case 'improvement': {
      const id = Number(key);
      const im = IMPROVEMENTS[id];
      if (!im) return null;
      const yields = yieldText(im.delta);
      const taps = RESOURCES.flatMap((r, i) => (r && RESOURCE_IMPROVEMENT[r.key] === id ? [N.resourceName(i)] : []));
      return {
        title: N.improvementName(id), icon: im.icon, kind: t('tip.kindImprovement'),
        body: [t('tip.improvementWork', { tech: N.techName(im.tech), turns: im.turns }), yields ? t('tip.improvementYield', { yields }) : '',
          taps.length ? t('tip.improvementTaps', { list: taps.join(', ') }) : ''].filter(Boolean).join('\n'),
      };
    }
    case 'job': {
      if (key === 'road') return { title: N.jobName('road'), icon: '🛤️', kind: t('tip.kindImprovement'), body: `${t('tip.improvementWork', { tech: N.techName(ROAD_TECH), turns: ROAD_TURNS })}\n${t('tip.roadBody')}` };
      if (key === 'clear') return { title: t('tech.clearForest'), icon: '🪓', kind: t('tip.kindJob'), body: `${t('tip.improvementWork', { tech: N.techName(CLEAR_TECH), turns: CLEAR_TURNS })}\n${t('tip.clearBody')}` };
      return null;
    }
    case 'doctrine': {
      const i = Number(key);
      const d = DOCTRINES[i];
      if (!d) return null;
      return { title: N.doctrineName(i), icon: '📜', kind: t('tip.kindDoctrine', { category: N.doctrineCategoryName(d.category) }),
        body: [d.tech !== null ? t('tip.requires', { tech: N.techName(d.tech) }) : '', N.doctrineDescription(i)].filter(Boolean).join('\n') };
    }
    case 'leader': {
      // key = "<civilization slot>.<leader index>"
      const [slot, r] = key.split('.').map(Number);
      const l = PERSONAS[slot]?.leaders[r];
      if (!l) return null;
      const bio = leaderBio(l.name);
      const credit = bio ? [t('tip.leaderText', { article: bio.article, license: bio.textLicense.name }), bio.image ? t('tip.leaderImage', { artist: bio.image.artist, license: bio.image.license }) : ''].filter(Boolean).join(' · ') : undefined;
      return {
        title: N.leaderName(slot, r), kind: t('tip.kindLeader', { people: N.peopleName(slot) }),
        traits: l.traits, body: bio?.text ?? '', credit,
      };
    }
    case 'process': {
      const i = Number(key);
      const p = PROCESSES[i];
      if (!p) return null;
      return { title: N.processName(i), icon: p.icon, kind: t('tip.kindProcess'), body: `${t('tip.requires', { tech: N.techName(p.tech) })}\n${N.processDescription(i)}\n${t('tip.processBody')}` };
    }
    case 'resource': {
      const i = Number(key);
      const r = RESOURCES[i];
      if (!r) return null;
      const imp = RESOURCE_IMPROVEMENT[r.key];
      return {
        title: N.resourceName(i), icon: r.icon, kind: t('tip.kindResource', { kind: N.resourceKindName(r.kind) }),
        body: [t('tip.improvementYield', { yields: yieldText(r.delta) }), imp ? t('tip.resourceNeeds', { improvement: N.improvementName(imp) }) : ''].filter(Boolean).join('\n'),
      };
    }
    case 'resourcekind': {
      const kind = Number(key);
      const body = ([t('tip.resourceKindBonus'), t('tip.resourceKindLuxury'), t('tip.resourceKindStrategic')] as const)[kind];
      return body ? { title: N.resourceKindName(kind), kind: t('tip.kindResourceKind'), body } : null;
    }
    case 'concept': {
      const c = key as Concept;
      return CONCEPTS.includes(c) ? { title: conceptText(c, 'title'), kind: t('tip.kindConcept'), body: conceptText(c, 'body') } : null;
    }
  }
  return null;
}

/** Spelling → tooltip ID per language; longer terms first so "trade routes" wins over "trade route". */
const aliasCache = new Map<Lang, { re: RegExp; ids: Map<string, string> }>();
function aliases(): { re: RegExp; ids: Map<string, string> } {
  const cached = aliasCache.get(lang());
  if (cached) return cached;
  const ids = new Map<string, string>();
  const add = (word: string, id: string) => {
    if (word && !ids.has(word)) ids.set(word, id);
  };
  for (const c of CONCEPTS) for (const a of conceptText(c, 'aliases').split('|')) add(a, `concept:${c}`);
  RANKS.forEach((_, i) => i > 0 && add(N.rankName(i), `rank:${i}`));
  AWARDS.forEach((a, i) => add(N.awardName(i), `award:${a.key}`));
  UNIT_TYPES.forEach((_, i) => add(N.unitName(i), `unit:${i}`));
  BUILDINGS.forEach((b, i) => add(N.buildingName(i), `building:${b.key}`));
  for (const key of BUILDING_PLURALS) for (const p of t(`glossary.plural.${key}`).split('|')) add(p, `building:${key}`);
  TECHS.forEach((_, i) => add(N.techName(i), `tech:${i}`));
  const words = [...ids.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const entry = { re: new RegExp(`(?<![\\p{L}])(${words.join('|')})(?![\\p{L}])`, 'gu'), ids };
  aliasCache.set(lang(), entry);
  return entry;
}

/** Non-zero yields as "+1 🍞 +2 ⚒️". */
function yieldText(d: { food: number; prod: number; trade: number }): string {
  return ([[d.food, '🍞'], [d.prod, '⚒️'], [d.trade, '💰']] as const).filter(([v]) => v).map(([v, s]) => `+${v} ${s}`).join(' ');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Link to a term with its own tooltip. `focusable = false` inside buttons (technology cards,
 * civilization cards): there the button itself is the focusable element.
 */
export function tipTerm(id: string, label: string, focusable = true): string {
  return `<span class="tt-term" data-tip="${esc(id)}"${focusable ? ' tabindex="0"' : ''}>${label}</span>`;
}

/** Escape text and link known terms (except `self`, the tooltip's own term). */
export function linkify(text: string, self?: string, focusable = true): string {
  const { re, ids } = aliases();
  return esc(text).replace(re, (word) => {
    const id = ids.get(word);
    return id && id !== self ? tipTerm(id, word, focusable) : word;
  });
}

/**
 * What a technology unlocks, as HTML with nested tooltips (buildings, improvements, units, doctrines, terms in effects).
 * Same order as techUnlocks. focusable = false inside buttons (technology cards).
 */
/**
 * Unlocks of a technology as HTML lines. With `own`: only what this player can build – their civilization's unique
 * unit in place of the standard unit, other civilizations' unique units left out (technology window).
 * Without: everything, unique units with their civilization (handbook).
 */
export function techUnlockHtml(id: number, focusable = true, own?: { people: People | undefined }): string[] {
  const term = (tip: string, label: string) => tipTerm(tip, label, focusable);
  const out: string[] = [];
  BUILDINGS.forEach((b, i) => {
    if (b.tech === id) out.push(`${b.icon} ${term(`building:${b.key}`, esc(N.buildingName(i)))}${b.wonder ? ` (${esc(t('tech.worldWonder'))})` : ''}`);
  });
  IMPROVEMENTS.forEach((imp, i) => {
    if (imp && imp.tech === id) out.push(`${imp.icon} ${term(`improvement:${i}`, esc(N.improvementName(i)))}`);
  });
  UNIT_TYPES.forEach((u, k) => {
    if (own) {
      if (u.replaces !== undefined) return;
      const shown = unitForPeople(own.people, k);
      const s = UNIT_TYPES[shown];
      if (s.tech === id) out.push(`${s.icon} ${term(`unit:${shown}`, esc(N.unitName(shown)))}`);
      return;
    }
    if (u.tech === id) out.push(`${u.icon} ${term(`unit:${k}`, esc(N.unitName(k)))}${u.replaces !== undefined ? ` (${esc(peopleWith(u))})` : ''}`);
  });
  DOCTRINES.forEach((d, i) => {
    if (d.tech === id) out.push(`📜 ${term(`doctrine:${i}`, esc(N.doctrineName(i)))}`);
  });
  PROCESSES.forEach((p, i) => {
    if (p.tech === id) out.push(`${p.icon} ${term(`process:${i}`, esc(N.processName(i)))} (${esc(t('tip.kindProcess'))})`);
  });
  if (id === ROAD_TECH) out.push(`🛤️ ${term('job:road', esc(N.jobName('road')))}`);
  if (id === CLEAR_TECH) out.push(`🪓 ${term('job:clear', esc(t('tech.clearForest')))}`);
  const effect = N.techEffect(id);
  if (effect) out.push(`✨ ${linkify(effect, `tech:${id}`, focusable)}`);
  return out;
}

/** Finished tooltip content (HTML) for an ID. */
export function tipHtml(id: string): string {
  const e = tipEntry(id);
  if (!e) return '';
  return `<header><strong>${e.icon ? `${e.icon} ` : ''}${esc(e.title)}</strong><small>${esc(e.kind)}</small></header>
    <div class="tt-body">${e.people !== undefined ? `<p class="tt-people"><img alt="" src="${emblemUrl(e.people, slotColor(e.people), 48)}">${esc(t('tip.uniqueUnitOf', { people: N.peopleName(e.people) }))}</p>` : ''}${e.traits?.length ? `<p class="tt-traits">${e.traits.map((k) => `${TRAITS[k].icon} ${tipTerm(`trait:${k}`, esc(N.traitName(k)))}`).join(' · ')}</p>` : ''}${(e.body ? e.body.split('\n') : []).map((line) => `<p>${linkify(line, id)}</p>`).join('')}</div>${e.credit ? `<small class="tt-credit">${esc(e.credit)}</small>` : ''}`;
}
