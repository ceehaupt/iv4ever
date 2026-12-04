import { t } from '../i18n';
import { techName } from '../i18n/rules';
import { say } from '../i18n/say';
import type { TurnEvent } from '../sim/city';
import type { Msg } from '../i18n/msg';
import type { CityStateView, DiplomacyView, VictoryView } from '../protocol';
import { INFLUENCE_ALLY, INFLUENCE_FRIEND } from '../sim/rules/cityStates';
import { allyBonus, cityStateKindName, friendBonus } from './cityStateText';
import { toCss } from '../render/color';
import { emblemUrl } from '../render/emblems';
import { playerColor } from '../render/palette';
import { type Deal, type Proposal, type TradeItem, TRIBUTE_TURNS } from '../sim/diplomacy';
import { CULTURE_CITIES, CULTURE_PER_CITY, DOMINATION_LAND, DOMINATION_POP } from '../sim/victory';
import { confirmAction } from './actionModal';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, replaceWindowContents, victoryName } from './gameChrome';

export interface DiploHandlers {
  onDeclareWar(civ: number): void;
  onPropose(civ: number, proposal: Proposal): void;
  onRespond(proposal: number, accept: boolean): void;
  /** Reject an offer and propose this instead. */
  onCounter(proposal: number, counter: Proposal): void;
  onCancelAlliance(civ: number): void;
  onGift(cityState: number, gold: number): void;
}

const pct = (v: number) => t('ui.percent', { n: Math.round(v * 100) });

function powerLabel(r: number): string {
  return r > 1.5 ? t('diploPanel.powerMuchStronger') : r > 1.1 ? t('diploPanel.powerStronger') : r > 0.9 ? t('diploPanel.powerEqual')
    : r > 0.6 ? t('diploPanel.powerWeaker') : t('diploPanel.powerMuchWeaker');
}

/** Diplomacy overview (K): relations, offers, trade, victory progress. */
export class DiploPanel {
  private readonly el = document.getElementById('diplopanel')!;
  private diplo: DiplomacyView | null = null;
  private victory: VictoryView | null = null;
  private returnFocus: HTMLElement | null = null;
  /** Negotiation table answering an open offer: civilization and offer ID. */
  private counter: { civ: number; id: number } | null = null;
  /** The civilization last addressed from this window (offers, demands, peace …) – where answers and errors appear. */
  private addressed: number | null = null;
  /** Latest answer per civilization: accepted, refused, or waiting (an offer to a human). */
  private replies = new Map<number, { state: 'accepted' | 'refused' | 'waiting' | 'ended'; text: string }>();

  /** A player's civilization slot (from the game view) – for the emblem; undefined = color swatch instead of emblem. */
  slotOf: (player: number) => number | undefined = () => undefined;

  /** A player's leader portrait (URL and image credit) – undefined = none (raiders, no free image). */
  faceOf: (player: number) => { url: string; credit: string } | undefined = () => undefined;

  /** A player's name in the reader's language (from the game view); undefined = the name the view sent. */
  nameOf: (player: number) => string | undefined = () => undefined;

  /** A leader's name in the reader's language; undefined = the name the view sent. */
  leaderNameOf: (player: number) => string | undefined = () => undefined;

