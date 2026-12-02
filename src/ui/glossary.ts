/**
 * Glossar für verschachtelte Tooltips: zu jedem Begriff (Eigenschaft, Einheit, Gebäude, Technologie, Rang,
 * Auszeichnung, Spielbegriff) ein Eintrag aus den Regeltabellen. Bekannte Begriffe in Texten werden automatisch zu
 * Verweisen (`<span data-tip="…">`), die selbst wieder einen Tooltip haben. Rein und ohne DOM.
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
  /** Kurze Einordnung unter dem Titel (z. B. „Eigenschaft“, „Gebäude“). */
  kind: string;
  /** Text; Zeilen mit "\n" getrennt. Bekannte Begriffe werden beim Anzeigen verlinkt. */
  body: string;
}

/** Spielbegriffe ohne eigene Regeltabelle – Texte nach docs/REGELN.md. */
const CONCEPTS: Record<string, TipEntry & { aliases: string[] }> = {
  experienced: {
    title: 'Kampferfahren', kind: 'Begriff', aliases: ['kampferfahren', 'Kampferfahren'],
    body: 'Neue Einheiten starten eine Stufe höher, also als Veteran.\nZusammen mit einer Kaserne starten sie als Elite.',
  },
  wonder: {
    title: 'Weltwunder', kind: 'Begriff', aliases: ['Weltwunder'],
    body: 'Gibt es nur einmal auf der Welt. Wird ein Weltwunder anderswo zuerst fertig, verschwindet es aus der Bauliste; die Produktion bleibt erhalten.',
  },
  traderoute: {
    title: 'Handelsroute', kind: 'Begriff', aliases: ['Handelsrouten', 'Handelsroute'],
    body: 'Ein Händler errichtet sie in oder neben einer mindestens 6 Felder entfernten Stadt (je Stadt höchstens 2).\nErtrag: 2 + 1 je 8 Felder + 1 ins Ausland; die Zielstadt erhält +1.\nKrieg zerstört Handelsrouten zwischen den Kriegsparteien.',
  },
  faith: {
    title: 'Glaube', kind: 'Begriff', aliases: ['Glauben', 'Glaube'],
    body: 'Entsteht in Schrein (+1), Kathedrale (+2) und Ewiger Flamme (+2) je Runde.\nMit 40 Glauben und Mystik gründet ein Volk eine Religion.',
  },
  doctrine: {
    title: 'Leitbildwechsel', kind: 'Begriff', aliases: ['Leitbildwechsel'],
    body: 'Je Bereich gilt ein Leitbild. Wer es wechselt, durchlebt eine Runde Umbruch.\nAuswahl im Fenster „Leitbilder und Religion“ (P).',
  },
  upheaval: {
    title: 'Umbruch', kind: 'Begriff', aliases: ['Umbruch'],
    body: 'Folge eines Leitbildwechsels: eine Runde ohne Forschung und ohne Gold.',
  },
  award: {
    title: 'Auszeichnung', kind: 'Begriff', aliases: ['Auszeichnungen', 'Auszeichnung'],
    body: 'Dauerhafter Bonus einer Einheit, verdient durch Taten (z. B. Siege im Wald oder abgewehrte Angriffe in einer Stadt).\nJeder Rangaufstieg gibt eine freie Auszeichnung.',
  },
};

/** Zusätzliche Schreibweisen (Mehrzahl) für Gebäude. */
const BUILDING_PLURALS: Record<string, string[]> = { palisade: ['Palisaden'], castle: ['Burgen'], harbor: ['Häfen'] };

const pct = (v: number) => `${v > 0 ? '+' : ''}${v} %`;

