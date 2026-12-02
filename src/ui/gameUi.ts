import type { EconomyView, UnitView } from '../protocol';
import type { TurnEvent } from '../sim/city';
import { type JobKind, JOB_ICONS, JOB_NAMES } from '../sim/rules/improvements';
import { toCss } from '../render/color';
import { playerColor } from '../render/palette';
import { Orders } from '../sim/game';
import type { SaveMeta } from '../sim/save';
import { saveButton } from './saveEntry';
import { CLASS_NAMES, MOVE_SCALE, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { tipTerm } from './glossary';
import { closeTooltips } from './tooltip';

export type UnitAction =
  | 'fortify' | 'sentry' | 'skip' | 'wake' | 'explore' | 'automate' | 'disband' | 'found' | 'moveMode' | 'load' | 'route' | 'spread' | `job:${JobKind}` | `award:${number}`;

/** Arbeiteraufträge, die der Spieler grundsätzlich kennt, mit Grund, falls hier nicht möglich. */
export interface JobOption {
  job: JobKind;
  turns: number;
  blocker: string | null;
}

export interface GameUiHandlers {
  onEndTurn(): void;
  onAction(action: UnitAction, unitId: number): void;
  onSelectUnit(unitId: number): void;
  onSave(): void;
  onOpenLoad(): void;
  onLoad(slot: string): void;
  /** Aktuelles Spiel als Datei herunterladen. */
  onExport(): void;
  /** Spielstand aus einer Datei laden (Text). */
  onImport(text: string): void;
  onRate(rate: number): void;
  onEventClick(tile: number): void;
  onOpenTech(): void;
  onOpenDiplomacy(): void;
  /** Zur nächsten eigenen Stadt ohne Bauauftrag springen. */
  onIdleCity(): void;
}

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} fehlt in index.html`);
  return el as T;
}

const FRACTIONS: Record<number, string> = { 3: '¼', 4: '⅓', 6: '½', 8: '⅔', 9: '¾' };

/** Bewegungspunkte lesbar (MOVE_SCALE = 1): 12 → "1", 6 → "½", 16 → "1⅓". */
export function formatMoves(scaled: number): string {
  const whole = Math.floor(scaled / MOVE_SCALE);
  const rest = scaled % MOVE_SCALE;
  if (!rest) return String(whole);
  const frac = FRACTIONS[rest] ?? `.${Math.round((rest / MOVE_SCALE) * 100)}`;
  return whole ? `${whole}${frac}` : frac;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Ressourcenleiste in der Kopfleiste: Gold (Bestand, Überschuss je Runde), Forschung je Runde, Unterhalt.
 * Erklärungen im Titel. Rein (HTML-Text), auch für Stories.
 */
export function economyHtml(e: EconomyView): string {
  const sign = (n: number) => (n >= 0 ? `+${n}` : String(n));
  const upkeep = e.cityUpkeep + e.unitUpkeep;
  const net = `<small class="${e.net > 0 ? 'up' : e.net < 0 ? 'down' : ''}">${sign(e.net)}</small>`;
  return `
    <span class="res" title="Gold: Bestand und Überschuss je Runde (Einnahmen ${e.goldIncome}, Unterhalt ${upkeep}). Fehlt Gold, wird es aus der Forschung gedeckt.">💰 <b>${e.gold}</b> ${net}</span>
    <span class="res" title="Forschung je Runde (für das aktuelle Ziel angesammelt: ${e.researchTotal}); Anteil am Handel per Regler im Rundenfeld">🔬 <b>+${e.research}</b></span>
    <span class="res" title="Handel je Runde, aufgeteilt in Forschung (${e.rate} %) und Gold">⚖️ <b>${e.trade}</b></span>
    ${upkeep ? `<span class="res muted" title="Unterhalt je Runde: Städte ${e.cityUpkeep}, Einheiten ${e.unitUpkeep} (frei: ${e.freeUnits})">🏛️ −${upkeep}</span>` : ''}`;
}

/** Einheitenpanel, Rundenanzeige, Speicherstände und Meldungen (DOM). */
export class GameUi {
  private readonly unitPanel = $('unitpanel');
  private readonly turnLabel = $('turn');
  private readonly readyLabel = $('ready');
  private readonly endTurn = $<HTMLButtonElement>('endturn');
  private readonly savesPanel = $('saves');
  private readonly toastEl = $('toast');
  private readonly econEl = $('economy');
  private readonly rateEl = $<HTMLInputElement>('rate');
  private readonly rateVal = $('rateval');
  private readonly logEl = $('log');
  private readonly researchEl = $<HTMLButtonElement>('research');
  private readonly diploEl = $<HTMLButtonElement>('diplobtn');
  private readonly idleCitiesEl = $<HTMLButtonElement>('idlecities');
  private toastTimer = 0;
  /** Kein Forschungsziel gewählt: Rundenknopf zeigt „Forschung wählen“ (onEndTurn öffnet dann den Technologiebaum). */
  private researchMissing = false;
  private readonly endTurnHtml = this.endTurn.innerHTML;

  constructor(h: GameUiHandlers) {
    this.endTurn.addEventListener('click', () => h.onEndTurn());
    this.researchEl.addEventListener('click', () => h.onOpenTech());
    this.diploEl.addEventListener('click', () => h.onOpenDiplomacy());
    this.idleCitiesEl.addEventListener('click', () => h.onIdleCity());
    this.rateEl.addEventListener('input', () => (this.rateVal.textContent = `${this.rateEl.value} %`));
    this.rateEl.addEventListener('change', () => h.onRate(Number(this.rateEl.value)));
    this.logEl.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tile]');
      if (el) h.onEventClick(Number(el.dataset.tile));
      else if ((e.target as HTMLElement).closest('[data-close]')) this.logEl.hidden = true;
    });
    $('save').addEventListener('click', () => h.onSave());
    $('load').addEventListener('click', () => {
      if (this.savesPanel.hidden) h.onOpenLoad();
      else this.savesPanel.hidden = true;
    });
    this.unitPanel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-unit]');
      if (!el) return;
      const unit = Number(el.dataset.unitId ?? el.dataset.unit);
      if (el.dataset.action) h.onAction(el.dataset.action as UnitAction, unit);
      else h.onSelectUnit(unit);
    });
    this.savesPanel.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-file="export"]')) {
        this.savesPanel.hidden = true;
        h.onExport();
        return;
      }
      const el = t.closest<HTMLElement>('[data-slot]');
      if (!el) return;
      this.savesPanel.hidden = true;
      h.onLoad(el.dataset.slot!);
    });
    this.savesPanel.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      this.savesPanel.hidden = true;
      h.onImport(await file.text());
      input.value = '';
    });
  }

  setTurn(turn: number, ready: number): void {
    this.turnLabel.textContent = `Runde ${turn}`;
    this.readyLabel.textContent =
      ready === 0 ? 'Alle Einheiten haben Befehle' : ready === 1 ? '1 Einheit wartet' : `${ready} Einheiten warten`;
    this.endTurn.classList.toggle('pulse', ready === 0);
  }

  setEconomy(e: EconomyView): void {
    this.econEl.innerHTML = economyHtml(e);
    this.econEl.hidden = false;
    if (document.activeElement !== this.rateEl) {
      this.rateEl.value = String(e.rate);
      this.rateVal.textContent = `${e.rate} %`;
    }
  }

  setDiplomacy(pending: number): void {
    this.diploEl.textContent = pending ? `🤝 Diplomatie (${pending} Angebot${pending > 1 ? 'e' : ''})` : '🤝 Diplomatie';
    this.diploEl.classList.toggle('pulse', pending > 0);
  }

  /** Knopf „Städte ohne Auftrag“ – nur sichtbar, wenn es welche gibt. */
  setIdleCities(count: number): void {
    this.idleCitiesEl.hidden = count === 0;
    this.idleCitiesEl.textContent = count === 1 ? '🏗️ 1 Stadt ohne Auftrag' : `🏗️ ${count} Städte ohne Auftrag`;
  }

  setResearch(summary: string, missing: boolean): void {
    this.researchEl.textContent = `🔬 ${summary}`;
    this.researchEl.classList.toggle('pulse', missing);
    if (missing !== this.researchMissing) {
      this.researchMissing = missing;
      this.endTurn.innerHTML = missing ? this.endTurnHtml.replace('Runde beenden', '🔬 Forschung wählen') : this.endTurnHtml;
      this.endTurn.title = missing ? 'Kein Forschungsziel gewählt – öffnet den Technologiebaum' : '';
    }
  }

  hideEvents(): void {
    this.logEl.hidden = true;
  }

  showEvents(events: TurnEvent[]): void {
    if (!events.length) {
      this.logEl.hidden = true;
      return;
    }
    this.logEl.innerHTML =
      `<header><strong>Diese Runde</strong><button type="button" class="x" data-close>✕</button></header>` +
      events
        // Ereignisse ohne Feld (Forschung) öffnen beim Klick den Technologiebaum (tile = -1).
        .map((e) => `<button type="button" class="event" data-tile="${e.tile}">${escapeHtml(e.text)}</button>`)
        .join('');
    this.logEl.hidden = false;
  }

  setBusy(busy: boolean): void {
    this.endTurn.disabled = busy;
  }

  /** Zeigt die ausgewählte Einheit und den Rest ihres Stapels; foundBlocker: null = Stadtgründung möglich. */
  showUnits(
    stack: UnitView[], selected: UnitView | null, human: number, foundBlocker: string | null = 'unbekannt', jobs: JobOption[] = [],
  ): void {
    closeTooltips(); // Inhalt wird neu gezeichnet
    if (!selected) {
      this.unitPanel.hidden = true;
      return;
    }
    const t = UNIT_TYPES[selected.type];
    // Verschachtelte Tooltips: Einheit, Rang, Auszeichnungen (in Knöpfen nicht fokussierbar, der Knopf ist es).
    const award = (a: number, label: string, focusable = true) => tipTerm(`award:${AWARDS[a].key}`, label, focusable);
    const own = selected.owner === human;
    const cargo = stack.filter((x) => x.carriedBy === selected.id);
    const activity = selected.orders === Orders.Work && selected.job
      ? `${JOB_NAMES[selected.job.kind]} (${selected.job.progress}/${selected.job.turns})`
      : selected.orders === Orders.Goto ? 'unterwegs zum nächsten Feld' : 'sucht Arbeit';
    const status = selected.carriedBy
      ? 'an Bord'
      : selected.auto
        ? `automatisch: ${activity}`
      : selected.orders === Orders.Fortify
        ? t.strength > 0 ? 'befestigt' : 'schläft'
      : selected.orders === Orders.Sentry
        ? 'hält Wache'
        : selected.orders === Orders.Goto
          ? 'unterwegs'
          : selected.orders === Orders.Explore
            ? 'erkundet'
          : selected.orders === Orders.Work && selected.job
            ? `arbeitet: ${JOB_NAMES[selected.job.kind]} (${selected.job.progress}/${selected.job.turns})`
          : selected.orders === Orders.Skip
            ? 'wartet diese Runde'
            : selected.moves > 0
              ? 'bereit'
              : 'keine Bewegung mehr';
    const id = selected.id;
    const btn = (action: UnitAction, label: string, key: string, enabled = true, title = '') =>
      `<button type="button" data-action="${action}" data-unit-id="${id}" ${enabled ? '' : 'disabled'} title="${escapeHtml(title)}">${label} <kbd>${key}</kbd></button>`;
    const actions = own
      ? [
          t.air
            ? btn('moveMode', 'Einsatz', 'M', selected.moves > 0, `Feindliches Ziel im Einsatzradius (${t.range} Felder) = Luftangriff; eigene Stadt oder Träger bis ${t.range * 2} Felder = verlegen`)
            : btn('moveMode', 'Bewegen', 'M', selected.moves > 0, 'Danach Zielfeld anklicken (oder Rechtsklick auf das Ziel)'),
          !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? btn('fortify', t.strength > 0 ? 'Befestigen' : 'Schlafen', 'F')
            : btn('wake', 'Aufwecken', 'F'),
          ...(!t.air && !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? [btn('sentry', 'Wache halten', 'Shift+F', true,
              'Wie Befestigen (Verteidigungsbonus, Heilung) – wacht aber auf, sobald ein Kriegsgegner oder Plünderer neu in Sicht kommt')]
            : []),
          btn('skip', 'Überspringen', 'Leer', selected.moves > 0),
          ...(t.canWork && !selected.auto ? [btn('automate', 'Automatisch arbeiten', 'Shift+A', true,
            'Wählt selbst Felder und Aufträge nach Bedarf der Städte (Nahrung, Produktion, Straßen, Roden); Aufwecken beendet den Modus')] : []),
          ...(t.air || selected.orders === Orders.Explore ? [] : [btn('explore', 'Erkunden', 'E', true,
            'Zieht jede Runde selbst ins Unbekannte; hält an, sobald eine fremde Einheit in Sicht kommt oder nichts mehr zu entdecken ist')]),
          ...(t.missionary ? [btn('spread', 'Religion verbreiten', 'V', true, 'In einer eigenen oder neben einer fremden Stadt: Stadt folgt eurer Staatsreligion')] : []),
          ...(t.trade ? [btn('route', 'Handelsroute', 'R', true, 'In oder neben einer mindestens 6 Felder entfernten Stadt: Route zur nächsten eigenen Stadt')] : []),
          ...(t.cargo ? [btn('load', `Einladen (${cargo.length}/${t.cargo})`, 'L',
            stack.some((x) => x.owner === human && !UNIT_TYPES[x.type].naval && !x.carriedBy) && cargo.length < t.cargo,
            'Landeinheiten auf diesem Feld an Bord nehmen')] : []),
          ...(t.canFound ? [btn('found', 'Stadt gründen', 'B', foundBlocker === null && selected.moves > 0, foundBlocker ?? (selected.moves > 0 ? '' : 'Keine Bewegung mehr übrig'))] : []),
          btn('disband', 'Auflösen', 'Entf'),
        ].join('')
      : '';
    const jobButtons =
      own && jobs.length
        ? jobs
            .map(
              (j) => `<button type="button" data-action="job:${j.job}" data-unit-id="${id}" ${j.blocker ? 'disabled' : ''}
                title="${escapeHtml(j.blocker ?? `${j.turns} Runden`)}">${JOB_ICONS[j.job]} ${JOB_NAMES[j.job]}</button>`,
            )
            .join('')
        : '';
    const others = stack.filter((u) => u.id !== id);
    const chips = others
      .map((u) => {
        const ut = UNIT_TYPES[u.type];
        const ready = u.owner === human && u.moves > 0 && u.orders === Orders.None;
        return `<button type="button" class="chip${ready ? ' ready' : ''}" data-unit="${u.id}" aria-label="${ut.name}">${tipTerm(`unit:${u.type}`, ut.icon, false)}</button>`;
      })
      .join('');
    const color = toCss(playerColor(selected.owner));
    this.unitPanel.hidden = false;
    this.unitPanel.innerHTML = `
      <div class="unit-head">
        <span class="unit-icon" style="background:${color}">${t.icon}</span>
        <div>
          <strong>${tipTerm(`unit:${selected.type}`, t.name)}</strong> <small>${own ? status : 'fremd'}</small>
          <div class="unit-stats">
            <span title="Bewegung">👣 ${formatMoves(selected.moves)}/${formatMoves(selected.maxMoves)}</span>
            <span title="Stärke">⚔️ ${t.strength}</span>
            ${t.ranged ? `<span title="Fernkampf (Reichweite ${t.range})">🏹 ${t.ranged}</span>` : ''}
            <span title="Sichtweite">👁️ ${t.sight}</span>
            <span title="Klasse">${CLASS_NAMES[t.cls]}</span>
          </div>
          ${t.strength > 0 ? `<div class="unit-stats">
            <span title="Lebenspunkte">❤️ ${selected.hp}/100</span>
            <span class="tag"${selected.rank ? '' : ' title="Rang: noch ohne Bonus"'}>${RANKS[selected.rank].icon} ${selected.rank ? tipTerm(`rank:${selected.rank}`, RANKS[selected.rank].name) : RANKS[selected.rank].name}</span>
            <span title="Erfahrung bis zur nächsten Stufe">⭐ ${selected.xp}/${selected.xpNext}</span>
            ${selected.awards.map((a) => `<span class="tag">${AWARDS[a].icon} ${award(a, AWARDS[a].name)}</span>`).join('')}
          </div>` : ''}
          ${own && selected.progress.length ? `<div class="unit-stats award-progress">${selected.progress
            .map((p) => `<span>${award(p.award, AWARDS[p.award].icon)} ${p.have}/${p.need}</span>`)
            .join('')}</div>` : ''}
        </div>
      </div>
      ${own && selected.awardChoices.length ? `<div class="unit-actions award"><small>Auszeichnung wählen:</small>${selected.awardChoices
        .map((a) => `<button type="button" data-action="award:${a}" data-unit-id="${id}">${AWARDS[a].icon} ${award(a, AWARDS[a].name, false)}</button>`)
        .join('')}</div>` : ''}
      ${own && t.strength > 0 && selected.picks > 0 && !selected.awardChoices.length ? '<p class="hint">Eine Auszeichnung ist frei – sie wird angeboten, sobald die Einheit sie sich im Kampf oder auf dem Marsch verdient hat.</p>' : ''}
      ${actions ? `<div class="unit-actions">${actions}</div>` : ''}
      ${jobButtons ? `<div class="unit-actions jobs">${jobButtons}</div>` : ''}
      ${own && t.canWork && !jobs.length ? '<p class="hint">Noch keine Aufträge – erforsche z. B. Ackerbau, Bergbau oder Rad (T).</p>' : ''}
      ${chips ? `<div class="unit-stack"><small>Auf diesem Feld:</small> ${chips}</div>` : ''}`;
  }

  showSaves(saves: SaveMeta[]): void {
    this.savesPanel.innerHTML = saves.length
      ? saves.map(saveButton).join('')
      : '<p>Keine Speicherstände vorhanden.</p>';
    this.savesPanel.insertAdjacentHTML('beforeend', `<div class="file-row">
      <button type="button" data-file="export">💾 Aktuelles Spiel als Datei sichern</button>
      <label class="filebtn">📂 Spielstand oder Szenario aus Datei laden <input type="file" accept=".json,application/json" data-file="import" /></label></div>`);
    this.savesPanel.hidden = false;
  }

  toast(text: string, level: 'info' | 'error' = 'info'): void {
    this.toastEl.textContent = text;
    this.toastEl.className = `panel ${level}`;
    this.toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), level === 'error' ? 4000 : 2500);
  }
}
