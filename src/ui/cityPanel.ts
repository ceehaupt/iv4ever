import type { CityView, UnitView } from '../protocol';
import { type BuildItem, buildCost as baseCost, buildName as baseName } from '../sim/city';
import { type People, PERSONAS, unitForPeople } from '../sim/rules/leaders';
import { NO_TRAITS, type TraitFx, traitFx } from '../sim/rules/traits';
import { BUILDINGS } from '../sim/rules/buildings';
import { UNIT_TYPES } from '../sim/rules/units';

export interface CityPanelHandlers {
  onClose(): void;
  onBuild(item: BuildItem, append: boolean): void;
  onUnqueue(index: number): void;
  onSelectUnit(unitId: number): void;
}

/** Own civilization: show the unique unit instead of the standard unit, cost with its traits. */
let people: People | undefined;
let fx: TraitFx = NO_TRAITS;
export function setCityPanelPeople(slot: number | undefined): void {
  people = slot !== undefined ? PERSONAS[slot] : undefined;
  fx = traitFx(people?.traits);
}

/** The unit actually built (the civilization's unique unit) or the building. */
const shown = (item: BuildItem): BuildItem => (item.kind === 'unit' ? { kind: 'unit', id: unitForPeople(people, item.id) } : item);
const buildCost = (item: BuildItem) => baseCost(item, fx);
const buildName = (item: BuildItem) => baseName(shown(item));

function itemIcon(item: BuildItem): string {
  return item.kind === 'unit' ? UNIT_TYPES[shown(item).id].icon : BUILDINGS[item.id].icon;
}

function itemInfo(item: BuildItem): string {
  if (item.kind === 'building') return BUILDINGS[item.id].description;
  const u = UNIT_TYPES[shown(item).id];
  const extra = u.popCost ? ` Costs ${u.popCost} citizen (city needs size ${u.popCost + 1}).` : '';
  const special = u.replaces !== undefined ? ` Unique unit, replaces ${UNIT_TYPES[u.replaces].name}.` : '';
  const ranged = u.ranged ? `, ranged ${u.ranged}` : '';
  return `Strength ${u.strength}${ranged}, movement ${u.moves}, sight ${u.sight}.${extra}${special}`;
}

