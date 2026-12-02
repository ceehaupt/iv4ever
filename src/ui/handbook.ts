import { emblemUrl } from '../render/emblems';
import { PLAYER_COLORS, slotColor } from '../render/palette';
import type { UnitStyle } from '../render/unitLayer';
import { unitPortraitUrl } from '../render/unitPortrait';
import { catalog, type CatalogTab, peopleWith } from '../sim/rules/catalog';
import { PERSONAS } from '../sim/rules/leaders';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { linkify, tipTerm } from './glossary';
import { leaderBio, leaderImageUrl } from './leaderBios';
import { closeTooltips, installTooltips, setTooltipUnitLook } from './tooltip';

/**
 * Handbuch (F1): alle Spielinhalte direkt aus den Regeltabellen, mit eigenen Kurztexten.
 * Wird erst beim Öffnen geladen (eigener Code-Chunk).
 */
type Tab = CatalogTab | 'basics';

const TABS: [Tab, string][] = [
  ['basics', 'Grundlagen'], ['peoples', 'Völker'], ['terrain', 'Gelände'], ['resources', 'Ressourcen'], ['units', 'Einheiten'], ['veterancy', 'Ränge'],
  ['buildings', 'Gebäude'], ['wonders', 'Wunder & Projekt'], ['techs', 'Technologien'], ['doctrines', 'Leitbilder'], ['tenets', 'Religion'],
];

/** Tabelle; `rowAttrs` liefert zusätzliche Attribute je Zeile (Klasse, Sprungziel). */
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Bildnachweise der Herrscher (Commons, Urheber und Lizenz je Bild) – aufklappbar unter der Völkertabelle. */
function leaderCredits(): string {
  const items = PERSONAS.flatMap((p) => p.leaders).flatMap((l) => {
    const b = leaderBio(l.name);
    return b?.image
      ? [`<li>${esc(l.name)}: ${esc(b.image.artist)}, <a href="${b.image.source}" target="_blank" rel="noopener">${esc(b.image.license)}</a></li>`]
      : [];
  });
  return items.length
    ? `<details class="credits"><summary>Bildnachweise (Wikimedia Commons)</summary><ul>${items.join('')}</ul></details>`
    : '';
}

