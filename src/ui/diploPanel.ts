import { t } from '../i18n';
import { techName } from '../i18n/rules';
import { say } from '../i18n/say';
import type { CityStateView, DiplomacyView, VictoryView } from '../protocol';
import { INFLUENCE_ALLY, INFLUENCE_FRIEND } from '../sim/rules/cityStates';
import { allyBonus, cityStateKindName, friendBonus } from './cityStateText';
import { toCss } from '../render/color';
import { emblemUrl } from '../render/emblems';
import { playerColor } from '../render/palette';
import type { Proposal, TradeItem } from '../sim/diplomacy';
import { CULTURE_CITIES, CULTURE_PER_CITY, DOMINATION_LAND, DOMINATION_POP } from '../sim/victory';
import { confirmAction } from './actionModal';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, replaceWindowContents, victoryName } from './gameChrome';

export interface DiploHandlers {
  onDeclareWar(civ: number): void;
  onPropose(civ: number, proposal: Proposal): void;
  onRespond(proposal: number, accept: boolean): void;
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
          this.proposeTrade(civ, false);
          break;
        case 'demand':
          this.proposeTrade(civ, true);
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
    const e = escapeUi;
    const civName = (id: number, fallback: string) => this.nameOf(id) ?? fallback;
    const pending = d.pending
      .map((p) => {
        const civ = d.civs.find((c) => c.id === p.from) ?? d.cityStates.find((c) => c.id === p.from);
        const name = civ ? civName(civ.id, civ.name) : t('diploPanel.someone');
        return `<div class="pending">${civ ? this.badge(civ.id, 'small') : ''}<span>${e(t('diploPanel.pendingLine', { name, text: say(p.text) }))}</span>
          <button type="button" data-act="accept" data-id="${p.id}">${e(t('diploPanel.accept'))}</button>
          <button type="button" data-act="decline" data-id="${p.id}">${e(t('diploPanel.decline'))}</button></div>`;
      })
      .join('');
    const techOptions = (ids: number[]) =>
      `<option value="">${e(t('diploPanel.none'))}</option>${ids.map((id) => `<option value="${id}">${e(techName(id))}</option>`).join('')}`;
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
          ${c.war ? '' : `<div class="trade" data-trade="${c.id}">
            <label>${e(t('diploPanel.give'))} <input class="give-gold" type="number" min="0" step="5" value="0" /> 💰 <select class="give-tech">${techOptions(c.techsToGive)}</select></label>
            <label>${e(t('diploPanel.get'))} <input class="get-gold" type="number" min="0" step="5" value="0" /> 💰 <select class="get-tech">${techOptions(c.techsToGet)}</select></label>
            <button type="button" data-act="trade" data-civ="${c.id}">${e(t('diploPanel.proposeTrade'))}</button>
            <button type="button" data-act="demand" data-civ="${c.id}" title="${e(t('diploPanel.demandTitle'))}">${e(t('diploPanel.demand'))}</button>
          </div>`}
        </article>`)
          .join('')
      : `<div class="diplomacy-empty">${gameIcon('compass')}<div><h3>${e(t('diploPanel.emptyTitle'))}</h3><p>${e(t('diploPanel.emptyText'))}</p></div></div>`;
    const cityStates = d.cityStates.length ? `<section class="city-states"><h3>${e(t('diploPanel.cityStates'))}</h3>
      <p class="city-states-hint">${e(t('diploPanel.cityStatesHint', { friend: INFLUENCE_FRIEND, ally: INFLUENCE_ALLY }))}</p>
      ${d.cityStates.map((c) => this.cityStateCard(c, d.gold)).join('')}</section>` : '';
    const pr = v.progress;
    const rankName = (r: { id: number; name: string }) => (r.id === this.me ? t('ui.you') : civName(r.id, r.name));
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
  }
}
