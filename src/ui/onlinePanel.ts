import { CITY_STATE_COUNTS } from '../sim/rules/cityStates';
import { fmtDate, t } from '../i18n';
import { difficultyName, leaderName, peopleName } from '../i18n/rules';
import { type ChatLine, type GameSummary, type LobbyView, type NewGameOptions, type SeatChoice, type SeatInfo, type SessionInfo, TURN_TIMES } from '../protocol';
import { type Difficulty, DIFFICULTY_NAMES, PERSONAS } from '../sim/rules/leaders';
import { mapSizeName, scriptName } from './hud';
import { MAP_SIZES } from '../sim/mapSizes';
import { slotColor } from '../render/palette';
import { emblemUrl } from '../render/emblems';
import { hexTopoUrl } from '../render/titleBackground';
import { civilizationPicker } from './civilizationPicker';
import { closeTooltips, installTooltips } from './tooltip';
import './online.css';

export interface OnlineHandlers {
  onName(name: string): void;
  onRefresh(): void;
  onCreate(options: NewGameOptions, turnSeconds: number): void;
  onJoin(code: string): void;
  onOpen(gameId: string): void;
  onForget(gameId: string): void;
  onCopySeatLink(gameId: string): void;
  onCopyInvite(gameId: string): void;
  onSeat(choice: SeatChoice): void;
  onSettings(options: NewGameOptions, turnSeconds: number): void;
  onChat(text: string): void;
  onStart(): void;
  onLeave(): void;
  onMenu(): void;
  onResign(): void;
  onHandOver(seat: number): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Turn time ("5 minutes", "24 hours") in the current language. */
export function turnLabel(s: number): string {
  if (s <= 0) return t('online.noTimeLimit');
  if (s < 3600) return t('online.minutes', { n: Math.round(s / 60) });
  if (s < 48 * 3600) return t('online.hours', { n: Math.round(s / 3600) });
  return t('online.days', { n: Math.round(s / 86400) });
}
const TURN_OPTIONS = (): readonly (readonly [number, string])[] => TURN_TIMES.map(([s]) => [s, turnLabel(s)] as const);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const select = (id: string, label: string, entries: readonly (readonly [string | number, string])[], value: string | number, disabled = false) =>
  `<label for="${id}">${esc(label)}<select id="${id}"${disabled ? ' disabled' : ''}>${entries.map(([v, text]) => `<option value="${esc(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
/** Civilization name of a seat choice (custom name, otherwise in the current language). */
const civOf = (c: SeatChoice) => c.peopleName || (c.leader !== undefined && PERSONAS[c.leader] ? peopleName(c.leader) : t('newGame.randomCiv'));

/** Remaining time, readable: "3:12", "5 h", "2 days". */
export function formatLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 48 * 3600) return t('online.leftHours', { n: Math.ceil(s / 3600) });
  return t('online.leftDays', { n: Math.round(s / 86400) });
}

/** Fixed-width hours, minutes, and seconds make a lobby's deletion deadline clear. */
function lobbyExpiryText(expiresAt: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  if (!seconds) return t('online.lobbyExpired');
  const left = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return t('online.lobbyExpiresIn', { left });
}
const lobbyExpiry = (expiresAt: number): string => expiresAt
  ? `<p class="lobby-expiry" data-lobby-expires="${expiresAt}">${esc(lobbyExpiryText(expiresAt))}</p>` : '';

/** Online front door, pre-game meeting room, and running game's player overview. */
export class OnlinePanel {
  private readonly el = document.getElementById('onlinepanel')!;
  private chat: ChatLine[] = [];
  private chatDraft = '';
  private atlasDrawn = false;
  private choosingCivilization = false;
  private expiryTimer: number | null = null;
  private expiryRefreshPending = false;
  private turnSeconds = 24 * 3600;
  options: NewGameOptions = {
    width: 84, height: 52, players: 6, seed: 1, script: 'continents', seaLevel: 'normal',
    climate: 'temperate', difficulty: 'normal', elimination: 'cities', mode: 'online',
  };
  name = '';
  games: GameSummary[] = [];
  lobby: LobbyView | null = null;
  session: SessionInfo | null = null;
  status = '';
  connected = false;
  code = '';