function bar(value: number, max: number, cls: string): string {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return `<div class="bar ${cls}"><span style="width:${pct}%"></span></div>`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** City view as a side panel; the tiles are shown on the map at the same time. */
export class CityPanel {
  private readonly el = document.getElementById('citypanel')!;
  private cityId = -1;

  constructor(h: CityPanelHandlers) {
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-close],[data-build],[data-unqueue],[data-unit]');
      if (!t) return;
      if (t.dataset.close !== undefined) h.onClose();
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
    this.cityId = -1;
    this.el.hidden = true;
  }

  show(c: CityView, unitsHere: UnitView[]): void {
    const o = c.own;
    if (!o) return;
    this.cityId = c.id;
    const r = o.report;
    const y = r.yields;
    const current = o.queue[0];
    const prod = y.prod;
    // "Replace" keeps the stored production – so it counts for every choice.
    const turnsFor = (item: BuildItem) =>
      prod > 0 ? Math.max(1, Math.ceil((buildCost(item) - o.prodStored) / prod)) : null;

    const queue = o.queue
      .map(
        (q, k) => `<li>${itemIcon(q)} ${buildName(q)} <small>${k === 0 ? `${o.prodStored}/${buildCost(q)}` : buildCost(q)}</small>
          <button type="button" class="x" data-unqueue="${k}" title="Remove">✕</button></li>`,
      )
      .join('');
    const options = o.available
      .map((item) => {
        const t = turnsFor(item);
        return `<button type="button" class="build" data-build="${item.kind}:${item.id}" title="${itemInfo(item)}">
          <span>${itemIcon(item)} ${buildName(item)}</span><small>${buildCost(item)} ⚒ · ${t ? plural(t, 'turn', 'turns') : '–'}</small></button>`;
      })
      .join('') + o.lockedUnits
      .map((l) => {
        const item: BuildItem = { kind: 'unit', id: l.id };
        return `<button type="button" class="build locked" disabled title="${l.reason}">
          <span>${itemIcon(item)} ${buildName(item)}</span><small class="lock-reason">${l.reason}</small></button>`;
      })
      .join('');
    const buildings = o.buildings.length
      ? o.buildings.map((b) => `<span class="tag" title="${BUILDINGS[b].description}">${BUILDINGS[b].icon} ${BUILDINGS[b].name}</span>`).join('')
      : '<small>none yet</small>';
    const units = unitsHere
      .map((u) => `<button type="button" class="chip" data-unit="${u.id}" title="Select unit">${UNIT_TYPES[u.type].icon} ${UNIT_TYPES[u.type].name}</button>`)
      .join('');

    const growth =
      r.surplus > 0
        ? `grows in ${plural(o.turnsToGrow ?? 0, 'turn', 'turns')}`
        : r.surplus < 0
          ? '<span class="warn">Starving!</span>'
          : 'stagnant';
    const moodLine = r.unrest
      ? `<span class="warn">Unrest – no production and no trade</span>`
      : r.unhappy > 0
        ? `<span class="warn">${plural(r.unhappy, 'citizen unhappy', 'citizens unhappy')} (−${Math.round((1 - r.efficiency) * 100)}% ⚒/💰)</span>`
        : 'all content';

    this.el.hidden = false;
    this.el.innerHTML = `
      <header>
        <h2>${c.capital ? '★ ' : ''}${c.name} <small>size ${c.size}</small></h2>
        <button type="button" class="x" data-close title="Close (Esc)">✕</button>
      </header>
      <section>
        <div class="row"><span>🌾 Food ${y.food} − ${r.foodUpkeep} = <b>${r.surplus >= 0 ? '+' : ''}${r.surplus}</b></span><small>${growth}</small></div>
        ${bar(o.foodStored, r.foodToGrow, 'food')}
        <small>${o.foodStored}/${r.foodToGrow} stored</small>
      </section>
      <section>
        <div class="row"><span>⚒️ Production <b>${prod}</b></span>
          <small>${current ? (o.turnsToBuild ? `done in ${plural(o.turnsToBuild, 'turn', 'turns')}` : 'no production') : '<span class="warn">nothing to build</span>'}</small></div>
        ${current ? bar(o.prodStored, buildCost(current), 'prod') : ''}
        ${queue ? `<ol class="queue">${queue}</ol>` : ''}
      </section>
      <section>
        <h3>Build <small>click = replace · Shift+click = append</small></h3>
        <div class="options">${options}</div>
      </section>
      <section class="grid2">
        <span>💰 Trade</span><b>${y.trade} <small>→ 🔬 ${r.research} · 💰 ${r.gold}</small></b>
        <span>🛤️ Trade network</span><span>${c.capital ? 'capital' : r.connected ? 'connected (+2 💰)' : '<span class="warn">not connected</span> – road or river to the capital'}</span>
        <span>👥 Specialists</span><b>${r.specialists} <small>(+${r.specialists * 2} 💰)</small></b>
        <span>🙂 Mood</span><span>limit ${r.moodLimit} · ${moodLine}</span>
        <span>💧 Supply</span><span>limit ${r.supplyLimit}${r.supplyDeficit ? ` · <span class="warn">−${r.supplyDeficit} 🌾</span>` : ' · sufficient'}</span>
        ${o.pollution ? `<span>🏭 Pollution</span><span class="warn">${o.pollution}/turn · ${Math.min(100, o.pollution * 4)}% chance per turn that a tile becomes polluted</span>` : ''}
        <span>🕊️ Religion</span><span>${c.religion ? `${c.religion}${c.holy ? ' (holy city)' : ''}` : 'none'}</span>
        <span>🎭 Culture</span><span>${o.culture} (+${r.culture}/turn) · radius ${r.radius}${o.cultureToNext !== null ? ` · next ring in ${o.cultureToNext}` : ''}</span>
      </section>
      <section><h3>Buildings</h3><div class="tags">${buildings}</div></section>
      ${o.routes.length ? `<section><h3>Trade routes</h3><div class="tags">${o.routes.map((r) => `<span class="tag">${r}</span>`).join('')}</div></section>` : ''}
      ${units ? `<section><h3>Units in the city</h3>${units}</section>` : ''}
      <p class="hint">Click tiles on the map: lock them as worked or release them again.${units ? ' Clicking the city again selects the units in it.' : ''}</p>`;
  }
}
