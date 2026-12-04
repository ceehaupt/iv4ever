import { t } from '../i18n';
import { say } from '../i18n/say';
import { displayName, leaderOfName } from '../i18n/render';
import type { PlayerView } from '../protocol';
import { techDescription, techName, unitName } from '../i18n/rules';
import { techImage, techImageUrl } from './techImages';
import { emblemUrl } from '../render/emblems';
import { playerColor } from '../render/palette';
import { unitPortraitUrl } from '../render/unitPortrait';
import type { FigureStyle } from '../render/unitFigureStyle';
import type { TurnEvent } from '../sim/city';
import type { CombatEvent } from '../sim/war';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, replaceWindowContents } from './gameChrome';
import { closeTooltips } from './tooltip';
import { tipTerm } from './glossary';
import { EventNoticeState, type CombatNotice, type MajorNotice, type NoticeView } from './eventNoticeState';
import type { Settings } from './settings';
import './eventNotifications.css';

const LIFETIME = 12_000;
interface Handlers {
  canShow(): boolean;
  canRespond(): boolean;
  onRespond(id: number, accept: boolean): void;
  /** Open the offer in the diplomacy window's negotiation table (counter-proposal). */
  onNegotiate(id: number): void;
  onLocate(tile: number): void;
  faceOf(player: number): { url: string; credit: string } | undefined;
  /** Research complete: open the whole tree, or the compact choice of the next technology. */
  onTechTree(): void;
  onTechChoice(): void;
  /** What a technology unlocks for this player (HTML lines; own unique unit, as in the tree). */
  unlocksOf(tech: number): string[];
}
interface Card {
  el: HTMLElement;
  revision: number;
  remaining: number;
  paused: boolean;
}

