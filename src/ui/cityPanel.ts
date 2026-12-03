import { t } from '../i18n';
import { buildingName, buildItemName, unitName } from '../i18n/rules';
import { say } from '../i18n/say';
import type { CityView, UnitView } from '../protocol';
import { type BuildItem, buildCost as baseCost } from '../sim/city';
import { leaderOf, type People, PERSONAS, unitForPeople } from '../sim/rules/leaders';
import { NO_TRAITS, type TraitFx, traitFx } from '../sim/rules/traits';
import { BUILDINGS } from '../sim/rules/buildings';
import { PROCESSES } from '../sim/rules/processes';
import { UNIT_TYPES } from '../sim/rules/units';
import { tipTerm } from './glossary';
import { closeTooltips, installTooltips } from './tooltip';
import { escapeUi, gameClose, gameIcon, replaceWindowContents } from './gameChrome';

export interface CityPanelHandlers {
  onClose(): void;
  onBuild(item: BuildItem, append: boolean): void;
  onUnqueue(index: number): void;
  onBuy(): void;
  onSelectUnit(unitId: number): void;
}

/** Own civilization: show the unique unit instead of the standard unit, costs with the leader's traits. */
let people: People | undefined;
let fx: TraitFx = NO_TRAITS;
export function setCityPanelPeople(slot: number | undefined, ruler?: number): void {
  people = slot !== undefined ? PERSONAS[slot] : undefined;
  fx = traitFx(leaderOf({ slot, ruler })?.traits);
}

/** The unit actually built (the civilization's unique unit) or the building. */
const shown = (item: BuildItem): BuildItem => (item.kind === 'unit' ? { kind: 'unit', id: unitForPeople(people, item.id) } : item);
const buildCost = (item: BuildItem) => baseCost(item, fx);
const buildName = (item: BuildItem) => buildItemName(shown(item));

function itemIcon(item: BuildItem): string {
  return item.kind === 'unit' ? UNIT_TYPES[shown(item).id].icon : item.kind === 'process' ? PROCESSES[item.id].icon : BUILDINGS[item.id].icon;
}

/** Tooltip ID of a build order (unit: the one actually built, possibly the unique unit). */
function tipId(item: BuildItem): string {
  return item.kind === 'building' ? `building:${BUILDINGS[item.id].key}` : item.kind === 'process' ? `process:${item.id}` : `unit:${shown(item).id}`;
}

/** Name with a nested tooltip; not focusable inside buttons (the button is). */
const named = (item: BuildItem, focusable = false) => tipTerm(tipId(item), escapeUi(buildName(item)), focusable);

/** Symbol of what a conversion produces. */
const OUTPUT_ICON = { research: '🔬', gold: '💰', culture: '🎭' } as const;

function bar(value: number, max: number, cls: string): string {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return `<div class="bar ${cls}"><span style="width:${pct}%"></span></div>`;
}



/** City view as a side panel; the tiles are shown on the map at the same time. */
export class CityPanel {
  private readonly el = document.getElementById('citypanel')!;
  private cityId = -1;

