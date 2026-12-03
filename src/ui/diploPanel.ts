import type { DiplomacyView, VictoryView } from '../protocol';
import { toCss } from '../render/color';
import { emblemUrl } from '../render/emblems';
import { playerColor } from '../render/palette';
import type { Proposal, TradeItem } from '../sim/diplomacy';
import { TECHS } from '../sim/rules/techs';
import { CULTURE_CITIES, CULTURE_PER_CITY, DOMINATION_LAND, DOMINATION_POP, VICTORY_NAMES } from '../sim/victory';
import { confirmAction } from './actionModal';
import { bindWindowFocus, gameHeader, gameIcon, replaceWindowContents } from './gameChrome';

export interface DiploHandlers {
  onDeclareWar(civ: number): void;
  onPropose(civ: number, proposal: Proposal): void;
  onRespond(proposal: number, accept: boolean): void;
  onCancelAlliance(civ: number): void;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function powerLabel(r: number): string {
  return r > 1.5 ? 'much stronger' : r > 1.1 ? 'stronger' : r > 0.9 ? 'equal' : r > 0.6 ? 'weaker' : 'much weaker';
}

/** Diplomacy overview (K): relations, offers, trade, victory progress. */
export class DiploPanel {
  private readonly el = document.getElementById('diplopanel')!;
  private diplo: DiplomacyView | null = null;
  private victory: VictoryView | null = null;
  private returnFocus: HTMLElement | null = null;

  /** A player's civilization slot (from the game view) – for the emblem; undefined = color swatch instead of emblem. */
  slotOf: (player: number) => number | undefined = () => undefined;

  /** A player's leader portrait (URL and image credit) – undefined = none (raiders, no free image). */
  faceOf: (player: number) => { url: string; credit: string } | undefined = () => undefined;

  /** The player's emblem in their color, otherwise a color swatch (older save games, raiders). */
  private badge(player: number, cls: string): string {
    const slot = this.slotOf(player);
    return slot === undefined
      ? `<span class="swatch ${cls}" style="background:${toCss(playerColor(player))}"></span>`
      : `<img class="emblem ${cls}" alt="" src="${emblemUrl(slot, playerColor(player))}">`;
  }

  private face(player: number): string {
    const f = this.faceOf(player);
    return f ? `<img class="civ-face" alt="" src="${f.url}" title="${f.credit.replace(/"/g, '&quot;')}">` : '';
  }