  /** The reader's own player ID (ranking). */
  me = -1;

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
      const target = e.target as HTMLElement;
      if (target === this.el || target.closest('[data-close]')) {
        this.hide();
        return;
      }
      const b = target.closest<HTMLElement>('[data-act]');
      if (!b) return;
      const civ = Number(b.dataset.civ);
      if (['peace', 'borders', 'alliance', 'trade', 'demand'].includes(b.dataset.act ?? '')) this.addressed = civ;
      switch (b.dataset.act) {
        case 'war':
          if (await confirmAction({ title: t('diploPanel.confirmWar'), message: t('diploPanel.confirmWarText'), confirmLabel: t('diploPanel.declareWar'), cancelLabel: t('confirm.warCancel'), danger: true })) h.onDeclareWar(civ);
          break;
        case 'peace':
          h.onPropose(civ, { kind: 'peace' });
          break;
        case 'borders':
          h.onPropose(civ, { kind: 'openBorders' });
          break;
        case 'trade':
          this.proposeDeal(civ, false);
          break;
        case 'demand':
          this.proposeDeal(civ, true);
          break;
        case 'negotiate':
          this.negotiate(Number(b.dataset.id));
          break;
        case 'decline-counter':
          this.counter = null;
          this.replies.set(civ, { state: 'ended', text: t('diploPanel.negotiationEnded') });
          h.onRespond(Number(b.dataset.id), false);
          break;
        case 'accept-counter':
          this.counter = null;
          this.addressed = civ;
          this.replies.set(civ, { state: 'accepted', text: t('diploPanel.counterAccepted') });
          this.clearForm(civ);
          h.onRespond(Number(b.dataset.id), true);
          break;
        case 'stop-counter':
          this.counter = null;
          this.render();
          break;
        case 'alliance':
          h.onPropose(civ, { kind: 'alliance' });
          break;
        case 'cancel-alliance':
          if (await confirmAction({ title: t('diploPanel.confirmEndAlliance'), message: t('diploPanel.confirmEndAllianceText'), confirmLabel: t('diploPanel.endAlliance'), cancelLabel: t('diploPanel.keepAlliance'), danger: true })) h.onCancelAlliance(civ);
          break;
        case 'cs-war':
          if (await confirmAction({ title: t('diploPanel.confirmWar'), message: t('diploPanel.confirmWarCsText'), confirmLabel: t('diploPanel.declareWar'), cancelLabel: t('confirm.warCancel'), danger: true })) h.onDeclareWar(civ);
          break;
        case 'gift':
          h.onGift(civ, Number(b.dataset.gold));
          break;
        case 'accept':
        case 'decline':
          if (b.dataset.act === 'decline' && b.dataset.ultimatum && !await confirmAction({ title: t('diploPanel.confirmRejectUltimatum'), message: t('diploPanel.confirmRejectUltimatumText'), confirmLabel: t('diploPanel.rejectUltimatum'), cancelLabel: t('diploPanel.keepThinking'), danger: true })) break;
          if (this.counter?.id === Number(b.dataset.id)) this.counter = null;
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

  /**
   * Show the outcome of the player's last diplomatic step in the addressed civilization's card: the AI's answer
   * (accepted / refused with its reason, plus its counter-proposal), "sent" for offers to humans.
   */
  report(events: TurnEvent[], human: number): void {
    let changed = false;
    for (const e of events) {
      if (e.player !== human) continue;
      const p = e.msg.params as Record<string, { player?: number } | boolean | undefined> | undefined;
      const who = (k: string) => (p?.[k] as { player?: number } | undefined)?.player;
      if (e.msg.key === 'event.aiReply' && who('ai') !== undefined) {
        const civ = who('ai')!;
        const accepted = p?.accepted === true;
        const reason = (e.msg.params?.reason as { msg?: Msg } | undefined)?.msg;
        this.replies.set(civ, { state: accepted ? 'accepted' : 'refused', text: reason ? t('diploPanel.quote', { text: say(reason) }) : say(e.msg) });
        // Accepted: clear the table; refused: keep it to improve the offer.
        if (accepted) this.clearForm(civ);
        changed = true;
      } else if (e.msg.key === 'event.offerSent' && who('to') !== undefined) {
        this.replies.set(who('to')!, { state: 'waiting', text: t('diploPanel.waiting') });
        this.clearForm(who('to')!);
        changed = true;
      }
    }
    if (changed && this.open) {
      this.render();
      const civ = this.addressed;
      if (civ !== null) this.el.querySelector<HTMLElement>(`[data-reply="${civ}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }

  /** A new turn: the last turn's answers are history (counter-proposals have expired). */
  newTurn(): void {
    this.replies.clear();
    this.counter = null;
  }

  /** A refused command (error notice) while this window is open: show it at the civilization last addressed. */
  reportError(text: string): void {
    if (!this.open || this.addressed === null) return;
    this.replies.set(this.addressed, { state: 'refused', text });
    this.render();
    this.el.querySelector<HTMLElement>(`[data-reply="${this.addressed}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  private clearForm(civ: number): void {
    const form = this.el.querySelector<HTMLElement>(`[data-trade="${civ}"]`);
    form?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((el) => {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = false;
      else if (el instanceof HTMLInputElement) el.value = '0';
      else el.selectedIndex = 0;
    });
  }

  /** The answer line in a civilization's card, with the counter-proposal (if any) to accept or edit. */
  private replyLine(civ: number): string {
    const counter = this.diplo?.pending.find((p) => p.from === civ && p.answer);
    // The answer belongs to the open negotiation; once it ended (turn over, accepted elsewhere) only a counter remains.
    const r = this.replies.get(civ) ?? (counter ? { state: 'refused' as const, text: '' } : undefined);
    if (!r) return '';
    const e = escapeUi;
    const icon = r.state === 'accepted' ? '✓' : r.state === 'refused' ? '✗' : r.state === 'ended' ? '–' : '…';
    const label = t(r.state === 'accepted' ? 'diploPanel.replyAccepted' : r.state === 'refused' ? 'diploPanel.replyRefused'
      : r.state === 'ended' ? 'diploPanel.replyEnded' : 'diploPanel.replyWaiting');
    return `<div class="deal-reply ${r.state}" data-reply="${civ}" role="status">
      <p><b>${icon} ${e(label)}</b> ${e(r.text)}</p>
      ${counter ? `<p class="deal-counter">${e(t('diploPanel.pendingLine', { name: this.nameOf(civ) ?? this.diplo?.civs.find((c) => c.id === civ)?.name ?? '', text: say(counter.text) }))}</p>
        <div class="deal-actions"><button type="button" data-act="accept-counter" data-civ="${civ}" data-id="${counter.id}">${e(t('diploPanel.acceptCounter'))}</button>
        <button type="button" data-act="negotiate" data-id="${counter.id}">${e(t('diploPanel.negotiate'))}</button>
        <button type="button" data-act="decline-counter" data-civ="${civ}" data-id="${counter.id}">${e(t('diploPanel.declineCounter'))}</button></div>
        <p class="deal-hint">${e(t('diploPanel.counterExpires'))}</p>` : ''}
    </div>`;
  }

  /** Load an open offer into the sender's negotiation table, to answer it with a counter-proposal. */
  negotiate(id: number): void {
    const offer = this.diplo?.pending.find((p) => p.id === id);
    if (!offer) return;
    this.counter = { civ: offer.from, id };
    if (!this.open) this.toggle();
    else this.render();
    // Seen from the reader: what the sender gives, the reader gets – and vice versa.
    this.fillForm(offer.from, offer.deal.get, offer.deal.give);
    this.el.querySelector<HTMLElement>(`[data-trade="${offer.from}"]`)?.scrollIntoView({ block: 'center' });
  }

  /** The table's items of one side. */
  private items(form: HTMLElement, side: 'give' | 'get'): TradeItem[] {
    const val = (cls: string) => (form.querySelector(`.${side}-${cls}`) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
    const out: TradeItem[] = [];
    const gold = Math.floor(Number(val('gold')));
    if (gold > 0) out.push({ kind: 'gold', amount: gold });
    const perTurn = Math.floor(Number(val('gpt')));
    if (perTurn > 0) out.push({ kind: 'goldPerTurn', amount: perTurn, turns: Number(val('turns')) || TRIBUTE_TURNS[0] });
    if (val('tech') !== '') out.push({ kind: 'tech', tech: Number(val('tech')) });
    if (val('city') !== '') out.push({ kind: 'city', city: Number(val('city')) });
    return out;
  }

  /** Put items into the table (one per kind; unknown entries stay empty). */
  private fillForm(civ: number, give: TradeItem[], get: TradeItem[]): void {
    const form = this.el.querySelector<HTMLElement>(`[data-trade="${civ}"]`);
    if (!form) return;
    const set = (side: string, cls: string, v: string | number) => {
      const el = form.querySelector<HTMLInputElement | HTMLSelectElement>(`.${side}-${cls}`);
      if (el) el.value = String(v);
    };
    for (const [side, items] of [['give', give], ['get', get]] as const) {
      for (const i of items) {
        if (i.kind === 'gold') set(side, 'gold', i.amount);
        else if (i.kind === 'goldPerTurn') {
          set(side, 'gpt', i.amount);
          set(side, 'turns', i.turns);
        } else if (i.kind === 'tech') set(side, 'tech', i.tech);
        else set(side, 'city', i.city);
      }
    }
  }

  /** Propose the table's deal – or (demand) only what one gets, optionally as an ultimatum. At war it is a peace offer. */
  private async proposeDeal(civ: number, demand: boolean): Promise<void> {
    const form = this.el.querySelector<HTMLElement>(`[data-trade="${civ}"]`);
    const rel = this.diplo?.civs.find((c) => c.id === civ);
    if (!form || !rel) return;
    const give = demand ? [] : this.items(form, 'give');
    const get = this.items(form, 'get');
    const ultimatum = demand && !rel.war && !!form.querySelector<HTMLInputElement>('.ultimatum')?.checked;
    if (!rel.war && !give.length && !get.length) return;
    if (demand && !get.length) return;
    if (ultimatum && !await confirmAction({ title: t('diploPanel.confirmUltimatum'), message: t('diploPanel.confirmUltimatumText'), confirmLabel: t('diploPanel.sendUltimatum'), cancelLabel: t('confirm.warCancel'), danger: true })) return;
    const deal: Deal = {
      kind: 'deal', give, get, ...(rel.war ? { peace: true } : {}), ...(ultimatum ? { ultimatum: true } : {}),
      // "Propose trade" without offering anything asks for the price – it is not a demand.
      ...(!demand && !give.length && !rel.war ? { request: true } : {}),
    };
    if (this.counter?.civ === civ && this.diplo?.pending.some((p) => p.id === this.counter!.id)) {
      const id = this.counter.id;
      this.counter = null;
      this.h.onCounter(id, deal);
    } else this.h.onPropose(civ, deal);
  }

  /** Values typed into the negotiation tables (kept across redraws). */
  private draft(): Map<string, string | boolean> {
    const out = new Map<string, string | boolean>();
    for (const el of this.el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-trade] input, [data-trade] select')) {
      const civ = el.closest<HTMLElement>('[data-trade]')!.dataset.trade;
      out.set(`${civ}|${el.className}`, el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value);
    }
    return out;
  }

  private restore(draft: Map<string, string | boolean>): void {
    for (const el of this.el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-trade] input, [data-trade] select')) {
      const v = draft.get(`${el.closest<HTMLElement>('[data-trade]')!.dataset.trade}|${el.className}`);
      if (v === undefined) continue;
      if (typeof v === 'boolean') (el as HTMLInputElement).checked = v;
      else if (el instanceof HTMLInputElement || [...el.options].some((o) => o.value === v)) el.value = v;
    }
  }

  /** Negotiation table for one civilization (at war: peace terms). */
  private table(c: DiplomacyView['civs'][number]): string {
    const e = escapeUi;
    const techOptions = (ids: number[]) =>
      `<option value="">${e(t('diploPanel.none'))}</option>${ids.map((id) => `<option value="${id}">${e(techName(id))}</option>`).join('')}`;
    const cityOptions = (cities: { id: number; name: string; size: number }[]) =>
      `<option value="">${e(t('diploPanel.none'))}</option>${cities.map((x) => `<option value="${x.id}">${e(t('diploPanel.cityOption', { name: x.name, size: x.size }))}</option>`).join('')}`;
    const turns = TRIBUTE_TURNS.map((n) => `<option value="${n}">${e(t('diploPanel.turns', { n }))}</option>`).join('');
    const side = (cls: 'give' | 'get', techs: number[], cities: { id: number; name: string; size: number }[]) => `
      <fieldset class="deal-side">
        <legend>${e(t(cls === 'give' ? 'diploPanel.give' : 'diploPanel.get'))}</legend>
        <label><span>${e(t('diploPanel.goldOnce'))}</span><span class="deal-controls"><input class="${cls}-gold" type="number" min="0" step="5" value="0" inputmode="numeric" /> 💰</span></label>
        <label><span>${e(t('diploPanel.goldPerTurn'))}</span><span class="deal-controls"><input class="${cls}-gpt" type="number" min="0" step="1" value="0" inputmode="numeric" /> 💰 <select class="${cls}-turns" aria-label="${e(t('diploPanel.duration'))}">${turns}</select></span></label>
        <label><span>${e(t('diploPanel.tech'))}</span><span class="deal-controls"><select class="${cls}-tech">${techOptions(techs)}</select></span></label>
        <label><span>${e(t('diploPanel.city'))}</span><span class="deal-controls"><select class="${cls}-city">${cityOptions(cities)}</select></span></label>
      </fieldset>`;
    const counter = this.counter?.civ === c.id
      ? `<p class="deal-note">${e(t('diploPanel.counterNote'))} <button type="button" class="quiet" data-act="stop-counter" data-civ="${c.id}">${e(t('diploPanel.stopCounter'))}</button></p>` : '';
    const actions = c.war
      ? `<button type="button" data-act="trade" data-civ="${c.id}" title="${e(t('diploPanel.peaceTermsTitle'))}">${e(t(this.counter?.civ === c.id ? 'diploPanel.sendCounter' : 'diploPanel.proposePeaceTerms'))}</button>`
      : `<button type="button" data-act="trade" data-civ="${c.id}">${e(t(this.counter?.civ === c.id ? 'diploPanel.sendCounter' : 'diploPanel.proposeTrade'))}</button>
        <button type="button" data-act="demand" data-civ="${c.id}" title="${e(t('diploPanel.demandTitle'))}">${e(t('diploPanel.demand'))}</button>
        <label class="deal-ultimatum" title="${e(t('diploPanel.ultimatumTitle'))}"><input class="ultimatum" type="checkbox" /> ${e(t('diploPanel.ultimatum'))}</label>`;
    return `<div class="trade negotiate" data-trade="${c.id}">
      ${counter}
      <div class="deal-sides">${side('give', c.techsToGive, c.citiesToGive)}${side('get', c.techsToGet, c.citiesToGet)}</div>
      <div class="deal-actions">${actions}</div>
    </div>`;
  }

  private cityStateCard(c: CityStateView, gold: number): string {
    const e = escapeUi;
    const name = this.nameOf(c.id) ?? c.name;
    const status = c.war ? 'war' : c.status;
    const statusText = c.war ? t('diploPanel.war') : t(`diploPanel.cs.${c.status}`);
    const ally = c.ally === -1 ? t('diploPanel.csNoAlly')
      : c.ally === -2 ? t('diploPanel.csAllyUnknown', { n: c.allyInfluence })
        : c.ally === this.me ? t('diploPanel.csAllyYou', { n: c.allyInfluence })
          : t('diploPanel.csAllyOf', { name: this.nameOf(c.ally) ?? '?', n: c.allyInfluence });
    // Bar from 0 to a bit beyond the ally threshold; marks at friend and ally.
    const span = INFLUENCE_ALLY + 30;
    const fill = Math.max(0, Math.min(100, (c.influence / span) * 100));
    const actions = c.war
      ? `<button type="button" data-act="peace" data-civ="${c.id}">${e(t('diploPanel.offerPeace'))}</button>`
      : `${c.gifts.map((g) => `<button type="button" data-act="gift" data-civ="${c.id}" data-gold="${g.gold}"${gold < g.gold ? ' disabled' : ''}>${e(t('diploPanel.csGift', { gold: g.gold, n: g.influence }))}</button>`).join('')}
        <button type="button" data-act="cs-war" data-civ="${c.id}" class="danger">${e(t('diploPanel.declareWar'))}</button>`;
    return `<article class="civ city-state">
      <header>${this.badge(c.id, '')}<strong>${e(name)}</strong> <small>${e(cityStateKindName(c.kind))}</small>
        <span class="status ${status}">${e(statusText)}</span></header>
      <div class="influence" role="img" aria-label="${e(t('diploPanel.csInfluence', { n: c.influence }))}">
        <div class="influence-bar"><i class="${c.influence < 0 ? 'negative' : ''}" style="width:${c.influence < 0 ? Math.min(100, (-c.influence / span) * 100) : fill}%"></i>
          <b style="left:${(INFLUENCE_FRIEND / span) * 100}%"></b><b style="left:${(INFLUENCE_ALLY / span) * 100}%"></b></div>
        <span>${e(t('diploPanel.csInfluence', { n: c.influence }))} · ${e(ally)}</span>
      </div>
      <div class="facts">${e(t('diploPanel.csBonusFriend', { text: friendBonus(c.kind) }))}<br>${e(t('diploPanel.csBonusAlly', { text: allyBonus(c.kind) }))}<br>
        ${e(c.quest ? t('diploPanel.csQuest', { text: say(c.quest) }) : t('diploPanel.csNoQuest'))}</div>
      <div class="actions">${actions}</div>
    </article>`;
  }

  private render(): void {
    const d = this.diplo;
    const v = this.victory;
    if (!d || !v) return;
    // The answered offer is gone (expired, withdrawn): back to a normal proposal.
    if (this.counter && !d.pending.some((p) => p.id === this.counter!.id)) this.counter = null;
    const e = escapeUi;
    const civName = (id: number, fallback: string) => this.nameOf(id) ?? fallback;
    // AI answers (counter-proposals) appear in the civilization's card, not as new offers.
    const pending = d.pending
      .filter((p) => !p.answer)
      .map((p) => {
        const civ = d.civs.find((c) => c.id === p.from) ?? d.cityStates.find((c) => c.id === p.from);
        const name = civ ? civName(civ.id, civ.name) : t('diploPanel.someone');
        return `<div class="pending">${civ ? this.badge(civ.id, 'small') : ''}<span>${e(t('diploPanel.pendingLine', { name, text: say(p.text) }))}</span>
          <button type="button" data-act="accept" data-id="${p.id}">${e(t('diploPanel.accept'))}</button>
          ${civ && d.civs.some((x) => x.id === civ.id) ? `<button type="button" data-act="negotiate" data-id="${p.id}" title="${e(t('diploPanel.negotiateTitle'))}">${e(t('diploPanel.negotiate'))}</button>` : ''}
          <button type="button" data-act="decline" data-id="${p.id}"${p.ultimatum ? ' data-ultimatum="1" class="danger"' : ''}>${e(t(p.ultimatum ? 'diploPanel.declineUltimatum' : 'diploPanel.decline'))}</button></div>`;
      })
      .join('');
    const treaties = (c: DiplomacyView['civs'][number]) => c.treaties.length
      ? `<div class="treaties">${c.treaties.map((x) => e(t(x.youPay ? 'diploPanel.treatyYouPay' : 'diploPanel.treatyTheyPay', { amount: x.amount, n: x.turnsLeft }))).join('<br>')}</div>` : '';
    const civs = d.civs.length
      ? d.civs
          .map((c) => `
        <article class="civ">
          <header>
            ${this.badge(c.id, '')}${this.face(c.id)}
            <strong>${e(civName(c.id, c.name))}</strong> <small>${e(this.leaderNameOf(c.id) ?? c.leader)}</small>
            <span class="status ${c.war ? 'war' : 'peace'}">${e(c.war ? t('diploPanel.war') : c.alliance ? t('diploPanel.alliance') : c.openBorders ? t('diploPanel.peaceBorders') : t('diploPanel.peace'))}</span>
          </header>
          <div class="facts">${t('diploPanel.factsHtml', { attitude: e(say(c.attitudeLabel)), value: `${c.attitude >= 0 ? '+' : ''}${c.attitude}`, power: e(powerLabel(c.powerRatio)), gold: c.gold })}</div>
          ${treaties(c)}
          ${this.replyLine(c.id)}
          <div class="actions">
            ${c.war
              ? `<button type="button" data-act="peace" data-civ="${c.id}">${e(t('diploPanel.offerPeace'))}</button>`
              : c.alliance
                ? `<button type="button" data-act="cancel-alliance" data-civ="${c.id}" class="danger">${e(t('diploPanel.cancelAlliance'))}</button>`
                : `<button type="button" data-act="war" data-civ="${c.id}" class="danger">${e(t('diploPanel.declareWar'))}</button>
                 ${c.openBorders
                    ? `<button type="button" data-act="alliance" data-civ="${c.id}">${e(t('diploPanel.offerAlliance'))}</button>`
                    : `<button type="button" data-act="borders" data-civ="${c.id}">${e(t('diploPanel.offerBorders'))}</button>`}`}
          </div>
          ${this.table(c)}
        </article>`)
          .join('')
      : `<div class="diplomacy-empty">${gameIcon('compass')}<div><h3>${e(t('diploPanel.emptyTitle'))}</h3><p>${e(t('diploPanel.emptyText'))}</p></div></div>`;
    const cityStates = d.cityStates.length ? `<section class="city-states"><h3>${e(t('diploPanel.cityStates'))}</h3>
      <p class="city-states-hint">${e(t('diploPanel.cityStatesHint', { friend: INFLUENCE_FRIEND, ally: INFLUENCE_ALLY }))}</p>
      ${d.cityStates.map((c) => this.cityStateCard(c, d.gold)).join('')}</section>` : '';
    const pr = v.progress;
    const rankName = (r: { id: number; name: string }) => (r.id === this.me ? t('ui.you') : civName(r.id, r.name));
    const draft = this.draft();
    const ranking = v.ranking.map((r) => `<li${r.id === this.me ? ' class="me"' : ''}>${this.badge(r.id, 'small')} ${e(rankName(r))} – ${r.score}</li>`).join('');
    replaceWindowContents(this.el, `
      <div class="diplo-box panel ui-dialog">
        ${gameHeader(t('ui.diplomacy'), t('diploPanel.subtitle'), 'diplomacy')}
        <div class="window-content">
        ${pending ? `<section class="pendings">${pending}</section>` : ''}
        <section class="civs">${civs}</section>
        ${cityStates}
        <section class="victory">
          <h3>${e(t('diploPanel.victoryConditions'))}</h3>
          <div class="victory-goals">
            <article><span>${e(victoryName('domination'))}</span><strong>${pct(pr.landShare)} <small>${e(t('diploPanel.ofWorld'))}</small></strong><p>${e(t('diploPanel.dominationText', { land: pct(DOMINATION_LAND), pop: pct(DOMINATION_POP), yours: pct(pr.popShare) }))}</p><div class="goal-progress"><i style="width:${Math.min(100, 100 * Math.min(pr.landShare / DOMINATION_LAND, pr.popShare / DOMINATION_POP))}%"></i></div></article>
            <article><span>${e(victoryName('culture'))}</span><strong>${pr.cultureCities} <small>${e(t('diploPanel.ofCities', { n: CULTURE_CITIES }))}</small></strong><p>${e(t('diploPanel.cultureText', { n: CULTURE_CITIES, culture: CULTURE_PER_CITY }))}</p><div class="goal-progress"><i style="width:${Math.min(100, pr.cultureCities / CULTURE_CITIES * 100)}%"></i></div></article>
            <article><span>${e(victoryName('score'))}</span><strong>${pr.score} <small>${e(t('victory.points', { n: pr.score }))}</small></strong><p>${e(t('diploPanel.scoreText', { rank: pr.rank, left: pr.turnsLeft, limit: v.turnLimit }))}</p></article>
            <article><span>${e(victoryName('conquest'))}</span>${gameIcon('shield')}<p>${e(t('diploPanel.conquestText'))}</p></article>
          </div>
          <ol class="ranking">${ranking}</ol>
        </section></div><footer class="ui-footer"><span>${e(t('diploPanel.footer'))}</span><button type="button" class="primary" data-close>${e(t('diploPanel.back'))}</button></footer>
      </div>`);
    this.restore(draft);
  }
}