  constructor(h: CityPanelHandlers) {
    this.el.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); h.onClose(); }
      else if (['Tab', 'Enter', ' '].includes(event.key)) event.stopPropagation();
    });
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-close],[data-build],[data-unqueue],[data-unit],[data-buy]');
      if (!t) return;
      if (t.dataset.close !== undefined) h.onClose();
      else if (t.dataset.buy !== undefined) h.onBuy();
      else if (t.dataset.build) {
        const [kind, id] = t.dataset.build.split(':');
        h.onBuild({ kind: kind as BuildItem['kind'], id: Number(id) }, e.shiftKey);
      } else if (t.dataset.unqueue) h.onUnqueue(Number(t.dataset.unqueue));
      else if (t.dataset.unit) h.onSelectUnit(Number(t.dataset.unit));
    });
  }

  get openCityId(): number {
    return this.cityId;
  }

  hide(): void {
    closeTooltips();
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    this.cityId = -1;
    this.el.hidden = true;
  }

  show(c: CityView, unitsHere: UnitView[]): void {
    const o = c.own;
    if (!o) return;
    installTooltips(); // units and buildings with nested tooltips (image, values, prerequisites)
    closeTooltips(); // content is redrawn
    const opening = this.cityId !== c.id;
    this.cityId = c.id;
    const r = o.report;
    const y = r.yields;
    const current = o.queue[0];
    const prod = y.prod;
    // "Replace" keeps the stored production – so it counts for every choice.
    // Conversion: this turn's production becomes the output ("+12 🔬 per turn").
    const converts = (item: BuildItem) => escapeUi(t('city.converts', { n: prod, icon: OUTPUT_ICON[PROCESSES[item.id].output] }));
    const turnsFor = (item: BuildItem) =>
      prod > 0 ? Math.max(1, Math.ceil((buildCost(item) - o.prodStored) / prod)) : null;

    const queue = o.queue
      .map(
        (q, k) => `<li>${itemIcon(q)} ${named(q, true)} <small>${q.kind === 'process' ? converts(q) : k === 0 ? `${o.prodStored}/${buildCost(q)}` : buildCost(q)}</small>
          <button type="button" class="ui-close" data-unqueue="${k}" title="${escapeUi(t('city.removeQueue'))}" aria-label="${escapeUi(t('city.removeQueueNamed', { item: buildName(q) }))}">${gameIcon('close')}</button></li>`,
      )
      .join('');
    const options = o.available
      .map((item) => {
        const turns = turnsFor(item);
        const info = item.kind === 'process' ? converts(item) : `${buildCost(item)} ⚒ · ${turns ? escapeUi(t('city.turns', { n: turns })) : '–'}`;
        return `<button type="button" class="build" data-build="${item.kind}:${item.id}">
          <span>${itemIcon(item)} ${named(item)}</span><small>${info}</small></button>`;
      })
      .join('') + o.lockedUnits
      .map((l) => {
        const item: BuildItem = { kind: 'unit', id: l.id };
        const reason = escapeUi(say(l.reason));
        return `<button type="button" class="build locked" disabled title="${reason}">
          <span>${itemIcon(item)} ${escapeUi(buildName(item))}</span><small class="lock-reason">${reason}</small></button>`;
      })
      .join('');
    const buildings = o.buildings.length
      ? o.buildings.map((b) => `<span class="tag">${BUILDINGS[b].icon} ${tipTerm(`building:${BUILDINGS[b].key}`, escapeUi(buildingName(b)))}</span>`).join('')
      : `<small>${escapeUi(t('city.noneYet'))}</small>`;
    const units = unitsHere
      .map((u) => `<button type="button" class="chip" data-unit="${u.id}" aria-label="${escapeUi(unitName(u.type))}">${UNIT_TYPES[u.type].icon} ${tipTerm(`unit:${u.type}`, escapeUi(unitName(u.type)), false)}</button>`)
      .join('');
    const e = escapeUi;
    const b = o.buy;
    const buyButton = b.bought
      ? `<small>💰 ${e(t('city.bought'))}</small>`
      : current && b.price !== null
        ? `<button type="button" class="ui-button buy" data-buy ${b.blocker ? `disabled title="${e(say(b.blocker))}"` : ''}>💰 ${e(t('city.buy', { gold: b.price }))}</button>${b.blocker ? ` <small>${e(say(b.blocker))}</small>` : ''}`
        : '';
    const warn = (text: string) => `<span class="warn">${e(text)}</span>`;

    const growth =
      r.surplus > 0
        ? e(t('city.growsIn', { n: o.turnsToGrow ?? 0 }))
        : r.surplus < 0
          ? warn(t('city.starving'))
          : e(t('city.stagnant'));
    const moodLine = r.unrest
      ? warn(t('city.unrest'))
      : r.unhappy > 0
        ? warn(t('city.unhappy', { n: r.unhappy, pct: Math.round((1 - r.efficiency) * 100) }))
        : e(t('city.content'));

    this.el.hidden = false;
    replaceWindowContents(this.el, `
      <header class="city-header">
        <div><h2>${escapeUi(c.name)}</h2><p>${e(t('city.subtitle', { capital: c.capital, size: c.size }))}</p></div>
        ${gameClose(t('city.close'))}
      </header><div class="city-content">
      <section>
        <div class="row"><span>🍞 ${e(t('city.food'))} ${y.food} − ${r.foodUpkeep} = <b>${r.surplus >= 0 ? '+' : ''}${r.surplus}</b></span><small>${growth}</small></div>
        ${bar(o.foodStored, r.foodToGrow, 'food')}
        <small>${e(t('city.stored', { have: o.foodStored, need: r.foodToGrow }))}</small>
      </section>
      <section>
        <div class="row"><span>⚒️ ${e(t('city.production'))} <b>${prod}</b></span>
          <small>${current?.kind === 'process' ? converts(current) : current ? e(o.turnsToBuild ? t('city.doneIn', { n: o.turnsToBuild }) : t('city.noProduction')) : warn(t('city.nothingToBuildGold', { n: prod }))}</small></div>
        ${current && current.kind !== 'process' ? bar(o.prodStored, buildCost(current), 'prod') : ''}
        ${queue ? `<ol class="queue">${queue}</ol>` : ''}
        ${buyButton}
      </section>
      <section>
        <h3>${e(t('city.build'))} <small>${e(t('city.buildHint'))}</small></h3>
        <div class="options">${options}</div>
      </section>
      <section class="grid2">
        <span>💰 ${e(t('city.trade'))}</span><b>${y.trade} <small>→ 🔬 ${r.research} · 💰 ${r.gold}</small></b>
        <span>🛤️ ${e(t('city.network'))}</span><span>${c.capital ? e(t('city.networkCapital')) : r.connected ? e(t('city.connected')) : `${warn(t('city.notConnected'))} ${e(t('city.notConnectedHint'))}`}</span>
        <span>👥 ${e(t('city.specialists'))}</span><b>${r.specialists} <small>(+${r.specialists * 2} 💰)</small></b>
        <span>🙂 ${e(t('city.mood'))}</span><span>${e(t('city.limit', { n: r.moodLimit }))} · ${moodLine}</span>
        <span>💧 ${e(t('city.supply'))}</span><span>${e(t('city.limit', { n: r.supplyLimit }))}${r.supplyDeficit ? ` · <span class="warn">−${r.supplyDeficit} 🍞</span>` : ` · ${e(t('city.sufficient'))}`}</span>
        ${o.pollution ? `<span>🏭 ${e(t('city.pollution'))}</span>${warn(t('city.pollutionText', { n: o.pollution, pct: Math.min(100, o.pollution * 4) }))}` : ''}
        <span>🕊️ ${e(t('city.religion'))}</span><span>${c.religion ? e(c.holy ? t('city.holy', { religion: c.religion }) : c.religion) : e(t('city.noReligion'))}</span>
        <span>🎭 ${e(t('city.culture'))}</span><span>${e(t('city.cultureText', { culture: o.culture, perTurn: r.culture, radius: r.radius }))}${o.cultureToNext !== null ? e(t('city.nextRing', { n: o.cultureToNext })) : ''}</span>
      </section>
      <section><h3>${e(t('city.buildings'))}</h3><div class="tags">${buildings}</div></section>
      ${o.routes.length ? `<section><h3>${e(t('city.routes'))}</h3><div class="tags">${o.routes.map((r) => `<span class="tag">${e(r)}</span>`).join('')}</div></section>` : ''}
      ${units ? `<section><h3>${e(t('city.units'))}</h3>${units}</section>` : ''}
      <p class="hint">${e(t('city.hint'))}${units ? e(t('city.hintUnits')) : ''}</p></div>`);
    if (opening) this.el.querySelector<HTMLElement>('.city-header .ui-close')?.focus();
  }
}
