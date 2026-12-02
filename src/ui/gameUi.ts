import type { EconomyView, UnitView } from '../protocol';
import type { TurnEvent } from '../sim/city';
import { type JobKind, JOB_ICONS, JOB_NAMES } from '../sim/rules/improvements';
import { playerColor } from '../render/palette';
import { unitPortraitUrl } from '../render/unitPortrait';
import { Orders } from '../sim/game';
import type { SaveMeta } from '../sim/save';
import { saveButton } from './saveEntry';
import { CLASS_NAMES, MOVE_SCALE, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { tipTerm } from './glossary';
import { closeTooltips } from './tooltip';
import { gameClose, gameIcon } from './gameChrome';


export type UnitAction =
  | 'fortify' | 'sentry' | 'skip' | 'wake' | 'explore' | 'automate' | 'disband' | 'found' | 'moveMode' | 'load' | 'route' | 'spread' | `job:${JobKind}` | `award:${number}`;

/** Worker jobs the player knows in principle, with a reason if not possible here. */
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
  /** Download the current game as a file. */
  onExport(): void;
  /** Load a save game from a file (text). */
  onImport(text: string): void;
  onRate(rate: number): void;
  onEventClick(tile: number): void;
  onOpenTech(): void;
  onOpenDiplomacy(): void;
  /** Jump to the next own city without a build order. */
  onIdleCity(): void;
}

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing in index.html`);
  return el as T;
}

const FRACTIONS: Record<number, string> = { 3: '¼', 4: '⅓', 6: '½', 8: '⅔', 9: '¾' };

/** Movement points readable (MOVE_SCALE = 1): 12 → "1", 6 → "½", 16 → "1⅓". */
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
 * Resource bar in the top bar: gold (stock, surplus per turn), research per turn, upkeep.
 * Explanations in the title. Pure (HTML text), also for stories.
 */
export function economyHtml(e: EconomyView): string {
  const sign = (n: number) => (n >= 0 ? `+${n}` : String(n));
  const upkeep = e.cityUpkeep + e.unitUpkeep;
  const net = `<small class="${e.net > 0 ? 'up' : e.net < 0 ? 'down' : ''}">${sign(e.net)}</small>`;
  return `
    <span class="res" title="Gold: stock and surplus per turn (income ${e.goldIncome}, upkeep ${upkeep}). If gold runs short, it is covered from research.">${gameIcon('gold')}<span class="res-value"><small>Gold</small><span><b>${e.gold}</b>${net}</span></span></span>
    <span class="res" title="Research per turn (accumulated for the current goal: ${e.researchTotal}); share of trade via the slider in the turn panel">${gameIcon('research')}<span class="res-value"><small>Research</small><span><b>+${e.research}</b></span></span></span>
    <span class="res" title="Trade per turn, split into research (${e.rate}%) and gold">${gameIcon('trade')}<span class="res-value"><small>Trade</small><span><b>${e.trade}</b></span></span></span>
    ${upkeep ? `<span class="res muted" title="Upkeep per turn: cities ${e.cityUpkeep}, units ${e.unitUpkeep} (free: ${e.freeUnits})">${gameIcon('city')}<span class="res-value"><small>Upkeep</small><span><b>−${upkeep}</b></span></span></span>` : ''}`;
}

/** Unit panel, turn display, save games and messages (DOM). */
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
  /** No research goal chosen: the turn button shows "Choose research" (onEndTurn then opens the technology tree). */
  private researchMissing = false;
  private readonly endTurnHtml = `<span>End turn</span><span class="turn-advance"><kbd>⏎</kbd>${gameIcon('arrow')}</span>`;

  constructor(h: GameUiHandlers) {
    this.endTurn.innerHTML = this.endTurnHtml;
    this.endTurn.addEventListener('click', () => h.onEndTurn());
    this.researchEl.addEventListener('click', () => h.onOpenTech());
    this.diploEl.addEventListener('click', () => h.onOpenDiplomacy());
    this.idleCitiesEl.addEventListener('click', () => h.onIdleCity());
    this.rateEl.addEventListener('input', () => (this.rateVal.textContent = `${this.rateEl.value}%`));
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
      if (t.closest('[data-close]')) { this.savesPanel.hidden = true; return; }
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
    this.turnLabel.textContent = `Turn ${turn}`;
    this.readyLabel.textContent =
      ready === 0 ? 'All units have orders' : ready === 1 ? '1 unit waiting' : `${ready} units waiting`;
    this.endTurn.classList.toggle('pulse', ready === 0);
  }

  setEconomy(e: EconomyView): void {
    this.econEl.innerHTML = economyHtml(e);
    this.econEl.hidden = false;
    if (document.activeElement !== this.rateEl) {
      this.rateEl.value = String(e.rate);
      this.rateVal.textContent = `${e.rate}%`;
    }
  }

  setDiplomacy(pending: number): void {
    this.diploEl.innerHTML = `${gameIcon('diplomacy')}<span>Diplomacy${pending ? ` (${pending} offer${pending > 1 ? 's' : ''})` : ''}</span>`;
    this.diploEl.classList.toggle('pulse', pending > 0);
  }

  /** Button "Cities without orders" – only visible if there are any. */
  setIdleCities(count: number): void {
    this.idleCitiesEl.hidden = count === 0;
    this.idleCitiesEl.innerHTML = `${gameIcon('city')}<span>${count === 1 ? '1 city without orders' : `${count} cities without orders`}</span>`;
  }

  setResearch(summary: string, missing: boolean): void {
    this.researchEl.innerHTML = `${gameIcon('research')}<span>${escapeHtml(summary)}</span>`;
    this.researchEl.classList.toggle('pulse', missing);
    if (missing !== this.researchMissing) {
      this.researchMissing = missing;
      this.endTurn.innerHTML = missing ? this.endTurnHtml.replace('End turn', 'Choose research') : this.endTurnHtml;
      this.endTurn.title = missing ? 'No research goal chosen – opens the technology tree' : '';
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
      `<header><strong>This turn</strong>${gameClose('Close turn events')}</header>` +
      events
        // Events without a tile (research) open the technology tree on click (tile = -1).
        .map((e) => `<button type="button" class="event" data-tile="${e.tile}">${escapeHtml(e.text)}</button>`)
        .join('');
    this.logEl.hidden = false;
  }

  setBusy(busy: boolean): void {
    this.endTurn.disabled = busy;
  }

  /** Online: turn ended, others are still moving – the turn button takes back the end of turn. */
  setWaiting(on: boolean): void {
    if (on) {
      this.endTurn.disabled = false;
      this.endTurn.innerHTML = '↩ Take back turn';
      this.endTurn.title = 'The others are still moving – resume the turn';
    } else {
      this.endTurn.innerHTML = this.researchMissing ? this.endTurnHtml.replace('End turn', 'Choose research') : this.endTurnHtml;
      this.endTurn.title = this.researchMissing ? 'No research goal chosen – opens the tech tree' : '';
    }
  }

  /** Shows the selected unit and the rest of its stack; foundBlocker: null = founding a city possible. */
  showUnits(
    stack: UnitView[], selected: UnitView | null, human: number, foundBlocker: string | null = 'unknown', jobs: JobOption[] = [],
  ): void {
    closeTooltips(); // content is redrawn
    if (!selected) {
      this.unitPanel.hidden = true;
      return;
    }
    const t = UNIT_TYPES[selected.type];
    // Nested tooltips: unit, rank, awards (not focusable inside buttons, the button is).
    const award = (a: number, label: string, focusable = true) => tipTerm(`award:${AWARDS[a].key}`, label, focusable);
    const own = selected.owner === human;
    const cargo = stack.filter((x) => x.carriedBy === selected.id);
    const activity = selected.orders === Orders.Work && selected.job
      ? `${JOB_NAMES[selected.job.kind]} (${selected.job.progress}/${selected.job.turns})`
      : selected.orders === Orders.Goto ? 'on the way to the next tile' : 'looking for work';
    const status = selected.carriedBy
      ? 'aboard'
      : selected.auto
        ? `automated: ${activity}`
      : selected.orders === Orders.Fortify
        ? t.strength > 0 ? 'fortified' : 'sleeping'
      : selected.orders === Orders.Sentry
        ? 'on sentry'
        : selected.orders === Orders.Goto
          ? 'on the way'
          : selected.orders === Orders.Explore
            ? 'exploring'
          : selected.orders === Orders.Work && selected.job
            ? `working: ${JOB_NAMES[selected.job.kind]} (${selected.job.progress}/${selected.job.turns})`
          : selected.orders === Orders.Skip
            ? 'waiting this turn'
            : selected.moves > 0
              ? 'ready'
              : 'no movement left';
    const id = selected.id;
    const btn = (action: UnitAction, label: string, key: string, enabled = true, title = '') =>
      `<button type="button" data-action="${action}" data-unit-id="${id}" ${enabled ? '' : 'disabled'} title="${escapeHtml(title)}">${label} <kbd>${key}</kbd></button>`;
    const actions = own
      ? [
          t.air
            ? btn('moveMode', 'Mission', 'M', selected.moves > 0, `Enemy target within the operational radius (${t.range} tiles) = air strike; own city or carrier up to ${t.range * 2} tiles = rebase`)
            : btn('moveMode', 'Move', 'M', selected.moves > 0, 'Then click the target tile (or right-click the target)'),
          !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? btn('fortify', t.strength > 0 ? 'Fortify' : 'Sleep', 'F')
            : btn('wake', 'Wake up', 'F'),
          ...(!t.air && !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? [btn('sentry', 'Sentry', 'Shift+F', true,
              'Like fortify (defense bonus, healing) – but wakes up as soon as a war enemy or raiders newly come into sight')]
            : []),
          btn('skip', 'Skip', 'Space', selected.moves > 0),
          ...(t.canWork && !selected.auto ? [btn('automate', 'Automate', 'Shift+A', true,
            'Chooses tiles and jobs itself according to the cities\' needs (food, production, roads, clearing); waking up ends the mode')] : []),
          ...(t.air || selected.orders === Orders.Explore ? [] : [btn('explore', 'Explore', 'E', true,
            'Moves into the unknown on its own every turn; stops as soon as a foreign unit comes into sight or there is nothing left to discover')]),
          ...(t.missionary ? [btn('spread', 'Spread religion', 'V', true, 'In an own city or next to a foreign one: the city follows your state religion')] : []),
          ...(t.trade ? [btn('route', 'Trade route', 'R', true, 'In or next to a city at least 6 tiles away: route to the nearest own city')] : []),
          ...(t.cargo ? [btn('load', `Load (${cargo.length}/${t.cargo})`, 'L',
            stack.some((x) => x.owner === human && !UNIT_TYPES[x.type].naval && !x.carriedBy) && cargo.length < t.cargo,
            'Take land units on this tile aboard')] : []),
          ...(t.canFound ? [btn('found', 'Found city', 'B', foundBlocker === null && selected.moves > 0, foundBlocker ?? (selected.moves > 0 ? '' : 'No movement left'))] : []),
          btn('disband', 'Disband', 'Del'),
        ].join('')
      : '';
    const jobButtons =
      own && jobs.length
        ? jobs
            .map(
              (j) => `<button type="button" data-action="job:${j.job}" data-unit-id="${id}" ${j.blocker ? 'disabled' : ''}
                title="${escapeHtml(j.blocker ?? `${j.turns} turns`)}">${JOB_ICONS[j.job]} ${JOB_NAMES[j.job]}</button>`,
            )
            .join('')
        : '';
    const others = stack.filter((u) => u.id !== id);
    const chips = others
      .map((u) => {
        const ut = UNIT_TYPES[u.type];
        const ready = u.owner === human && u.moves > 0 && u.orders === Orders.None;
        // Same badge as on the map (player color, symbol light or dark by contrast)
        const badge = `<img class="chip-badge" alt="" src="${unitPortraitUrl(u.type, 'badge', playerColor(u.owner))}">`;
        return `<button type="button" class="chip${ready ? ' ready' : ''}" data-unit="${u.id}" aria-label="${ut.name}">${tipTerm(`unit:${u.type}`, badge, false)}</button>`;
      })
      .join('');
    const badge = unitPortraitUrl(selected.type, 'badge', playerColor(selected.owner));
    this.unitPanel.hidden = false;
    this.unitPanel.innerHTML = `
      <div class="unit-head">
        <span class="unit-portrait"><img alt="" src="${unitPortraitUrl(selected.type, 'lowpoly', playerColor(selected.owner))}" /><img class="unit-map-badge" alt="" src="${badge}" />${t.strength > 0 ? `<span class="unit-health" role="meter" aria-label="Hit points" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${selected.hp}"><i style="width:${selected.hp}%"></i></span>` : ''}</span>

        <div>
          <strong>${tipTerm(`unit:${selected.type}`, t.name)}</strong> <small class="unit-status">${own ? status : 'foreign'}</small>
          <div class="unit-stats">
            <span title="Movement">👣 ${formatMoves(selected.moves)}/${formatMoves(selected.maxMoves)}</span>
            <span title="Strength">⚔️ ${t.strength}</span>
            ${t.ranged ? `<span title="Ranged (range ${t.range})">🏹 ${t.ranged}</span>` : ''}
            <span title="Sight">👁️ ${t.sight}</span>
            <span title="Class">${CLASS_NAMES[t.cls]}</span>
          </div>
          ${t.strength > 0 ? `<div class="unit-stats">
            <span title="Hit points">❤️ ${selected.hp}/100</span>
            <span class="tag"${selected.rank ? '' : ' title="Rank: no bonus yet"'}>${RANKS[selected.rank].icon} ${selected.rank ? tipTerm(`rank:${selected.rank}`, RANKS[selected.rank].name) : RANKS[selected.rank].name}</span>
            <span title="Experience until the next level">⭐ ${selected.xp}/${selected.xpNext}</span>
            ${selected.awards.map((a) => `<span class="tag">${AWARDS[a].icon} ${award(a, AWARDS[a].name)}</span>`).join('')}
          </div>` : ''}
          ${own && selected.progress.length ? `<div class="unit-stats award-progress">${selected.progress
            .map((p) => `<span>${award(p.award, AWARDS[p.award].icon)} ${p.have}/${p.need}</span>`)
            .join('')}</div>` : ''}
        </div>
      </div>
      ${own && selected.awardChoices.length ? `<div class="unit-actions award"><small>Choose an award:</small>${selected.awardChoices
        .map((a) => `<button type="button" data-action="award:${a}" data-unit-id="${id}">${AWARDS[a].icon} ${award(a, AWARDS[a].name, false)}</button>`)
        .join('')}</div>` : ''}
      ${own && t.strength > 0 && selected.picks > 0 && !selected.awardChoices.length ? '<p class="hint">An award is available – it will be offered as soon as the unit has earned it in combat or on the march.</p>' : ''}
      ${actions ? `<div class="unit-actions">${actions}</div>` : ''}
      ${jobButtons ? `<div class="unit-actions jobs">${jobButtons}</div>` : ''}
      ${own && t.canWork && !jobs.length ? '<p class="hint">No jobs yet – research e.g. Agriculture, Mining or The Wheel (T).</p>' : ''}
      ${chips ? `<div class="unit-stack"><small>On this tile:</small> ${chips}</div>` : ''}`;
  }

  showSaves(saves: SaveMeta[]): void {
    this.savesPanel.innerHTML = '<header class="saves-heading"><strong>Saved games</strong>' + gameClose('Close saved games') + '</header>' + (saves.length
      ? saves.map(saveButton).join('')
      : '<p>No save games yet.</p>');
    this.savesPanel.insertAdjacentHTML('beforeend', `<div class="file-row">
      <button type="button" data-file="export">💾 Save current game to a file</button>
      <label class="filebtn">📂 Load save game or scenario from file <input type="file" accept=".json,application/json" data-file="import" /></label></div>`);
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
