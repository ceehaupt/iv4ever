import { emblemUrl } from '../render/emblems';
import { PLAYER_COLORS, slotColor } from '../render/palette';
import type { UnitStyle } from '../render/unitLayer';
import { unitPortraitUrl } from '../render/unitPortrait';
import { catalog, type CatalogTab, peopleWith } from '../sim/rules/catalog';
import { UNIT_TYPES } from '../sim/rules/units';

/**
 * Handbuch (F1): alle Spielinhalte direkt aus den Regeltabellen, mit eigenen Kurztexten.
 * Wird erst beim Öffnen geladen (eigener Code-Chunk).
 */
type Tab = CatalogTab | 'basics';

const TABS: [Tab, string][] = [
  ['basics', 'Grundlagen'], ['peoples', 'Völker'], ['terrain', 'Gelände'], ['resources', 'Ressourcen'], ['units', 'Einheiten'], ['veterancy', 'Ränge'],
  ['buildings', 'Gebäude'], ['wonders', 'Wunder & Projekt'], ['techs', 'Technologien'], ['doctrines', 'Leitbilder'], ['tenets', 'Religion'],
];

function table(head: string[], rows: string[][], rowClass: (i: number) => string = () => ''): string {
  return `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr class="${rowClass(i)}">${r.map((c) => `<td>${c.replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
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
    const img = `<img class="unit-portrait${options.unitStyle === 'pixel' ? ' pixel' : ''}" alt="" src="${unitPortraitUrl(i, options.unitStyle, options.color)}">`;
    const base = u.replaces !== undefined ? UNIT_TYPES[u.replaces] : null;
    const tag = base ? `<span class="unit-tag" title="Nur für dieses Volk baubar">${peopleWith(u)} · ersetzt ${base.name}</span>` : '';
    const name = `<span class="unit-name">${img}<span>${u.name}${tag}</span></span>`;
    const stats = t.rows[i].slice(1);
    const baseStats = u.replaces !== undefined ? t.rows[u.replaces].slice(1) : null;
    // Abweichungen hervorheben – in mehrzeiligen Zellen (Besonderheit) nur die neuen Zeilen.
    const diff = (c: string, k: number): string => {
      if (!baseStats || baseStats[k] === c) return c;
      const was = baseStats[k].split('\n');
      const title = `${UNIT_TYPES[u.replaces!].name}: ${baseStats[k].replace(/\n/g, ', ')}`;
      return c.split('\n').map((line) => (was.includes(line) ? line : `<b class="unit-diff" title="${title}">${line}</b>`)).join('\n');
    };
    return [name, ...stats.map(diff)];
  });
  return table(t.head, rows, (k) => (UNIT_TYPES[order[k]].replaces !== undefined ? 'unique' : ''));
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
      // Wappen vor dem Volksnamen (in der Farbe des Volks)
      const t = catalog(tab);
      const rows = t.rows.map((r, i) => [
        `<span class="unit-name"><img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}"><span>${r[0]}</span></span>`, ...r.slice(1),
      ]);
      return table(t.head, rows);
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
let options: HandbookOptions = { unitStyle: 'badge', color: PLAYER_COLORS[0] };

function render(el: HTMLElement): void {
  el.innerHTML = `<div class="panel handbook-box" role="dialog" aria-label="Handbuch">
    <header><h2>Handbuch</h2><button type="button" class="x" data-close aria-label="Schließen">✕</button></header>
    <nav>${TABS.map(([k, n]) => `<button type="button" data-tab="${k}" class="${k === current ? 'active' : ''}">${n}</button>`).join('')}</nav>
    <div class="handbook-content">${content(current)}</div></div>`;
}

export function openHandbook(el: HTMLElement, opts: Partial<HandbookOptions> = {}): void {
  options = { ...options, ...opts };
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === el || t.closest('[data-close]')) {
        el.hidden = true;
        return;
      }
      const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined;
      if (tab) {
        current = tab;
        render(el);
      }
    });
  }
  render(el);
  el.hidden = false;
}
