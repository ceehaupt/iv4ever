import { t } from '../i18n';
import type { Msg } from '../i18n/types';
import { awardName, className, jobName, rankName, unitName } from '../i18n/rules';
import { say } from '../i18n/say';
import type { EconomyView, UnitView } from '../protocol';
import { type JobKind, JOB_ICONS } from '../sim/rules/improvements';
import { playerColor } from '../render/palette';
import { unitPortraitUrl } from '../render/unitPortrait';
import type { UnitStyle } from '../render/unitAppearance';
import type { FigureStyle } from '../render/unitFigureStyle';
import { Orders } from '../sim/game';
import type { SaveMeta } from '../sim/save';
import { saveButton } from './saveEntry';
import { MOVE_SCALE, UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { tipTerm } from './glossary';
import { closeTooltips } from './tooltip';
import { gameClose, gameIcon } from './gameChrome';


export type UnitAction =
  | 'fortify' | 'sentry' | 'skip' | 'wake' | 'explore' | 'automate' | 'disband' | 'found' | 'moveMode' | 'load' | 'route' | 'spread' | 'pillage' | 'upgrade' | `job:${JobKind}` | `award:${number}`;

/** Worker jobs the player knows in principle, with a reason if not possible here. */
export interface JobOption {
  job: JobKind;
  turns: number;
  blocker: Msg | null;
}

export interface GameUiHandlers {
  onEndTurn(): void;
  onAction(action: UnitAction, unitId: number): void;
  onSelectUnit(unitId: number): void;
  onSave(): void;
  onOpenLoad(): void;
  onLoad(slot: string): void;
  /** Delete a local save game (asks first); `label` for the question. */
  onDelete(slot: string, label: string): void;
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
    <span class="res" title="${escapeHtml(t('econ.goldTitle', { income: e.goldIncome, upkeep }))}">${gameIcon('gold')}<span class="res-value"><small>${escapeHtml(t('econ.gold'))}</small><span><b>${e.gold}</b>${net}</span></span></span>
    <span class="res" title="${escapeHtml(t('econ.researchTitle', { total: e.researchTotal }))}">${gameIcon('research')}<span class="res-value"><small>${escapeHtml(t('econ.research'))}</small><span><b>+${e.research}</b></span></span></span>
    <span class="res" title="${escapeHtml(t('econ.tradeTitle', { rate: e.rate }))}">${gameIcon('trade')}<span class="res-value"><small>${escapeHtml(t('econ.trade'))}</small><span><b>${e.trade}</b></span></span></span>
    ${upkeep ? `<span class="res muted" title="${escapeHtml(t('econ.upkeepTitle', { cities: e.cityUpkeep, units: e.unitUpkeep, free: e.freeUnits }))}">${gameIcon('city')}<span class="res-value"><small>${escapeHtml(t('econ.upkeep'))}</small><span><b>−${upkeep}</b></span></span></span>` : ''}`;
}

/** Unit panel, turn display, save games and messages (DOM). */
export class GameUi {
  unitStyle: UnitStyle = 'lowpoly';
  unitCultures: ReadonlyMap<number, FigureStyle> = new Map();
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
  private turnEventsVisible = false;
  private turnEvents: { tile: number; text: string }[] = [];
  /** No research goal chosen: the turn button shows "Choose research" (onEndTurn then opens the technology tree). */
  private researchMissing = false;
  private endTurnHtml(label = t('hud.endTurn')): string {
    return `<span>${escapeHtml(label)}</span><span class="turn-advance"><kbd>⏎</kbd>${gameIcon('arrow')}</span>`;
  }

  constructor(h: GameUiHandlers) {
    this.endTurn.innerHTML = this.endTurnHtml();
    this.endTurn.addEventListener('click', () => h.onEndTurn());
    this.researchEl.addEventListener('click', () => h.onOpenTech());
    this.diploEl.addEventListener('click', () => h.onOpenDiplomacy());
    this.idleCitiesEl.addEventListener('click', () => h.onIdleCity());
    this.rateEl.addEventListener('input', () => (this.rateVal.textContent = t('ui.percent', { n: Number(this.rateEl.value) })));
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
      const del = t.closest<HTMLElement>('[data-delete]');
      if (del) {
        h.onDelete(del.dataset.delete!, del.dataset.label ?? '');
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
    this.turnLabel.textContent = t('hud.turn', { turn });
    this.readyLabel.textContent = t('hud.unitsWaiting', { n: ready });
    this.endTurn.classList.toggle('pulse', ready === 0);
  }

  setEconomy(e: EconomyView): void {
    this.econEl.innerHTML = economyHtml(e);
    this.econEl.hidden = false;
    if (document.activeElement !== this.rateEl) {
      this.rateEl.value = String(e.rate);
      this.rateVal.textContent = t('ui.percent', { n: e.rate });
    }
  }

  setDiplomacy(pending: number): void {
    this.diploEl.innerHTML = `${gameIcon('diplomacy')}<span>${escapeHtml(pending ? t('hud.diplomacyOffers', { n: pending }) : t('ui.diplomacy'))}</span>`;
    this.diploEl.classList.toggle('pulse', pending > 0);
  }

  /** Button "Cities without orders" – only visible if there are any. */
  setIdleCities(count: number): void {
    this.idleCitiesEl.hidden = count === 0;
    this.idleCitiesEl.innerHTML = `${gameIcon('city')}<span>${escapeHtml(t('hud.idleCities', { n: count }))}</span>`;
  }

  setResearch(summary: string, missing: boolean): void {
    this.researchEl.innerHTML = `${gameIcon('research')}<span>${escapeHtml(summary)}</span>`;
    this.researchEl.classList.toggle('pulse', missing);
    if (missing !== this.researchMissing) {
      this.researchMissing = missing;
      this.endTurn.innerHTML = missing ? this.endTurnHtml(t('hud.chooseResearch')) : this.endTurnHtml();
      this.endTurn.title = missing ? t('hud.chooseResearchTitle') : '';
    }
  }

  hideEvents(): void {
    this.logEl.hidden = true;
  }

  setTurnEventsVisible(visible: boolean): void {
    if (this.turnEventsVisible === visible) return;
    this.turnEventsVisible = visible;
    this.showEvents(this.turnEvents);
  }

  /** Events of the turn, already in the reader's language (main.ts renders the messages). */
  showEvents(events: { tile: number; text: string }[]): void {
    this.turnEvents = events;
    if (!this.turnEventsVisible || !events.length) {
      this.logEl.hidden = true;
      return;
    }
    this.logEl.innerHTML =
      `<header><strong>${escapeHtml(t('hud.thisTurn'))}</strong>${gameClose(t('hud.closeEvents'))}</header>` +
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
      this.endTurn.textContent = t('hud.takeBack');
      this.endTurn.title = t('hud.takeBackTitle');
    } else {
      this.endTurn.innerHTML = this.researchMissing ? this.endTurnHtml(t('hud.chooseResearch')) : this.endTurnHtml();
      this.endTurn.title = this.researchMissing ? t('hud.chooseResearchTitle') : '';
    }
  }

  /**
   * Shows the selected unit and the rest of its stack; foundBlocker: null = founding a city possible (undefined = unknown);
   * pillageBlocker: null = pillaging possible, undefined = the unit cannot pillage (no button).
   */
  showUnits(
    stack: UnitView[], selected: UnitView | null, human: number, foundBlocker?: Msg | null, jobs: JobOption[] = [],
    pillageBlocker?: Msg | null,
  ): void {
    closeTooltips(); // content is redrawn
    if (!selected) {
      this.unitPanel.hidden = true;
      return;
    }
    const ut = UNIT_TYPES[selected.type];
    // Nested tooltips: unit, rank, awards (not focusable inside buttons, the button is).
    const award = (a: number, label: string, focusable = true) => tipTerm(`award:${AWARDS[a].key}`, label, focusable);
    const own = selected.owner === human;
    const cargo = stack.filter((x) => x.carriedBy === selected.id);
    const jobText = (job: NonNullable<UnitView['job']>) => t('unit.jobProgress', { job: jobName(job.kind), done: job.progress, total: job.turns });
    const activity = selected.orders === Orders.Work && selected.job
      ? jobText(selected.job)
      : selected.orders === Orders.Goto ? t('unit.onWayNext') : t('unit.lookingForWork');
    const status = selected.carriedBy
      ? t('unit.aboard')
      : selected.auto
        ? t('unit.automated', { activity })
      : selected.orders === Orders.Fortify
        ? ut.strength > 0 ? t('unit.fortified') : t('unit.sleeping')
      : selected.orders === Orders.Sentry
        ? t('unit.onSentry')
        : selected.orders === Orders.Goto
          ? t('unit.onTheWay')
          : selected.orders === Orders.Explore
            ? t('unit.exploring')
          : selected.orders === Orders.Work && selected.job
            ? t('unit.working', { activity: jobText(selected.job) })
          : selected.orders === Orders.Skip
            ? t('unit.waiting')
            : selected.moves > 0
              ? t('unit.ready')
              : t('unit.noMoves');
    const id = selected.id;
    const btn = (action: UnitAction, label: string, key: string, enabled = true, title = '') =>
      `<button type="button" data-action="${action}" data-unit-id="${id}" ${enabled ? '' : 'disabled'} title="${escapeHtml(title)}">${escapeHtml(label)} <kbd>${escapeHtml(key)}</kbd></button>`;
    const foundTitle = foundBlocker ? say(foundBlocker) : foundBlocker === undefined ? '' : selected.moves > 0 ? '' : t('unit.noMovesLeft');
    const actions = own
      ? [
          ut.air
            ? btn('moveMode', t('unit.mission'), 'M', selected.moves > 0, t('unit.missionTitle', { range: ut.range, rebase: ut.range * 2 }))
            : btn('moveMode', t('unit.move'), 'M', selected.moves > 0, t('unit.moveTitle')),
          !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? btn('fortify', ut.strength > 0 ? t('unit.fortify') : t('unit.sleep'), 'F')
            : btn('wake', t('unit.wake'), 'F'),
          ...(!ut.air && !selected.auto && (selected.orders === Orders.None || selected.orders === Orders.Skip)
            ? [btn('sentry', t('unit.sentry'), t('unit.keyShiftF'), true, t('unit.sentryTitle'))]
            : []),
          btn('skip', t('unit.skip'), t('unit.keySpace'), selected.moves > 0),
          ...(ut.canWork && !selected.auto ? [btn('automate', t('unit.automate'), t('unit.keyShiftA'), true, t('unit.automateTitle'))] : []),
          ...(ut.air || selected.orders === Orders.Explore ? [] : [btn('explore', t('unit.explore'), 'E', true, t('unit.exploreTitle'))]),
          ...(ut.missionary ? [btn('spread', t('unit.spread'), 'V', true, t('unit.spreadTitle'))] : []),
          ...(ut.trade ? [btn('route', t('unit.route'), 'R', true, t('unit.routeTitle'))] : []),
          ...(pillageBlocker !== undefined
            ? [btn('pillage', t('unit.pillage'), t('unit.keyShiftP'), pillageBlocker === null, pillageBlocker ? say(pillageBlocker) : t('unit.pillageTitle'))]
            : []),
          ...(selected.upgrade
            ? [btn('upgrade', t('unit.upgrade', { unit: unitName(selected.upgrade.to), gold: selected.upgrade.cost }), 'U',
              selected.upgrade.blocker === null, selected.upgrade.blocker ? say(selected.upgrade.blocker) : t('unit.upgradeTitle'))]
            : []),
          ...(ut.cargo ? [btn('load', t('unit.load', { n: cargo.length, cap: ut.cargo }), 'L',
            stack.some((x) => x.owner === human && !UNIT_TYPES[x.type].naval && !x.carriedBy) && cargo.length < ut.cargo,
            t('unit.loadTitle'))] : []),
          ...(ut.canFound ? [btn('found', t('unit.found'), 'B', foundBlocker === null && selected.moves > 0, foundTitle)] : []),
          btn('disband', t('unit.disband'), t('unit.keyDel')),
        ].join('')
      : '';
    const jobButtons =
      own && jobs.length
        ? jobs
            .map(
              (j) => `<button type="button" data-action="job:${j.job}" data-unit-id="${id}" ${j.blocker ? 'disabled' : ''}
                title="${escapeHtml(j.blocker ? say(j.blocker) : t('unit.turns', { n: j.turns }))}">${JOB_ICONS[j.job]} ${escapeHtml(jobName(j.job))}</button>`,
            )
            .join('')
        : '';
    const others = stack.filter((u) => u.id !== id);
    const chips = others
      .map((u) => {
        const ready = u.owner === human && u.moves > 0 && u.orders === Orders.None;
        // Same badge as on the map (player color, symbol light or dark by contrast)
        const badge = `<img class="chip-badge" alt="" src="${unitPortraitUrl(u.type, this.unitStyle, playerColor(u.owner), this.unitCultures.get(u.owner))}">`;
        return `<button type="button" class="chip${ready ? ' ready' : ''}" data-unit="${u.id}" aria-label="${escapeHtml(unitName(u.type))}">${tipTerm(`unit:${u.type}`, badge, false)}</button>`;
      })
      .join('');
    const badge = unitPortraitUrl(selected.type, 'badge', playerColor(selected.owner));
    const rank = escapeHtml(rankName(selected.rank));
    this.unitPanel.hidden = false;
    this.unitPanel.innerHTML = `
      <div class="unit-head">
        <span class="unit-portrait"><img alt="" src="${unitPortraitUrl(selected.type, this.unitStyle, playerColor(selected.owner), this.unitCultures.get(selected.owner))}" />${this.unitStyle !== 'badge' ? `<img class="unit-map-badge" alt="" src="${badge}" />` : ''}${ut.strength > 0 ? `<span class="unit-health" role="meter" aria-label="${escapeHtml(t('unit.hitPoints'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${selected.hp}"><i style="width:${selected.hp}%"></i></span>` : ''}</span>

        <div>
          <strong>${tipTerm(`unit:${selected.type}`, escapeHtml(unitName(selected.type)))}</strong> <small class="unit-status">${escapeHtml(own ? status : t('unit.foreign'))}</small>
          <div class="unit-stats">
            <span title="${escapeHtml(t('unit.movement'))}">👣 ${formatMoves(selected.moves)}/${formatMoves(selected.maxMoves)}</span>
            <span title="${escapeHtml(t('unit.strength'))}">⚔️ ${ut.strength}</span>
            ${ut.ranged ? `<span title="${escapeHtml(t('unit.rangedTitle', { range: ut.range }))}">🏹 ${ut.ranged}</span>` : ''}
            <span title="${escapeHtml(t('unit.sight'))}">👁️ ${ut.sight}</span>
            <span title="${escapeHtml(t('unit.class'))}">${escapeHtml(className(ut.cls))}</span>
          </div>
          ${ut.strength > 0 ? `<div class="unit-stats">
            <span title="${escapeHtml(t('unit.hitPoints'))}">❤️ ${selected.hp}/100</span>
            <span class="tag"${selected.rank ? '' : ` title="${escapeHtml(t('unit.rankNoBonus'))}"`}>${RANKS[selected.rank].icon} ${selected.rank ? tipTerm(`rank:${selected.rank}`, rank) : rank}</span>
            <span title="${escapeHtml(t('unit.xpTitle'))}">⭐ ${selected.xp}/${selected.xpNext}</span>
            ${selected.awards.map((a) => `<span class="tag">${AWARDS[a].icon} ${award(a, escapeHtml(awardName(a)))}</span>`).join('')}
          </div>` : ''}
          ${own && selected.progress.length ? `<div class="unit-stats award-progress">${selected.progress
            .map((p) => `<span>${award(p.award, AWARDS[p.award].icon)} ${p.have}/${p.need}</span>`)
            .join('')}</div>` : ''}
        </div>
      </div>
      ${own && selected.awardChoices.length ? `<div class="unit-actions award"><small>${escapeHtml(t('unit.chooseAward'))}</small>${selected.awardChoices
        .map((a) => `<button type="button" data-action="award:${a}" data-unit-id="${id}">${AWARDS[a].icon} ${award(a, escapeHtml(awardName(a)), false)}</button>`)
        .join('')}</div>` : ''}
      ${own && ut.strength > 0 && selected.picks > 0 && !selected.awardChoices.length ? `<p class="hint">${escapeHtml(t('unit.awardPending'))}</p>` : ''}
      ${actions ? `<div class="unit-actions">${actions}</div>` : ''}
      ${jobButtons ? `<div class="unit-actions jobs">${jobButtons}</div>` : ''}
      ${own && ut.canWork && !jobs.length ? `<p class="hint">${escapeHtml(t('unit.noJobs'))}</p>` : ''}
      ${chips ? `<div class="unit-stack"><small>${escapeHtml(t('unit.onTile'))}</small> ${chips}</div>` : ''}`;
  }

  showSaves(saves: SaveMeta[]): void {
    this.savesPanel.innerHTML = `<header class="saves-heading"><strong>${escapeHtml(t('saves.title'))}</strong>${gameClose(t('saves.close'))}</header>` + (saves.length
      ? saves.map(saveButton).join('')
      : `<p>${escapeHtml(t('saves.none'))}</p>`);
    this.savesPanel.insertAdjacentHTML('beforeend', `<div class="file-row">
      <button type="button" class="ui-button save-file-action" data-file="export">${gameIcon('save')}<span>${escapeHtml(t('saves.export'))}</span></button>
      <label class="ui-button save-file">${gameIcon('load')}<span>${escapeHtml(t('saves.loadFile'))}</span><input class="save-file-input" type="file" accept=".json,application/json" data-file="import" /></label></div>`);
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
