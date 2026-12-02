/**
 * Glossary for nested tooltips: for every term (trait, unit, building, technology, rank, award, game concept)
 * an entry from the rule tables. Known terms in texts automatically become links (`<span data-tip="…">`)
 * that have a tooltip of their own. Pure and DOM-free.
 */
import { BUILDINGS } from '../sim/rules/buildings';
import { techUnlocks, unitTraits } from '../sim/rules/catalog';
import { TECHS, techCost } from '../sim/rules/techs';
import { TRAITS, type TraitKey } from '../sim/rules/traits';
import { CLASS_NAMES, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS, xpForLevel } from '../sim/rules/veterancy';

export interface TipEntry {
  title: string;
  icon?: string;
  /** Short category below the title (e.g. "Trait", "Building"). */
  kind: string;
  /** Text; lines separated by "\n". Known terms are linked when displayed. */
  body: string;
}

/** Game concepts without a rule table of their own – texts follow docs/RULES.md. */
const CONCEPTS: Record<string, TipEntry & { aliases: string[] }> = {
  experienced: {
    title: 'Battle-hardened', kind: 'Concept', aliases: ['battle-hardened', 'Battle-hardened'],
    body: 'New units start one rank higher, i.e. as Veteran.\nTogether with Barracks they start as Elite.',
  },
  wonder: {
    title: 'World wonder', kind: 'Concept', aliases: ['World wonders', 'world wonders', 'World wonder', 'world wonder'],
    body: 'Exists only once in the world. If a world wonder is completed elsewhere first, it disappears from the build queue; the production is kept.',
  },
  traderoute: {
    title: 'Trade route', kind: 'Concept', aliases: ['Trade routes', 'trade routes', 'Trade route', 'trade route'],
    body: 'A merchant establishes it in or next to a city at least 6 tiles away (at most 2 per city).\nYield: 2 + 1 per 8 tiles + 1 abroad; the destination city gets +1.\nWar destroys trade routes between the warring parties.',
  },
  faith: {
    title: 'Faith', kind: 'Concept', aliases: ['Faith', 'faith'],
    body: 'Produced by Shrine (+1), Cathedral (+2) and Eternal Flame (+2) per turn.\nWith 40 faith and Mysticism a civilization founds a religion.',
  },
  doctrine: {
    title: 'Doctrine change', kind: 'Concept', aliases: ['doctrine changes', 'doctrine change', 'Doctrine change'],
    body: 'One doctrine applies per category. Whoever changes it goes through one turn of upheaval.\nChosen in the "Doctrines and religion" window (P).',
  },
  upheaval: {
    title: 'Upheaval', kind: 'Concept', aliases: ['Upheaval', 'upheaval'],
    body: 'Consequence of a doctrine change: one turn without research and without gold.',
  },
  award: {
    title: 'Award', kind: 'Concept', aliases: ['Awards', 'awards', 'Award', 'award'],
    body: 'Permanent bonus of a unit, earned through deeds (e.g. victories in the forest or repelled attacks in a city).\nEvery rank-up grants a free award.',
  },
};

/** Additional spellings (plural) for buildings. */
const BUILDING_PLURALS: Record<string, string[]> = { palisade: ['palisades', 'Palisades'], castle: ['castles', 'Castles'], harbor: ['harbors', 'Harbors'] };

const pct = (v: number) => `${v > 0 ? '+' : ''}${v}%`;