  constructor(private readonly h: DiploHandlers) {
    bindWindowFocus(this.el);
    this.el.addEventListener('click', async (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) {
        this.hide();
        return;
      }
      const b = t.closest<HTMLElement>('[data-act]');
      if (!b) return;
      const civ = Number(b.dataset.civ);
      switch (b.dataset.act) {
        case 'war':
          if (await confirmAction({ title: 'Declare war?', message: 'Peace will end and your civilizations will become enemies.', confirmLabel: 'Declare war', cancelLabel: 'Stay at peace', danger: true })) h.onDeclareWar(civ);
          break;
        case 'peace':
          h.onPropose(civ, { kind: 'peace' });
          break;
        case 'borders':
          h.onPropose(civ, { kind: 'openBorders' });
          break;
        case 'trade':
          this.proposeTrade(civ, false);
          break;
        case 'demand':
          this.proposeTrade(civ, true);
          break;
        case 'alliance':
          h.onPropose(civ, { kind: 'alliance' });
          break;
        case 'cancel-alliance':
          if (await confirmAction({ title: 'End this alliance?', message: 'Your partner will remember that you broke the alliance.', confirmLabel: 'End alliance', cancelLabel: 'Keep alliance', danger: true })) h.onCancelAlliance(civ);
          break;
        case 'accept':
        case 'decline':
          h.onRespond(Number(b.dataset.id), b.dataset.act === 'accept');
          break;
      }
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (this.open) this.hide();
    else {
      this.returnFocus = document.activeElement as HTMLElement | null;
      this.el.hidden = false;
      this.render();
      this.el.querySelector<HTMLElement>('.ui-close')?.focus();
    }
  }

  hide(): void {
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    this.el.hidden = true;
    this.returnFocus?.focus({ preventScroll: true });
  }

  update(d: DiplomacyView, v: VictoryView): void {
    this.diplo = d;
    this.victory = v;
    if (this.open) this.render();
  }

  /** Propose a trade or (demand) only demand – then only "I get" counts. */
  private proposeTrade(civ: number, demand: boolean): void {
    const form = this.el.querySelector<HTMLElement>(`[data-trade="${civ}"]`);
    if (!form) return;
    const val = (sel: string) => (form.querySelector(sel) as HTMLInputElement | HTMLSelectElement).value;
    const items = (goldSel: string, techSel: string): TradeItem[] => {
      const out: TradeItem[] = [];
      const gold = Number(val(goldSel));
      if (gold > 0) out.push({ kind: 'gold', amount: gold });
      const tech = val(techSel);
      if (tech !== '') out.push({ kind: 'tech', tech: Number(tech) });
      return out;
    };
    const give = items('.give-gold', '.give-tech');
    const get = items('.get-gold', '.get-tech');
    if (demand) {
      if (get.length) this.h.onPropose(civ, { kind: 'demand', get });
      return;
    }
    if (!give.length && !get.length) return;
    this.h.onPropose(civ, { kind: 'trade', give, get });
  }

  private render(): void {
    const d = this.diplo;
    const v = this.victory;
    if (!d || !v) return;
    const pending = d.pending
      .map((p) => {
        const civ = d.civs.find((c) => c.id === p.from);
        return `<div class="pending">${civ ? this.badge(civ.id, 'small') : ''}<span>${civ?.name ?? 'Someone'} ${p.text}</span>
          <button type="button" data-act="accept" data-id="${p.id}">Accept</button>
          <button type="button" data-act="decline" data-id="${p.id}">Decline</button></div>`;
      })
      .join('');
    const techOptions = (ids: number[]) =>
      `<option value="">– none –</option>${ids.map((t) => `<option value="${t}">${TECHS[t].name}</option>`).join('')}`;
    const civs = d.civs.length
      ? d.civs
          .map((c) => `
        <article class="civ">
          <header>
            ${this.badge(c.id, '')}${this.face(c.id)}
            <strong>${c.name}</strong> <small>${c.leader}</small>
            <span class="status ${c.war ? 'war' : 'peace'}">${c.war ? 'War' : c.alliance ? 'Alliance' : c.openBorders ? 'Peace · open borders' : 'Peace'}</span>
          </header>
          <div class="facts">Attitude: <b>${c.attitudeLabel}</b> (${c.attitude >= 0 ? '+' : ''}${c.attitude}) · military: ${powerLabel(c.powerRatio)} · gold: ${c.gold}</div>
          <div class="actions">
            ${c.war
              ? `<button type="button" data-act="peace" data-civ="${c.id}">Offer peace</button>`
              : c.alliance
                ? `<button type="button" data-act="cancel-alliance" data-civ="${c.id}" class="danger">Cancel alliance</button>`
                : `<button type="button" data-act="war" data-civ="${c.id}" class="danger">Declare war</button>
                 ${c.openBorders
                    ? `<button type="button" data-act="alliance" data-civ="${c.id}">Offer alliance</button>`
                    : `<button type="button" data-act="borders" data-civ="${c.id}">Offer open borders</button>`}`}
          </div>
          ${c.war ? '' : `<div class="trade" data-trade="${c.id}">
            <label>I give <input class="give-gold" type="number" min="0" step="5" value="0" /> 💰 <select class="give-tech">${techOptions(c.techsToGive)}</select></label>
            <label>I get <input class="get-gold" type="number" min="0" step="5" value="0" /> 💰 <select class="get-tech">${techOptions(c.techsToGet)}</select></label>
            <button type="button" data-act="trade" data-civ="${c.id}">Propose trade</button>
            <button type="button" data-act="demand" data-civ="${c.id}" title="Only &quot;I get&quot; counts – with nothing in return. Whoever refuses is angered; warlike leaders are then more likely to take up arms.">Demand</button>
          </div>`}
        </article>`)
          .join('')
      : `<div class="diplomacy-empty">${gameIcon('compass')}<div><h3>A wider world awaits</h3><p>Explore the map to meet other civilizations. New encounters open the door to trade, alliances and diplomacy.</p></div></div>`;
    const pr = v.progress;
    const ranking = v.ranking.map((r) => `<li${r.name === 'You' ? ' class="me"' : ''}>${this.badge(r.id, 'small')} ${r.name} – ${r.score}</li>`).join('');
    replaceWindowContents(this.el, `
      <div class="diplo-box panel ui-dialog">
        ${gameHeader('Diplomacy', 'Build alliances. Shape the balance of power.', 'diplomacy')}
        <div class="window-content">
        ${pending ? `<section class="pendings">${pending}</section>` : ''}
        <section class="civs">${civs}</section>
        <section class="victory">
          <h3>Victory conditions</h3>
          <div class="victory-goals">
            <article><span>${VICTORY_NAMES.domination}</span><strong>${pct(pr.landShare)} <small>of the world</small></strong><p>Control ${pct(DOMINATION_LAND)} of the land and ${pct(DOMINATION_POP)} of the population. Your population: ${pct(pr.popShare)}.</p><div class="goal-progress"><i style="width:${Math.min(100, 100 * Math.min(pr.landShare / DOMINATION_LAND, pr.popShare / DOMINATION_POP))}%"></i></div></article>
            <article><span>${VICTORY_NAMES.culture}</span><strong>${pr.cultureCities} <small>/ ${CULTURE_CITIES} cities</small></strong><p>Bring ${CULTURE_CITIES} cities to ${CULTURE_PER_CITY} culture each.</p><div class="goal-progress"><i style="width:${Math.min(100, pr.cultureCities / CULTURE_CITIES * 100)}%"></i></div></article>
            <article><span>${VICTORY_NAMES.score}</span><strong>${pr.score} <small>points</small></strong><p>Rank ${pr.rank}. ${pr.turnsLeft} turns remain until the final score at turn ${v.turnLimit}.</p></article>
            <article><span>${VICTORY_NAMES.conquest}</span>${gameIcon('shield')}<p>Become the last civilization standing.</p></article>
          </div>
          <ol class="ranking">${ranking}</ol>
        </section></div><footer class="ui-footer"><span>Agreements, trade and the race for victory.</span><button type="button" class="primary" data-close>Back to world</button></footer>
      </div>`);
  }
}
