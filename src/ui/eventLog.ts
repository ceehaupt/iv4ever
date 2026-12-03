import { t } from '../i18n';
import { say } from '../i18n/say';
import type { HistoryEvent } from '../sim/city';
import type { Settings } from './settings';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, replaceWindowContents } from './gameChrome';
import { closeTooltips } from './tooltip';
import './eventLog.css';

const PAGE = 80;

/** Searchable chronicle of the recipient's authoritative, saved event history. */
export class EventLog {
  private readonly el = document.createElement('dialog');
  private history: HistoryEvent[] = [];
  private shown = PAGE;
  private query = '';
  private previous: HTMLElement | null = null;
  private animations: Settings['animations'] = 'normal';

  constructor(onLocate: (tile: number) => void) {
    this.el.id = 'eventlog';
    this.el.className = 'ui-screen';
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-labelledby', 'eventlog-title');
    document.body.append(this.el);
    bindWindowFocus(this.el);
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      // Search fields consume Escape in Chromium; closing must still work from the search input.
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); }
    });
    this.el.addEventListener('cancel', (e) => { e.preventDefault(); this.hide(); });
    this.el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-close]')) this.hide();
      else if (target.closest('[data-older]')) { this.shown += PAGE; this.render(); }
      else {
        const button = target.closest<HTMLElement>('[data-history-tile]');
        if (button) { this.hide(); onLocate(Number(button.dataset.historyTile)); }
      }
    });
    this.el.addEventListener('input', (e) => {
      if (!(e.target instanceof HTMLInputElement)) return;
      this.query = e.target.value;
      this.shown = PAGE;
      // Keep the search input itself intact while rebuilding only the results.
      this.renderEntries();
    });
  }

  get open(): boolean { return this.el.open; }
  applySettings(s: Pick<Settings, 'animations'>): void {
    this.animations = s.animations;
    if (s.animations === 'off') this.el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  }

  update(history: HistoryEvent[]): void {
    const changed = this.history.length !== history.length;
    this.history = history;
    if (this.open && changed) this.renderEntries();
  }

  show(): void {
    if (this.open) return;
    closeTooltips();
    this.previous = document.activeElement as HTMLElement | null;
    this.shown = PAGE;
    this.query = '';
    this.render();
    this.el.showModal();
    this.el.querySelector<HTMLElement>('.ui-close')?.focus();
    if (this.animations !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.el.querySelector('.event-log-dialog')!.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'scale(1)' }], {
        duration: this.animations === 'fast' ? 140 : 280, easing: 'ease-out',
      });
    }
  }

  hide(): void {
    if (!this.open) return;
    this.el.close();
    if (this.previous?.isConnected && this.previous.getClientRects().length) this.previous.focus({ preventScroll: true });
    this.previous = null;
  }

  reset(): void { this.hide(); this.history = []; }

  private render(): void {
    replaceWindowContents(this.el, `<div class="event-log-dialog ui-dialog">
      ${gameHeader(t('eventLog.title'), t('eventLog.subtitle'), 'history').replace('<h2>', '<h2 id="eventlog-title">')}
      <label class="event-log-search">${escapeUi(t('eventLog.search'))}<input type="search" data-history-search value="${escapeUi(this.query)}"></label>
      <div class="window-content"><div data-history-entries></div></div>
      <footer class="ui-footer"><span data-history-count></span><button type="button" class="ui-button primary" data-close>${escapeUi(t('diploPanel.back'))}</button></footer></div>`);
    this.renderEntries();
  }

  private renderEntries(): void {
    const query = this.query.trim().toLocaleLowerCase();
    const entries = this.history.map((event) => ({ event, text: say(event.msg) }))
      .filter(({ text }) => !query || text.toLocaleLowerCase().includes(query));
    const visible = entries.slice(-this.shown).reverse();
    const container = this.el.querySelector<HTMLElement>('[data-history-entries]')!;
    const groups: string[] = [];
    let turn = -1;
    for (const { event, text } of visible) {
      if (turn !== event.turn) {
        if (turn >= 0) groups.push('</ol></section>');
        turn = event.turn;
        groups.push(`<section class="event-log-turn"><h3>${escapeUi(t('eventLog.turn', { turn }))}</h3><ol>`);
      }
      groups.push(`<li><p>${escapeUi(text)}</p>${event.tile >= 0 ? `<button type="button" class="ui-button ui-button-icon quiet" data-history-tile="${event.tile}" aria-label="${escapeUi(t('notice.jump'))}" title="${escapeUi(t('notice.jump'))}">${gameIcon('compass')}</button>` : ''}</li>`);
    }
    if (turn >= 0) groups.push('</ol></section>');
    if (!visible.length) groups.push(`<p class="event-log-empty">${escapeUi(t(query ? 'eventLog.noMatches' : 'eventLog.empty'))}</p>`);
    if (entries.length > visible.length) groups.push(`<button type="button" class="ui-button" data-older>${escapeUi(t('eventLog.older'))}</button>`);
    replaceWindowContents(container, groups.join(''));
    this.el.querySelector('[data-history-count]')!.textContent = t('eventLog.count', { n: this.history.length });
  }
}