/** Entry for a tooltip ID (`trait:martial`, `unit:3`, `building:palisade`, `tech:5`, `rank:1`, `award:woodsman`, `concept:wonder`). */
export function tipEntry(id: string): TipEntry | null {
  const [kind, key] = id.split(':');
  switch (kind) {
    case 'trait': {
      const t = TRAITS[key as TraitKey];
      return t ? { title: t.name, icon: t.icon, kind: 'Civilization trait', body: t.description } : null;
    }
    case 'unit': {
      const u = UNIT_TYPES[Number(key)];
      if (!u) return null;
      const lines = [
        `${CLASS_NAMES[u.cls]} · cost ${u.cost}`,
        `Strength ${u.strength || '–'}${u.ranged ? ` · ranged ${u.ranged} (range ${u.range})` : ''} · movement ${u.moves} · sight ${u.sight}`,
        u.popCost ? `Costs ${u.popCost} citizen${u.popCost === 1 ? '' : 's'} (city needs size ${u.popCost + 1})` : '',
        u.tech !== null ? `Requires ${TECHS[u.tech].name}` : '',
        unitTraits(u) !== '–' ? unitTraits(u) : '',
        u.replaces !== undefined ? `Replaces ${UNIT_TYPES[u.replaces].name}` : '',
      ];
      return { title: u.name, kind: 'Unit', body: lines.filter(Boolean).join('\n') };
    }
    case 'building': {
      const b = BUILDINGS.find((x) => x.key === key);
      if (!b) return null;
      const head = [b.buildable ? `Cost ${b.cost}` : 'not buildable', b.tech !== null ? `requires ${TECHS[b.tech].name}` : ''].filter(Boolean).join(' · ');
      return { title: b.name, icon: b.icon, kind: b.wonder ? 'World wonder' : 'Building', body: `${head}\n${b.description}` };
    }
    case 'tech': {
      const id = Number(key);
      const t = TECHS[id];
      if (!t) return null;
      const unlocks = techUnlocks(id);
      return {
        title: t.name, kind: `Technology · tier ${t.tier}`,
        body: [`Cost ${techCost(id)}`, t.prereqs.length ? `Prerequisites: ${t.prereqs.map((p) => TECHS[p].name).join(', ')}` : '',
          unlocks.length ? `Unlocks: ${unlocks.map((s) => s.replace(/^\S+\s/, '')).join(', ')}` : ''].filter(Boolean).join('\n'),
      };
    }
    case 'rank': {
      const level = Number(key);
      const r = RANKS[level];
      if (!r || level === 0) return null;
      return {
        title: r.name, icon: r.icon, kind: 'Rank',
        body: `From ${xpForLevel(level)} experience points, ${pct(r.strength)} strength.\nEvery level-up heals +25 HP and grants a free award.`,
      };
    }
    case 'award': {
      const a = AWARDS.find((x) => x.key === key);
      return a ? { title: a.name, icon: a.icon, kind: 'Award', body: `${a.description}.\nEarned by: ${a.need}× ${a.deed}.` } : null;
    }
    case 'concept': {
      const c = CONCEPTS[key];
      return c ? { title: c.title, kind: c.kind, body: c.body } : null;
    }
  }
  return null;
}

/** Spelling → tooltip ID; longer terms first so "trade routes" wins over "trade route". */
let aliasCache: { re: RegExp; ids: Map<string, string> } | null = null;
function aliases(): { re: RegExp; ids: Map<string, string> } {
  if (aliasCache) return aliasCache;
  const ids = new Map<string, string>();
  const add = (word: string, id: string) => {
    if (!ids.has(word)) ids.set(word, id);
  };
  for (const [key, c] of Object.entries(CONCEPTS)) for (const a of c.aliases) add(a, `concept:${key}`);
  RANKS.forEach((r, i) => i > 0 && add(r.name, `rank:${i}`));
  for (const a of AWARDS) add(a.name, `award:${a.key}`);
  UNIT_TYPES.forEach((u, i) => add(u.name, `unit:${i}`));
  for (const b of BUILDINGS) {
    add(b.name, `building:${b.key}`);
    for (const p of BUILDING_PLURALS[b.key] ?? []) add(p, `building:${b.key}`);
  }
  TECHS.forEach((t, i) => add(t.name, `tech:${i}`));
  const words = [...ids.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  aliasCache = { re: new RegExp(`(?<![\\p{L}])(${words.join('|')})(?![\\p{L}])`, 'gu'), ids };
  return aliasCache;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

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

/** Finished tooltip content (HTML) for an ID. */
export function tipHtml(id: string): string {
  const e = tipEntry(id);
  if (!e) return '';
  return `<header><strong>${e.icon ? `${e.icon} ` : ''}${esc(e.title)}</strong><small>${esc(e.kind)}</small></header>
    <div class="tt-body">${e.body.split('\n').map((line) => `<p>${linkify(line, id)}</p>`).join('')}</div>`;
}