  constructor(private readonly h: OnlineHandlers) {
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('change', (e) => this.onChange(e));
    this.el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'onlinename') this.name = t.value;
      if (t.id === 'onlinecode') this.code = t.value;
      if (t.id === 'lobbychatinput') this.chatDraft = t.value;
    });
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target as HTMLFormElement;
      if (form.id === 'onlinejoin') this.h.onJoin(this.code.trim().toUpperCase());
      if (form.id === 'lobbychatform' && this.chatDraft.trim() && this.connected) {
        this.h.onChat(this.chatDraft.trim());
        this.chatDraft = '';
        (this.el.querySelector('#lobbychatinput') as HTMLInputElement).value = '';
      }
    });
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        if (this.choosingCivilization) { e.preventDefault(); this.closeCivilization(); }
        else if (this.session) this.hide();
      }
      const radio = (e.target as HTMLElement).closest<HTMLButtonElement>('[role="radio"]');
      if (radio && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const items = [...radio.closest('[role="radiogroup"]')!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const at = items.indexOf(radio);
        const next = items[e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + step + items.length) % items.length];
        next?.focus(); next?.click();
      }
      if (e.key !== 'Tab') return;
      const items = [...this.el.querySelectorAll<HTMLElement>('button:not(:disabled), input, select:not(:disabled), summary, a[href]')].filter((x) => x.tabIndex >= 0 && x.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
  }

  get open(): boolean { return !this.el.hidden; }
  show(): void {
    if (!this.atlasDrawn) {
      this.el.style.setProperty('--ui-atlas', `url("${hexTopoUrl(720, 230, 1)}")`);
      this.atlasDrawn = true;
    }
    const wasOpen = this.open;
    this.el.hidden = false;
    this.setBackgroundInert(true);
    this.render();
    if (this.expiryTimer === null) this.expiryTimer = window.setInterval(() => this.updateExpiry(), 1000);
    if (!wasOpen) this.el.querySelector<HTMLElement>('#onlinename, [data-act="invite"], [data-act="resume"]')?.focus();
    this.h.onRefresh();
  }
  hide(): void {
    if (this.expiryTimer !== null) clearInterval(this.expiryTimer);
    this.expiryTimer = null;
    this.expiryRefreshPending = false;
    closeTooltips();
    this.el.hidden = true;
    this.setBackgroundInert(false);
    (document.activeElement as HTMLElement | null)?.blur();
  }
  private setBackgroundInert(inert: boolean): void {
    document.body.classList.toggle('online-open', inert);
    document.querySelectorAll<HTMLElement>('#title, #topbar, #game, #turnpanel, #minimap, #help, #chat')
      .forEach((el) => { el.inert = inert; });
  }
  setStatus(text: string): void {
    this.status = text;
    if (this.open) this.render();
  }
  setChat(lines: ChatLine[]): void { this.chat = lines.slice(-100); this.updateChat(); }
  addChat(line: ChatLine): void { this.chat = [...this.chat, line].slice(-100); this.updateChat(); }
  private updateChat(): void {
    const log = this.el.querySelector('#lobbychatlog');
    if (!log) return;
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    log.innerHTML = this.chatLines();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }

  render(): void {
    if (!this.lobby) this.choosingCivilization = false;
    closeTooltips();
    // Presence and reconnect messages must not discard half-written input.
    const focus = document.activeElement as HTMLInputElement | null;
    const focusId = focus && this.el.contains(focus) ? focus.id : '';
    const focusAct = focus && this.el.contains(focus) ? focus.dataset.act : undefined;
    const focusRadio = focus && this.el.contains(focus) ? ['people', 'ruler', 'color'].find((key) => key in focus.dataset) : undefined;
    const focusValue = focusRadio ? focus?.dataset[focusRadio] : undefined;
    const selection = focus?.tagName === 'INPUT' ? [focus.selectionStart, focus.selectionEnd] : null;
    const scroll = this.el.scrollTop;
    const scrollSelectors = ['.online-content', '.online-host-settings', '.online-games', '.lobby-world', '.lobby-players', '.online-civ-list', '.online-civ-profile'];
    const scrollPositions = scrollSelectors.map((selector) => [selector, this.el.querySelector(selector)?.scrollTop ?? 0] as const);
    const advanced = this.el.querySelector<HTMLDetailsElement>('.world-advanced')?.open;
    const history = this.el.querySelector<HTMLDetailsElement>('.leader-history')?.open;
    this.el.innerHTML = `<div class="online-shell ui-dialog" role="dialog" aria-modal="true" aria-labelledby="online-title">
      <header class="online-header ui-header"><div class="online-heading ui-heading"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><circle cx="12" cy="10" r="4" stroke="currentColor" stroke-width="1.5"/><path d="M4 27v-3a8 8 0 0 1 16 0v3M21 6a4 4 0 0 1 0 8m2 4a7 7 0 0 1 5 7v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><div><h2 id="online-title">${esc(this.choosingCivilization ? t('online.chooseCiv') : this.lobby ? t('online.gameLobby') : this.session ? t('ui.players') : t('title.online'))}</h2><p>${esc(this.choosingCivilization ? t('online.chooseCivSub') : this.lobby ? t('online.lobbySub') : this.session ? t('online.sessionSub') : t('title.onlineDetail'))}</p></div></div>
        <span class="connection ${this.connected ? 'is-connected' : ''}"><i aria-hidden="true"></i>${esc(this.connected ? t('online.connected') : t('online.connecting'))}</span>
        <button type="button" data-act="${this.choosingCivilization ? 'civilization-back' : this.session ? 'resume' : 'menu'}" class="ui-close" aria-label="${esc(this.choosingCivilization ? t('online.backToLobby') : this.session ? t('online.backToGame') : t('online.backToMenu'))}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
      <p class="online-status" role="status" aria-live="polite"${this.status ? '' : ' hidden'}>${esc(this.status)}</p>
      <div class="online-content ${this.choosingCivilization ? 'has-civilization' : this.lobby ? 'has-lobby' : this.session ? 'has-session' : 'has-home'}">${this.lobby ? this.choosingCivilization ? this.renderCivilization(this.lobby) : this.renderLobby(this.lobby) : this.session ? this.renderSession(this.session) : this.renderHome()}</div>
      ${this.renderFooter()}
    </div>`;
    if (advanced) this.el.querySelector('.world-advanced')?.setAttribute('open', '');
    if (history) this.el.querySelector('.leader-history')?.setAttribute('open', '');
    this.el.scrollTop = scroll;
    for (const [selector, top] of scrollPositions) {
      const scroller = this.el.querySelector(selector);
      if (scroller) scroller.scrollTop = top;
    }
    if (focusId || focusAct || focusRadio) {
      const next = (focusId ? document.getElementById(focusId) : this.el.querySelector(focusRadio ? `[data-${focusRadio}="${focusValue}"]` : `[data-act="${focusAct}"]`)) as HTMLInputElement | null;
      next?.focus({ preventScroll: true });
      if (selection && next?.tagName === 'INPUT') next.setSelectionRange(selection[0], selection[1]);
      if (!next) this.el.querySelector<HTMLElement>('[data-act="invite"], #onlinename, [data-act="resume"]')?.focus({ preventScroll: true });
    }
    const log = this.el.querySelector('#lobbychatlog');
    if (log) log.scrollTop = log.scrollHeight;
    this.updateExpiry();
  }

  /** Update only countdown text and availability, preserving drafts, focus, and scroll. */
  private updateExpiry(): void {
    const now = Date.now();
    for (const el of this.el.querySelectorAll<HTMLElement>('[data-lobby-expires]')) {
      const expiresAt = Number(el.dataset.lobbyExpires);
      const expired = expiresAt <= now;
      const text = lobbyExpiryText(expiresAt, now);
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle('is-expired', expired);
      const open = el.closest('li')?.querySelector<HTMLButtonElement>('[data-act="open"]');
      if (open) open.disabled = !this.connected || expired;
    }
    if (this.lobby) {
      const start = this.el.querySelector<HTMLButtonElement>('[data-act="start"]');
      if (start) start.disabled = !this.connected || this.lobby.expiresAt <= now;
    }
    const expiredListed = this.games.some((g) => g.status === 'lobby' && g.expiresAt && g.expiresAt <= now);
    if (!expiredListed) this.expiryRefreshPending = false;
    else if (this.open && !this.expiryRefreshPending) {
      this.expiryRefreshPending = true;
      this.h.onRefresh();
    }
  }

  private renderHome(): string {
    return `<div class="online-intro"><label class="online-identity" for="onlinename">${esc(t('online.playerName'))}<input id="onlinename" value="${esc(this.name)}" maxlength="24" autocomplete="nickname" placeholder="${esc(t('online.namePlaceholder'))}" /></label><p>${t('online.noAccountHtml')}</p></div>
      <div class="online-home-grid"><section class="online-host"><div class="online-host-settings"><div class="section-heading"><h2>${esc(t('online.hostTitle'))}</h2><span>${esc(t('online.hostSub'))}</span></div>
        ${this.worldSettings(this.options, false)}</div>
        <div class="host-launch"><button type="button" data-act="create" class="primary"${this.connected ? '' : ' disabled'}>${esc(t('online.createLobby'))}</button><p>${t('online.createHintHtml')}</p></div></section>
      <div class="online-home-side"><section class="online-join${this.code ? ' invited' : ''}"><h2>${esc(this.code ? t('online.invited') : t('online.joinFriends'))}</h2><p>${esc(t('online.joinHint'))}</p>
        <form id="onlinejoin"><label class="visually-hidden" for="onlinecode">${esc(t('online.gameCode'))}</label><input id="onlinecode" placeholder="ABCD2345" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(this.code)}" /><button type="submit" class="primary"${this.connected ? '' : ' disabled'}>${esc(t('online.joinLobby'))}</button></form></section>
      <section class="online-games"><div class="section-heading"><h2>${esc(t('online.myGames'))}</h2><button type="button" data-act="refresh" class="quiet">${esc(t('online.refresh'))}</button></div>
        ${this.games.length ? `<ul class="games">${this.games.map((g) => this.gameEntry(g)).join('')}</ul>`
          : `<div class="games-empty"><span aria-hidden="true">⚑</span><h3>${esc(t('online.noGamesTitle'))}</h3><p>${esc(t('online.noGamesText'))}</p></div>`}
      </section></div></div>`;
  }

  private renderFooter(): string {
    const lobby = this.lobby;
    if (lobby && this.choosingCivilization) return `<footer class="online-footer civilization-footer ui-footer"><span>${esc(t('online.choicesApply'))}</span><div class="ui-footer-actions"><button type="button" data-act="civilization-back" class="primary">${esc(t('online.selectCivilization'))}</button></div></footer>`;
    if (lobby) {
      const ai = Math.max(0, lobby.options.players - lobby.seats.length);
      return `<footer class="online-footer ui-footer"><span>${esc(t('online.tableSummary', { humans: lobby.seats.length, ai }))}</span><div class="ui-footer-actions"><button type="button" data-act="leave">${esc(t('online.leaveLobby'))}</button>${lobby.creator ? `<button type="button" data-act="start" class="primary"${this.connected ? '' : ' disabled'}>${esc(t('newGame.start'))}</button>` : `<span class="waiting-host">${esc(t('online.waitingHost'))}</span>`}</div></footer>`;
    }
    return `<footer class="online-footer ui-footer"><a class="online-brand game-wordmark" href="#" data-act="menu" aria-label="${esc(t('online.brandAria'))}"><span class="brand-initials">IV</span><span class="brand-number">4</span>ever</a><span>${esc(t('online.autoSave'))}</span><div class="ui-footer-actions"><button type="button" data-act="${this.session ? 'resume' : 'menu'}"${this.session ? ' class="primary"' : ''}>${esc(this.session ? t('online.backToGame') : t('ui.mainMenuShort'))}</button></div></footer>`;
  }

  private gameEntry(g: GameSummary): string {
    const state = g.status === 'lobby' ? t('online.inLobby') : g.status === 'finished' ? t('online.finished') : t('hud.turn', { turn: g.turn });
    const running = `${state} · ${g.yourTurn ? t('online.readyForOrders') : g.waitingFor.length ? t('online.waitingForNames', { names: g.waitingFor.join(', ') }) : t('online.waitingForOthers')}${g.deadline ? ` · ${t('online.timeLeft', { left: formatLeft(g.deadline - Date.now()) })}` : ''}`;
    return `<li><div class="game-entry-heading"><b>${esc(g.gameId)}</b><span class="game-state${g.yourTurn ? ' your-turn' : ''}">${esc(g.yourTurn ? t('online.yourTurn') : state)}</span></div>
      <p>${esc(g.players.join(', '))}</p><small>${esc(g.status === 'running' ? running : g.status === 'lobby' ? t('online.lobbyEntryHint') : t('online.finishedHint'))}</small>
      ${g.status === 'lobby' ? lobbyExpiry(g.expiresAt) : ''}
      <div class="game-entry-actions"><button type="button" data-act="open" data-game="${esc(g.gameId)}">${esc(g.status === 'lobby' ? t('online.enterLobby') : t('online.openGame'))}</button>
        <button type="button" data-act="seatlink" data-game="${esc(g.gameId)}" class="quiet" title="${esc(t('online.seatLinkTitle'))}">${esc(t('online.seatLink'))}</button>
        <button type="button" data-act="forget" data-game="${esc(g.gameId)}" class="quiet" aria-label="${esc(t('online.removeGameAria', { code: g.gameId }))}">${esc(t('online.remove'))}</button></div></li>`;
  }

  private worldSettings(o: NewGameOptions, inLobby: boolean): string {
    const size = MAP_SIZES.find((s) => s.width === o.width && s.height === o.height) ?? MAP_SIZES[2];
    const readonly = inLobby && !this.lobby?.creator;
    const disabled = readonly || (inLobby && !this.connected);
    const seats = inLobby ? this.lobby?.seats.length ?? 1 : 1;
    const levels: [string, string][] = [['low', t('online.low')], ['normal', t('online.normal')], ['high', t('online.high')]];
    return `<div class="world-preview" aria-hidden="true"><div class="world-topography"></div><span>${esc(t('online.worldOfSize', { size: mapSizeName(size.key) }))}</span><small>${esc(t('online.hexes', { w: o.width, h: o.height }))}</small></div>
      <div class="world-fields">
      ${select('onlinesize', t('newGame.size'), MAP_SIZES.filter((s) => s.players >= seats).map((s) => [s.key, t('newGame.sizeOption', { name: mapSizeName(s.key), n: s.players })]), size.key, disabled)}
      ${select('onlinescript', t('newGame.script'), (['continents', 'pangaea', 'archipelago'] as const).map((s) => [s, scriptName(s)]), o.script, disabled)}
      ${select('onlineturn', t('online.turnTime'), TURN_OPTIONS(), inLobby ? this.lobby!.turnSeconds : this.turnSeconds, disabled)}
      </div><details class="world-advanced"><summary>${esc(t('online.rules'))}</summary><div class="world-fields">
      ${select('onlinesea', t('newGame.sea'), levels, o.seaLevel, disabled)}
      ${select('onlineclimate', t('newGame.climate'), [['cool', t('online.cool')], ['temperate', t('online.temperate')], ['warm', t('online.warm')]], o.climate, disabled)}
      ${select('onlineresources', t('newGame.resources'), levels, o.resources ?? 'normal', disabled)}
      ${select('onlinedifficulty', t('newGame.difficulty'), (Object.keys(DIFFICULTY_NAMES) as Difficulty[]).map((d) => [d, difficultyName(d)]), o.difficulty, disabled)}
      ${select('onlineelimination', t('online.eliminatedWhen'), [['cities', t('online.elimCities')], ['units', t('online.elimUnits')]], o.elimination ?? 'cities', disabled)}
      ${select('onlinecitystates', t('newGame.cityStates'), [['0', t('online.cityStatesOff')], ...CITY_STATE_COUNTS.map((n) => [String(n), String(n)] as [string, string])], String(o.cityStates ?? 0), disabled)}
      </div></details>${readonly ? `<p class="hint">${esc(t('online.hostChooses'))}</p>` : ''}`;
  }

  private seatRow(x: SeatInfo, seat: number, running = false, creator = false): string {
    const p = x.choice.leader === undefined ? undefined : PERSONAS[x.choice.leader];
    const color = x.choice.color ?? x.choice.leader;
    const badge = p ? `<img src="${emblemUrl(x.choice.leader!, slotColor(color!))}" alt="" />` : '<span aria-hidden="true">?</span>';
    return `<li class="${x.seat === seat ? 'own-seat' : ''}"><div class="seat-emblem"${color !== undefined ? ` style="--seat-color:${hex(slotColor(color))}"` : ''}>${badge}</div>
      <div class="seat-name"><strong>${esc(x.name)}${x.seat === seat ? ` <small>${esc(t('ui.you'))}</small>` : ''}${x.seat === 0 ? ` <small>${esc(t('online.host'))}</small>` : ''}</strong><span>${esc(civOf(x.choice))}${p && x.choice.ruler !== undefined && p.leaders[x.choice.ruler] ? ` · ${esc(leaderName(x.choice.leader!, x.choice.ruler))}` : ''}</span></div>
      <span class="seat-presence ${x.connected ? 'present' : ''}"><i aria-hidden="true"></i>${esc(running ? x.ai ? t('online.aiControl') : x.ended ? t('online.turnEnded') : x.connected ? t('online.playing') : t('online.away') : x.connected ? t('online.inLobbyPresence') : t('online.away'))}</span>
      ${running && creator && !x.connected && !x.ai && x.seat !== seat ? `<button type="button" data-act="handover" data-seat="${x.seat}" class="quiet">${esc(t('online.letAiPlay'))}</button>` : ''}</li>`;
  }

  private renderLobby(l: LobbyView): string {
    const choice = l.seats.find((x) => x.seat === l.seat)?.choice ?? {};
    const persona = choice.leader === undefined ? undefined : PERSONAS[choice.leader];
    const ruler = choice.ruler === undefined || !persona?.leaders[choice.ruler] ? undefined : leaderName(choice.leader!, choice.ruler);
    const ai = Math.max(0, l.options.players - l.seats.length);
    return `<div class="room-heading"><div><h3>${esc(t('online.inviteTitle'))}</h3><p>${esc(t('online.inviteSub'))}</p>${lobbyExpiry(l.expiresAt)}</div><div class="room-invite"><span>${esc(t('online.lobbyCode'))}</span><h2>${esc(t('online.lobbyLabel'))} · <b>${esc(l.gameId)}</b></h2><button type="button" data-act="invite" data-game="${esc(l.gameId)}">${esc(t('online.copyInvite'))}</button></div></div>
      <div class="lobby-grid"><section class="lobby-world"><div class="section-heading"><h2>${esc(t('newGame.world'))}</h2><span>${esc(l.creator ? t('online.hostControls') : t('online.gameSetup'))}</span></div>${this.worldSettings(l.options, true)}</section>
      <section class="lobby-players"><div class="section-heading"><h2>${esc(t('online.atTable'))}</h2><span>${esc(t('online.playersOf', { n: l.seats.length, max: l.options.players }))}</span></div>
        <ol class="seats">${l.seats.map((x) => this.seatRow(x, l.seat)).join('')}</ol>
        ${ai ? `<div class="open-seats"><span aria-hidden="true">＋</span><p><strong>${esc(t('online.openSeats', { n: ai }))}</strong><br />${esc(t('online.openSeatsHint'))}</p></div>` : `<p class="table-full">${esc(t('online.tableFull'))}</p>`}
        <div class="your-civilization"><h3>${esc(t('newGame.civsTitle'))}</h3><div class="civilization-summary">
          ${persona ? `<img class="emblem" alt="" src="${emblemUrl(choice.leader!, slotColor(choice.color ?? choice.leader!))}">` : '<span class="random-crest" aria-hidden="true">?</span>'}
          <div><strong>${esc(civOf(choice))}</strong><span>${esc(choice.leaderName || ruler || (persona ? t('online.randomLeader') : t('online.newBeginning')))}</span></div></div>
          <p class="hint">${esc(persona ? t('online.discoverHint') : t('online.exploreHint'))}</p>
          <button type="button" data-act="civilization"${this.connected ? '' : ' disabled'}>${esc(persona ? t('online.changeCiv') : t('online.chooseCivButton'))} <span aria-hidden="true">→</span></button></div>
        ${l.creator ? '' : `<p class="hint">${esc(t('online.enterTogether'))}</p>`}</section>
      <section class="lobby-chat"><div class="section-heading"><h2>${esc(t('online.lobbyChat'))}</h2><span>${esc(t('online.here', { n: l.seats.filter((x) => x.connected).length }))}</span></div><p class="hint">${esc(t('online.chatHint'))}</p>
        <ol id="lobbychatlog" aria-live="polite" aria-label="${esc(t('online.lobbyMessages'))}">${this.chatLines()}</ol>
        <form id="lobbychatform"><label class="visually-hidden" for="lobbychatinput">${esc(t('online.lobbyMessage'))}</label><input id="lobbychatinput" maxlength="300" autocomplete="off" placeholder="${esc(t('online.sayHello'))}" value="${esc(this.chatDraft)}" /><button type="submit"${this.connected ? '' : ' disabled'}>${esc(t('ui.send'))}</button></form>
      </section></div>`;
  }

  private chatLines(): string {
    return this.chat.length ? this.chat.map((l) => `<li><div><b>${esc(l.name)}</b><time>${esc(fmtDate(l.at, { hour: '2-digit', minute: '2-digit' }))}</time></div><p>${esc(l.text)}</p></li>`).join('')
      : '<li class="chat-empty"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M6 5h20a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H14l-8 5v-5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 12h12m-12 5h8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg><p>' + t('online.chatEmptyHtml') + '</p></li>';
  }

  private renderCivilization(l: LobbyView): string {
    const choice = l.seats.find((x) => x.seat === l.seat)?.choice ?? {};
    const others = l.seats.filter((x) => x.seat !== l.seat);
    const view = civilizationPicker(choice.leader ?? -1, choice.ruler ?? -1, choice.color ?? -1, !this.connected,
      new Set(others.map((x) => x.choice.leader)), new Set(others.map((x) => x.choice.color)));
    return `<div class="online-civ-picker civ-picker"><aside class="online-civ-sidebar"><div class="section-heading"><h2>${esc(t('online.civilizations'))}</h2><span>${esc(t('online.beginnings', { n: PERSONAS.length }))}</span></div><div class="people-list online-civ-list" role="radiogroup" aria-label="${esc(t('newGame.civilization'))}">${view.list}</div></aside>
      <section class="online-civ-profile" aria-label="${esc(t('newGame.profileAria'))}"><div class="people-detail" aria-live="polite"><div class="people-head">${view.head}</div><p class="people-info">${view.info}</p>
        <div class="leader-pick" role="radiogroup" aria-label="${esc(t('newGame.leader'))}"${choice.leader === undefined ? ' hidden' : ''}>${view.leaders}</div><div class="leader-bio"${view.bio ? '' : ' hidden'}>${view.bio}</div></div>
        <div class="online-civ-banner"><h3>${esc(t('newGame.personalize'))}</h3><p class="hint">${esc(t('online.bannerHint'))}</p><div class="color-pick" role="radiogroup" aria-label="${esc(t('newGame.color'))}">${view.colors}</div><p class="hint">${esc(t('online.claimedHint'))}</p></div></section></div>`;
  }

  private closeCivilization(): void {
    this.choosingCivilization = false;
    this.render();
    this.el.querySelector<HTMLElement>('[data-act="civilization"]')?.focus();
  }

  private pickCivilization(button: HTMLButtonElement): void {
    if (!this.lobby || !this.connected || button.disabled) return;
    const choice: SeatChoice = { ...this.lobby.seats.find((x) => x.seat === this.lobby!.seat)?.choice };
    if (button.dataset.people !== undefined) {
      const leader = Number(button.dataset.people);
      if (leader === (choice.leader ?? -1)) return;
      choice.leader = leader < 0 ? undefined : leader;
      choice.ruler = leader < 0 ? undefined : 0;
    }
    if (button.dataset.ruler !== undefined) {
      const ruler = Number(button.dataset.ruler);
      choice.ruler = ruler < 0 ? undefined : ruler;
    }
    if (button.dataset.color !== undefined) {
      const color = Number(button.dataset.color);
      choice.color = color < 0 ? undefined : color;
    }
    this.h.onSeat(choice);
  }

  private renderSession(s: SessionInfo): string {
    return `<div class="room-heading"><div><h3>${esc(t('title.gameCode', { code: s.gameId }))}</h3><p>${esc(t('online.perTurn', { time: turnLabel(s.turnSeconds) }))}${s.deadline ? ` · ${esc(t('online.timeLeft', { left: formatLeft(s.deadline - Date.now()) }))}` : ''}</p></div></div>
      <section class="session-players"><div class="section-heading"><h2>${esc(t('ui.players'))}</h2><span>${esc(t('online.connectedCount', { n: s.seats.filter((x) => x.connected).length }))}</span></div><ol class="seats">${s.seats.map((x) => this.seatRow(x, s.seat, true, s.creator)).join('')}</ol>
        <div class="session-actions"><div><button type="button" data-act="seatlink" data-game="${esc(s.gameId)}">${esc(t('online.copySeatLink'))}</button><p class="hint">${esc(t('online.seatLinkHint'))}</p></div><button type="button" data-act="leave">${esc(t('online.returnHome'))}</button><button type="button" data-act="resign" class="danger">${esc(t('confirm.resignOk'))}</button></div>
        <p class="hint">${esc(t('online.resignHint'))}</p></section>`;
  }

  private onClick(e: Event): void {
    const radio = (e.target as HTMLElement).closest<HTMLButtonElement>('.civ-picker button[role="radio"]');
    if (radio) { this.pickCivilization(radio); return; }
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn) return;
    e.preventDefault();
    const game = btn.dataset.game ?? '';
    switch (btn.dataset.act) {
      case 'civilization':
        this.choosingCivilization = true;
        installTooltips();
        this.render();
        this.el.querySelector<HTMLElement>('.people-list [aria-checked="true"]')?.focus();
        break;
      case 'civilization-back': this.closeCivilization(); break;
      case 'menu': this.hide(); this.h.onMenu(); break;
      case 'resume': this.hide(); break;
      case 'refresh': this.h.onRefresh(); break;
      case 'create': this.h.onName(this.name.trim()); this.h.onCreate(this.options, this.turnSeconds); break;
      case 'open': this.h.onOpen(game); break;
      case 'forget': this.h.onForget(game); break;
      case 'seatlink': this.h.onCopySeatLink(game); break;
      case 'invite': this.h.onCopyInvite(game); break;
      case 'start': this.h.onStart(); break;
      case 'leave': this.h.onLeave(); break;
      case 'resign': this.h.onResign(); break;
      case 'handover': this.h.onHandOver(Number(btn.dataset.seat)); break;
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.id === 'onlinename') { this.name = t.value.trim(); this.h.onName(this.name); }
    if (!['onlinesize', 'onlinescript', 'onlineturn', 'onlinesea', 'onlineclimate', 'onlineresources', 'onlinedifficulty', 'onlineelimination', 'onlinecitystates'].includes(t.id)) return;
    const val = (id: string) => (this.el.querySelector(`#${id}`) as HTMLSelectElement).value;
    const size = MAP_SIZES.find((s) => s.key === val('onlinesize'))!;
    const options: NewGameOptions = { ...(this.lobby?.options ?? this.options), width: size.width, height: size.height,
      players: t.id === 'onlinesize' ? size.players : (this.lobby?.options ?? this.options).players,
      script: val('onlinescript') as NewGameOptions['script'], seaLevel: val('onlinesea') as NewGameOptions['seaLevel'],
      climate: val('onlineclimate') as NewGameOptions['climate'], difficulty: val('onlinedifficulty') as NewGameOptions['difficulty'],
      resources: val('onlineresources') as NewGameOptions['resources'],
      elimination: val('onlineelimination') as NewGameOptions['elimination'], mode: 'online' };
    const cityStates = Number(val('onlinecitystates'));
    if (cityStates > 0) options.cityStates = cityStates;
    else delete options.cityStates;
    const turnSeconds = Number(val('onlineturn'));
    if (this.lobby) this.h.onSettings(options, turnSeconds);
    else { this.options = options; this.turnSeconds = turnSeconds; this.render(); }
  }
}