function table(head: string[], rows: string[][], rowAttrs: (i: number) => string = () => ''): string {
  return `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr ${rowAttrs(i)}>${r.map((c) => `<td>${c.replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** Einheitenbild im eingestellten Stil (Low-Poly-Figur oder Plakette). */
function portrait(type: number): string {
  return `<img class="unit-portrait${options.unitStyle === 'lowpoly' ? ' lowpoly' : ''}" alt="" src="${unitPortraitUrl(type, options.unitStyle, options.color)}">`;
}

/**
 * Einheiten mit Bild im eingestellten Stil. Spezialeinheiten der Völker stehen eingerückt direkt unter der
 * Einheit, die sie ersetzen; Werte, die sich von ihr unterscheiden, sind hervorgehoben.
 */
function unitTable(): string {
  const t = catalog('units');
  const order: number[] = [];
  UNIT_TYPES.forEach((u, i) => {
    if (u.replaces !== undefined) return;
    order.push(i);
    UNIT_TYPES.forEach((s, j) => {
      if (s.replaces === i) order.push(j);
    });
  });
  const rows = order.map((i) => {
    const u = UNIT_TYPES[i];
    const img = portrait(i);
    const base = u.replaces !== undefined ? UNIT_TYPES[u.replaces] : null;
    const owner = PERSONAS.findIndex((p) => p.unique === i);
    const crest = owner >= 0 ? `<img class="emblem tiny" alt="" src="${emblemUrl(owner, slotColor(owner))}">` : '';
    const tag = base ? `<span class="unit-tag" title="Nur für dieses Volk baubar">${crest}${peopleWith(u)} · ersetzt ${base.name}</span>` : '';
    const name = `<span class="unit-name">${img}<span>${u.name}${tag}</span></span>`;
    // Besonderheit: bekannte Begriffe (Ränge, Auszeichnungen …) als verschachtelte Tooltips
    const traitCol = t.head.indexOf('Besonderheit') - 1;
    const fmt = (cells: string[]) => cells.map((c, k) => (k === traitCol ? c.split('\n').map((l) => linkify(l)).join('\n') : c));
    const rawBase = u.replaces !== undefined ? t.rows[u.replaces].slice(1) : null;
    const stats = fmt(t.rows[i].slice(1));
    const baseStats = rawBase && fmt(rawBase);
    // Abweichungen hervorheben – in mehrzeiligen Zellen (Besonderheit) nur die neuen Zeilen.
    const diff = (c: string, k: number): string => {
      if (!baseStats || !rawBase || baseStats[k] === c) return c;
      const was = baseStats[k].split('\n');
      const title = `${UNIT_TYPES[u.replaces!].name}: ${rawBase[k].replace(/\n/g, ', ').replace(/"/g, '&quot;')}`;
      return c.split('\n').map((line) => (was.includes(line) ? line : `<b class="unit-diff" title="${title}">${line}</b>`)).join('\n');
    };
    return [name, ...stats.map(diff)];
  });
  return table(t.head, rows, (k) => `data-unit="${order[k]}"${UNIT_TYPES[order[k]].replaces !== undefined ? ' class="unique"' : ''}`);
}

function content(tab: Tab): string {
  switch (tab) {
    case 'basics':
      return `<p>Ziel ist es, ein Volk von der ersten Siedlung bis zur Raumfahrt zu führen. Gewinnen kannst du durch Eroberung,
        Vorherrschaft, Kultur, das Großprojekt „Aufbruch“ oder die höchste Punktzahl beim Rundenlimit.</p>
        <ul>
          <li><b>Städte</b> wachsen durch Nahrung, bauen mit Produktion und erzeugen Handel (Forschung/Gold).</li>
          <li><b>Stimmung</b> und <b>Versorgung</b> begrenzen das Wachstum: Luxusgüter, Gebäude und Leitbilder helfen.</li>
          <li><b>Arbeiter</b> verbessern Felder; Ressourcen wirken erst verbessert – auf der Karte zeigt das eine gefüllte Plakette mit ✓. Straßen und Flüsse bilden das Handelsnetz.</li>
          <li><b>Kampf</b>: Lebenspunkte, Gelände, Flüsse und Befestigung zählen; die Vorschau zeigt die Siegchance.</li>
          <li><b>Diplomatie</b>: Grundzustand ist Frieden; Krieg muss erklärt werden. Handel mit Gold und Technologien.</li>
        </ul>
        <p>Alle Zahlen findest du in den anderen Reitern sowie in <code>docs/REGELN.md</code> und <code>docs/REGELN-DATEN.md</code>.</p>`;
    case 'units':
      return unitTable();
    case 'peoples': {
      // Wappen vor dem Volksnamen; Spezialeinheit mit Bild und Sprung zur Einheitenliste
      const t = catalog(tab);
      const col = t.head.indexOf('Spezialeinheit');
      const leaderCol = t.head.indexOf('Herrscher und Eigenschaften');
      const rows = t.rows.map((r, i) => {
        const out = [`<span class="unit-name"><img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}"><span>${r[0]}</span></span>`, ...r.slice(1)];
        // Je Herrscher seine Eigenschaften, nur mit Titel – die volle Wirkung zeigt der (verschachtelte) Tooltip
        // Je Herrscher Bild (Commons, Nachweis im Titel und unter der Tabelle), Name und Eigenschaften.
        out[leaderCol] = PERSONAS[i].leaders.map((l) => {
          const url = leaderImageUrl(l.name);
          const img = leaderBio(l.name)?.image;
          const face = url && img ? `<img class="leader-face hb" alt="" src="${url}" title="Bild: ${esc(img.artist)}, ${esc(img.license)}">` : '';
          return `<div class="leader-row">${face}<b>${l.name}</b><span class="trait-list">${l.traits.map((k) => tipTerm(`trait:${k}`, `${TRAITS[k].icon} ${TRAITS[k].name}`)).join('')}</span></div>`;
        }).join('');
        const u = PERSONAS[i].unique;
        const base = UNIT_TYPES[UNIT_TYPES[u].replaces ?? u];
        out[col] = `<button type="button" class="unit-link" data-goto-unit="${u}" title="In der Einheitenliste zeigen">
          ${portrait(u)}<span><b>${UNIT_TYPES[u].name}</b><small>statt ${base.name}</small></span></button>`;
        return out;
      });
      return table(t.head, rows) + leaderCredits();
    }
    default: {
      const t = catalog(tab);
      return table(t.head, t.rows);
    }
  }
}

export interface HandbookOptions {
  /** Einheitenbilder wie auf der Karte (Einstellung „Einheiten“). */
  unitStyle: UnitStyle;
  /** Spielerfarbe für die Einheitenbilder. */
  color: number;
}

let current: Tab = 'basics';
let options: HandbookOptions = { unitStyle: 'lowpoly', color: PLAYER_COLORS[0] };

function render(el: HTMLElement): void {
  closeTooltips(); // Begriffe des alten Reiters verschwinden
  el.innerHTML = `<div class="panel handbook-box" role="dialog" aria-label="Handbuch">
    <header><h2>Handbuch</h2><button type="button" class="x" data-close aria-label="Schließen">✕</button></header>
    <nav>${TABS.map(([k, n]) => `<button type="button" data-tab="${k}" class="${k === current ? 'active' : ''}">${n}</button>`).join('')}</nav>
    <div class="handbook-content">${content(current)}</div></div>`;
}

export function openHandbook(el: HTMLElement, opts: Partial<HandbookOptions> = {}): void {
  options = { ...options, ...opts };
  installTooltips();
  setTooltipUnitLook(options.unitStyle, options.color);
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === el || t.closest('[data-close]')) {
        el.hidden = true;
        closeTooltips();
        return;
      }
      const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined;
      if (tab) {
        current = tab;
        render(el);
        return;
      }
      // Sprung von „Völker“ zur Spezialeinheit in der Einheitenliste: Reiter wechseln, hinscrollen, kurz hervorheben
      const unit = t.closest<HTMLElement>('[data-goto-unit]')?.dataset.gotoUnit;
      if (unit !== undefined) {
        current = 'units';
        render(el);
        const row = el.querySelector<HTMLElement>(`tr[data-unit="${unit}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        row.classList.add('flash');
        row.tabIndex = -1;
        row.focus({ preventScroll: true });
        setTimeout(() => row.classList.remove('flash'), 1600);
      }
    });
  }
  render(el);
  el.hidden = false;
}