/** Eintrag zu einer Tooltip-ID (`trait:martial`, `unit:3`, `building:palisade`, `tech:5`, `rank:1`, `award:woodsman`, `concept:wonder`). */
export function tipEntry(id: string): TipEntry | null {
  const [kind, key] = id.split(':');
  switch (kind) {
    case 'trait': {
      const t = TRAITS[key as TraitKey];
      return t ? { title: t.name, icon: t.icon, kind: 'Volkseigenschaft', body: t.description } : null;
    }
    case 'unit': {
      const u = UNIT_TYPES[Number(key)];
      if (!u) return null;
      const lines = [
        `${CLASS_NAMES[u.cls]} · Kosten ${u.cost}`,
        `Stärke ${u.strength || '–'}${u.ranged ? ` · Fernkampf ${u.ranged} (Reichweite ${u.range})` : ''} · Bewegung ${u.moves} · Sicht ${u.sight}`,
        u.popCost ? `Kostet ${u.popCost} Bürger (Stadt braucht Größe ${u.popCost + 1})` : '',
        u.tech !== null ? `Benötigt ${TECHS[u.tech].name}` : '',
        unitTraits(u) !== '–' ? unitTraits(u) : '',
        u.replaces !== undefined ? `Ersetzt ${UNIT_TYPES[u.replaces].name}` : '',
      ];
      return { title: u.name, kind: 'Einheit', body: lines.filter(Boolean).join('\n') };
    }
    case 'building': {
      const b = BUILDINGS.find((x) => x.key === key);
      if (!b) return null;
      const head = [b.buildable ? `Kosten ${b.cost}` : 'nicht baubar', b.tech !== null ? `benötigt ${TECHS[b.tech].name}` : ''].filter(Boolean).join(' · ');
      return { title: b.name, icon: b.icon, kind: b.wonder ? 'Weltwunder' : 'Gebäude', body: `${head}\n${b.description}` };
    }
    case 'tech': {
      const id = Number(key);
      const t = TECHS[id];
      if (!t) return null;
      const unlocks = techUnlocks(id);
      return {
        title: t.name, kind: `Technologie · Stufe ${t.tier}`,
        body: [`Kosten ${techCost(id)}`, t.prereqs.length ? `Voraussetzung: ${t.prereqs.map((p) => TECHS[p].name).join(', ')}` : '',
          unlocks.length ? `Schaltet frei: ${unlocks.map((s) => s.replace(/^\S+\s/, '')).join(', ')}` : ''].filter(Boolean).join('\n'),
      };
    }
    case 'rank': {
      const level = Number(key);
      const r = RANKS[level];
      if (!r || level === 0) return null;
      return {
        title: r.name, icon: r.icon, kind: 'Rang',
        body: `Ab ${xpForLevel(level)} Erfahrungspunkten, ${pct(r.strength)} Stärke.\nJeder Stufenaufstieg heilt +25 LP und gibt eine freie Auszeichnung.`,
      };
    }
    case 'award': {
      const a = AWARDS.find((x) => x.key === key);
      return a ? { title: a.name, icon: a.icon, kind: 'Auszeichnung', body: `${a.description}.\nVerdient durch: ${a.need}× ${a.deed}.` } : null;
    }
    case 'concept': {
      const c = CONCEPTS[key];
      return c ? { title: c.title, kind: c.kind, body: c.body } : null;
    }
  }
  return null;
}

/** Schreibweise → Tooltip-ID; längere Begriffe zuerst, damit „Handelsrouten“ vor „Handel…“ greift. */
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
 * Verweis auf einen Begriff mit eigenem Tooltip. `focusable = false` innerhalb von Knöpfen (Technologiekarten,
 * Volkskarten): dort ist der Knopf selbst das fokussierbare Element.
 */
export function tipTerm(id: string, label: string, focusable = true): string {
  return `<span class="tt-term" data-tip="${esc(id)}"${focusable ? ' tabindex="0"' : ''}>${label}</span>`;
}

/** Text maskieren und bekannte Begriffe verlinken (außer `self`, dem Begriff des Tooltips selbst). */
export function linkify(text: string, self?: string, focusable = true): string {
  const { re, ids } = aliases();
  return esc(text).replace(re, (word) => {
    const id = ids.get(word);
    return id && id !== self ? tipTerm(id, word, focusable) : word;
  });
}

/** Fertiger Tooltip-Inhalt (HTML) zu einer ID. */
export function tipHtml(id: string): string {
  const e = tipEntry(id);
  if (!e) return '';
  return `<header><strong>${e.icon ? `${e.icon} ` : ''}${esc(e.title)}</strong><small>${esc(e.kind)}</small></header>
    <div class="tt-body">${e.body.split('\n').map((line) => `<p>${linkify(line, id)}</p>`).join('')}</div>`;
}