/** A single major decision queue and a bounded, live combat stack. */
export class EventNotifications {
  private readonly state = new EventNoticeState();
  private readonly modal = document.createElement('dialog');
  private readonly stack = document.createElement('aside');
  private readonly cards = new Map<number, Card>();
  private readonly exiting = new Set<HTMLElement>();
  private syncing = false;
  private wasHidden = true;
  private view: NoticeView | null = null;
  private shownId: number | null = null;
  private previous: HTMLElement | null = null;
  private timer = 0;
  private lastTick = performance.now();
  private animation: Settings['animations'] = 'normal';
  private unitStyle: Settings['unitStyle'] = 'lowpoly';
  unitCultures: ReadonlyMap<number, FigureStyle> = new Map();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly h: Handlers) {
    this.modal.id = 'eventmodal';
    this.modal.className = 'ui-screen';
    this.modal.setAttribute('aria-modal', 'true');
    this.modal.setAttribute('aria-labelledby', 'eventmodal-title');
    this.modal.setAttribute('aria-describedby', 'eventmodal-message');
    this.stack.id = 'combatnotices';
    this.stack.className = 'ui-screen';
    this.stack.setAttribute('aria-label', t('notice.combatReports'));
    bindWindowFocus(this.modal);
    this.modal.addEventListener('keydown', (e) => e.stopPropagation());
    this.stack.addEventListener('keydown', (e) => e.stopPropagation());
    this.modal.addEventListener('cancel', (e) => { e.preventDefault(); this.dismissMajor(); });
    this.modal.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!button) return;
      const notice = this.state.major[0];
      if (button.hasAttribute('data-respond') && notice?.proposal !== undefined) {
        if (!this.h.canRespond() || !this.view?.diplomacy.pending.some((p) => p.id === notice.proposal)) return;
        const id = notice.proposal;
        this.dismissMajor();
        if (button.dataset.respond === 'negotiate') this.h.onNegotiate(id);
        else this.h.onRespond(id, button.dataset.respond === 'accept');
      } else if (button.hasAttribute('data-close')) this.dismissMajor();
      else if (button.hasAttribute('data-tech-tree')) { this.dismissMajor(); this.h.onTechTree(); }
      else if (button.hasAttribute('data-tech-choice')) { this.dismissMajor(); this.h.onTechChoice(); }
    });
    document.body.append(this.stack, this.modal);
    // Other game windows, confirmations and hotseat handoffs take precedence.
    new MutationObserver(() => this.sync()).observe(document.body, {
      subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'class'],
    });
  }

  get open(): boolean { return this.modal.open; }
  get pending(): boolean { return this.state.major.length > 0; }
  refresh(): void { this.sync(); }

  applySettings(settings: Pick<Settings, 'animations' | 'unitStyle'>): void {
    const changed = this.unitStyle !== settings.unitStyle;
    this.animation = settings.animations;
    this.unitStyle = settings.unitStyle;
    if (changed) for (const n of this.state.small) {
      const card = this.cards.get(n.unit);
      if (card && this.view) this.renderSmall(card.el, n);
    }
    if (this.animation === 'off') {
      this.modal.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      this.stack.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    }
  }

  reset(): void {
    this.state.reset();
    this.closeMajor();
    this.cards.clear();
    this.exiting.clear();
    this.stack.replaceChildren();
    window.clearTimeout(this.timer);
    this.view = null;
    this.lastTick = performance.now();
  }

  update(view: NoticeView, events: TurnEvent[], combats: CombatEvent[]): void {
    this.view = view;
    this.state.update(view, events, combats);
    this.sync();
  }

  private animate(el: HTMLElement, mode: 'major' | 'small' | 'update' | 'exit'): void {
    if (this.animation === 'off' || this.reduced.matches) return;
    el.getAnimations().forEach((a) => a.cancel());
    const frames = mode === 'update' ? [{ opacity: .45 }, { opacity: 1 }]
      : mode === 'exit' ? [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(22px)' }]
        : mode === 'major' ? [{ opacity: 0, transform: 'scale(.96) translateY(12px)' }, { opacity: 1, transform: 'scale(1) translateY(0)' }]
          : [{ opacity: 0, transform: 'translateX(32px)' }, { opacity: 1, transform: 'translateX(0)' }];
    el.animate(frames, { duration: (mode === 'exit' ? 140 : 280) * (this.animation === 'fast' ? .5 : 1), easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  private sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try { this.syncContents(); } finally { this.syncing = false; }
  }

  private syncContents(): void {
    const now = performance.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    const available = this.h.canShow();
    const notice = this.state.major[0];
    if (this.modal.open && (!available || notice?.id !== this.shownId)) this.closeMajor();
    if (available && notice && !this.modal.open && this.view) this.showMajor(notice);
    this.refreshResponseButtons();
    // Pause reports while a decision or another full window covers the map.
    const hidden = !available || this.modal.open;
    const ticking = !this.wasHidden;
    this.wasHidden = hidden;
    if (this.stack.hidden !== hidden) this.stack.hidden = hidden;
    const ids = new Set(this.state.small.map((n) => n.unit));
    for (const [id, card] of this.cards) if (!ids.has(id)) {
      card.el.remove(); this.cards.delete(id);
    }
    for (const n of this.state.small) {
      let card = this.cards.get(n.unit);
      if (!card) {
        // Departing cards count toward the two-window limit until removed.
        for (const el of this.exiting) el.remove();
        this.exiting.clear();
        const el = document.createElement('article');
        el.className = 'combat-notice hud-surface';
        el.dataset.unit = String(n.unit);
        card = { el, revision: -1, remaining: LIFETIME, paused: false };
        this.cards.set(n.unit, card);
        el.addEventListener('pointerenter', () => { this.sync(); card!.paused = true; });
        el.addEventListener('pointerleave', () => { this.sync(); card!.paused = el.contains(document.activeElement); this.sync(); });
        el.addEventListener('focusin', () => { this.sync(); card!.paused = true; });
        el.addEventListener('focusout', () => { this.sync(); card!.paused = el.matches(':hover'); this.sync(); });
        el.addEventListener('click', (e) => {
          const action = (e.target as HTMLElement).closest<HTMLElement>('[data-notice-action]')?.dataset.noticeAction;
          if (!action) return;
          if (action !== 'dismiss') this.h.onLocate(n.tile);
          this.dismissSmall(n.unit);
        });
        this.stack.append(el);
      }
      if (card.revision !== n.revision) {
        const fresh = card.revision === -1;
        card.revision = n.revision;
        card.remaining = LIFETIME;
        this.renderSmall(card.el, n);
        this.animate(card.el, fresh ? 'small' : 'update');
      } else if (ticking && !card.paused) card.remaining -= elapsed;
      if (card.remaining <= 0) this.dismissSmall(n.unit);
    }
    window.clearTimeout(this.timer);
    const running = [...this.cards.values()].filter((c) => !hidden && !c.paused);
    if (running.length) this.timer = window.setTimeout(() => this.sync(), Math.max(1, Math.min(...running.map((c) => c.remaining))));
  }

  private dismissSmall(id: number): void {
    const card = this.cards.get(id);
    this.cards.delete(id);
    this.state.small = this.state.small.filter((n) => n.unit !== id);
    if (card) {
      this.exiting.add(card.el);
      if (card.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      this.animate(card.el, 'exit');
      const animation = card.el.getAnimations()[0];
      const remove = () => { card.el.remove(); this.exiting.delete(card.el); };
      if (animation) void animation.finished.catch(() => {}).then(remove);
      else remove();
    }
  }

  private renderSmall(el: HTMLElement, n: CombatNotice): void {
    const enemy = this.view?.players.find((p) => p.id === n.enemy);
    const name = enemy ? displayName(enemy) : t('combat.enemy');
    replaceWindowContents(el, `<div class="combat-notice-body">
      <img class="notice-unit" src="${unitPortraitUrl(n.type, this.unitStyle, playerColor(this.view!.human), this.unitCultures.get(this.view!.human))}" alt="">
      <div class="combat-notice-copy" aria-live="polite" aria-atomic="true"><h3>${escapeUi(t(`notice.${n.outcome}`, { unit: unitName(n.type) }))}</h3>
      <p>${escapeUi(t('notice.opponent', { name, unit: unitName(n.enemyType) }))}</p>
      ${n.hp !== undefined && n.outcome !== 'lost' ? `<span class="notice-hp">${escapeUi(t('notice.hp', { hp: n.hp }))}</span>` : ''}</div>
      <button type="button" class="ui-button ui-button-icon quiet" data-notice-action="dismiss" aria-label="${escapeUi(t('notice.dismiss'))}">${gameIcon('close')}</button>
      </div><footer><button type="button" class="ui-button" data-notice-action="jump">${gameIcon('compass')}${escapeUi(t('notice.jump'))}</button></footer>`);
  }

  private showMajor(n: MajorNotice): void {
    closeTooltips();
    this.previous = document.activeElement as HTMLElement | null;
    if (n.kind === 'research' && n.tech !== undefined) this.modal.innerHTML = this.researchMarkup(n.tech);
    else this.modal.innerHTML = this.majorMarkup(n);
    this.shownId = n.id;
    this.modal.showModal();
    this.modal.querySelector<HTMLElement>(n.kind === 'research' ? '[data-primary]' : '.ui-footer [data-close]')?.focus();
    this.animate(this.modal.querySelector<HTMLElement>('.event-dialog')!, 'major');
    this.refreshResponseButtons();
  }

  /** Research complete: period image, our text, what it unlocks; decide later, open the tree or pick the next. */
  private researchMarkup(tech: number): string {
    const url = techImageUrl(tech);
    const img = techImage(tech);
    const unlocks = this.h.unlocksOf(tech);
    const next = this.view?.research?.current ?? -1;
    return `<div class="event-dialog event-research ui-dialog">
      ${gameHeader(t('notice.major.research'), techName(tech), 'research').replace('<h2>', '<h2 id="eventmodal-title">')}
      <div class="event-body"><figure class="event-picture">
        ${url ? `<img class="event-tech" src="${escapeUi(url)}" alt="">${img ? `<figcaption>${escapeUi(t('hb.imageCredit', { artist: img.artist, license: img.license }))}</figcaption>` : ''}` : gameIcon('research')}
      </figure><div class="event-message"><p id="eventmodal-message">${escapeUi(techDescription(tech))}</p>
      ${unlocks.length ? `<div class="event-unlocks"><h3>${escapeUi(t('notice.unlocks'))}</h3><p>${unlocks.join('<br>')}</p></div>` : ''}
      <p class="event-offer-hint">${next >= 0 ? t('notice.researchNext', { tech: tipTerm(`tech:${next}`, escapeUi(techName(next))) }) : escapeUi(t('notice.researchChoose'))}</p></div></div>
      <footer class="ui-footer">${next >= 0 ? '<span></span>' : `<button type="button" class="ui-button quiet" data-close>${escapeUi(t('notice.decideLater'))}</button>`}
      <div class="ui-footer-actions"><button type="button" class="ui-button" data-tech-tree>${gameIcon('research')}<span>${escapeUi(t('tech.fullTree'))}</span></button>${next >= 0
        // A goal continues: nothing to decide – just carry on.
        ? `<button type="button" class="ui-button primary" data-close data-primary>${escapeUi(t('notice.continue'))}</button>`
        : `<button type="button" class="ui-button primary" data-tech-choice data-primary>${escapeUi(t('notice.chooseResearch'))}</button>`}</div></footer></div>`;
  }

  private majorMarkup(n: MajorNotice): string {
    const player = this.view!.players.find((p) => p.id === n.player);
    const face = player && this.h.faceOf(player.id);
    const emblem = player?.slot !== undefined ? emblemUrl(player.slot, playerColor(player.id), 160) : undefined;
    const title = t(n.proposal !== undefined ? 'notice.offer' : `notice.major.${n.kind}`);
    return `<div class="event-dialog ui-dialog">
      ${gameHeader(title, player ? displayName(player) : t('ui.diplomacy'), n.kind === 'war' ? 'shield' : n.kind === 'trade' ? 'trade' : 'diplomacy').replace('<h2>', '<h2 id="eventmodal-title">')}
      <div class="event-body"><figure class="event-picture">
        ${face ? `<img class="event-leader" src="${escapeUi(face.url)}" alt=""><figcaption>${escapeUi(face.credit)}</figcaption>` : ''}
        ${emblem ? `<img class="event-emblem${face ? ' with-leader' : ''}" src="${escapeUi(emblem)}" alt="">` : !face ? gameIcon(n.kind === 'war' ? 'shield' : n.kind === 'trade' ? 'trade' : 'diplomacy') : ''}
      </figure><div class="event-message"><p id="eventmodal-message">${escapeUi(this.messageText(n, player))}</p>
      ${n.proposal !== undefined ? `<p class="event-offer-hint">${escapeUi(t('notice.offerHint'))}</p>` : ''}</div></div>
      <footer class="ui-footer">${n.proposal !== undefined ? `<button type="button" class="ui-button quiet" data-close>${escapeUi(t('notice.later'))}</button>` : ''}
      ${n.proposal !== undefined ? `<div class="ui-footer-actions">${this.offerButtons(n.proposal)}</div>` : `<button type="button" class="ui-button primary" data-close>${escapeUi(t('notice.continue'))}</button>`}</footer></div>`;
  }

  /** Decline (an ultimatum: refuse = war), negotiate (counter-proposal, civilizations only), accept. */
  private offerButtons(id: number): string {
    const offer = this.view!.diplomacy.pending.find((p) => p.id === id);
    const civ = offer && this.view!.diplomacy.civs.some((c) => c.id === offer.from);
    const decline = offer?.ultimatum
      ? `<button type="button" class="ui-button danger" data-respond="decline">${escapeUi(t('diploPanel.declineUltimatum'))}</button>`
      : `<button type="button" class="ui-button" data-respond="decline">${escapeUi(t('diploPanel.decline'))}</button>`;
    const negotiate = civ ? `<button type="button" class="ui-button" data-respond="negotiate" title="${escapeUi(t('diploPanel.negotiateTitle'))}">${escapeUi(t('diploPanel.negotiate'))}</button>` : '';
    return `${decline}${negotiate}<button type="button" class="ui-button primary" data-respond="accept">${escapeUi(t('diploPanel.accept'))}</button>`;
  }

  /** Offers arrive as the diplomacy window's fragments ("offers peace.") – put the leader in front, as it does. */
  private messageText(n: MajorNotice, player: PlayerView | undefined): string {
    if (n.proposal === undefined) return say(n.message);
    const name = player ? leaderOfName(player) || displayName(player) : t('diploPanel.someone');
    return t('diploPanel.pendingLine', { name, text: say(n.message) });
  }

  private refreshResponseButtons(): void {
    this.modal.querySelectorAll<HTMLButtonElement>('[data-respond]').forEach((b) => { b.disabled = !this.h.canRespond(); });
  }

  private closeMajor(): void {
    if (!this.modal.open) return;
    this.modal.close();
    this.shownId = null;
    if (this.previous?.isConnected && this.previous.getClientRects().length) this.previous.focus({ preventScroll: true });
    this.previous = null;
  }

  private dismissMajor(): void {
    this.state.major.shift();
    this.closeMajor();
    this.sync();
  }
}
