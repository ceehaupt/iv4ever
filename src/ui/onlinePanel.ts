import { type ChatLine, type GameSummary, type LobbyView, type NewGameOptions, type SeatChoice, type SeatInfo, type SessionInfo, TURN_TIMES } from '../protocol';
import { DIFFICULTY_NAMES, PERSONAS } from '../sim/rules/leaders';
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

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const turnLabel = (s: number) => TURN_TIMES.find(([v]) => v === s)?.[1] ?? `${s} s`;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const select = (id: string, label: string, entries: readonly (readonly [string | number, string])[], value: string | number, disabled = false) =>
  `<label for="${id}">${label}<select id="${id}"${disabled ? ' disabled' : ''}>${entries.map(([v, t]) => `<option value="${esc(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

/** Remaining time, readable: "3:12", "5 h", "2 days". */
export function formatLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 48 * 3600) return `${Math.ceil(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

/** Online front door, pre-game meeting room, and running game's player overview. */
export class OnlinePanel {
  private readonly el = document.getElementById('onlinepanel')!;
  private chat: ChatLine[] = [];
  private chatDraft = '';
  private atlasDrawn = false;
  private choosingCivilization = false;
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
    if (!wasOpen) this.el.querySelector<HTMLElement>('#onlinename, [data-act="invite"], [data-act="resume"]')?.focus();
    this.h.onRefresh();
  }
  hide(): void {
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
      <header class="online-header ui-header"><div class="online-heading ui-heading"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><circle cx="12" cy="10" r="4" stroke="currentColor" stroke-width="1.5"/><path d="M4 27v-3a8 8 0 0 1 16 0v3M21 6a4 4 0 0 1 0 8m2 4a7 7 0 0 1 5 7v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><div><h2 id="online-title">${this.choosingCivilization ? 'Choose your civilization' : this.lobby ? 'Game lobby' : this.session ? 'Players' : 'Online lobby'}</h2><p>${this.choosingCivilization ? 'Choose your people. Write their next chapter.' : this.lobby ? 'Meet your players. Make your plans.' : this.session ? 'Your fellow civilizations.' : 'Gather your players. Build a world together.'}</p></div></div>
        <span class="connection ${this.connected ? 'is-connected' : ''}"><i aria-hidden="true"></i>${this.connected ? 'Connected to server' : 'Connecting to server…'}</span>
        <button type="button" data-act="${this.choosingCivilization ? 'civilization-back' : this.session ? 'resume' : 'menu'}" class="ui-close" aria-label="${this.choosingCivilization ? 'Back to lobby' : this.session ? 'Back to game' : 'Back to main menu'}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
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
  }

  private renderHome(): string {
    return `<div class="online-intro"><label class="online-identity" for="onlinename">Your player name<input id="onlinename" value="${esc(this.name)}" maxlength="24" autocomplete="nickname" placeholder="What should we call you?" /></label><p>No account needed.<br />Your seats stay in this browser.</p></div>
      <div class="online-home-grid"><section class="online-host"><div class="online-host-settings"><div class="section-heading"><h2>Host a new world</h2><span>You set the stage</span></div>
        ${this.worldSettings(this.options, false)}</div>
        <div class="host-launch"><button type="button" data-act="create" class="primary"${this.connected ? '' : ' disabled'}>Create lobby</button><p>Invite friends before starting.<br />Unclaimed civilizations are played by the AI.</p></div></section>
      <div class="online-home-side"><section class="online-join${this.code ? ' invited' : ''}"><h2>${this.code ? 'You’re invited' : 'Join your friends'}</h2><p>Have an invite? Enter the 8-character lobby code.</p>
        <form id="onlinejoin"><label class="visually-hidden" for="onlinecode">Game code</label><input id="onlinecode" placeholder="ABCD2345" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(this.code)}" /><button type="submit" class="primary"${this.connected ? '' : ' disabled'}>Join lobby</button></form></section>
      <section class="online-games"><div class="section-heading"><h2>My games</h2><button type="button" data-act="refresh" class="quiet">Refresh</button></div>
        ${this.games.length ? `<ul class="games">${this.games.map((g) => this.gameEntry(g)).join('')}</ul>`
          : '<div class="games-empty"><span aria-hidden="true">⚑</span><h3>Your next chapter awaits</h3><p>Create a lobby or join a friend. Your games will be waiting here when you return.</p></div>'}
      </section></div></div>`;
  }

  private renderFooter(): string {
    const lobby = this.lobby;
    if (lobby && this.choosingCivilization) return `<footer class="online-footer civilization-footer ui-footer"><span>Your choices apply immediately to your seat.</span><div class="ui-footer-actions"><button type="button" data-act="civilization-back" class="primary">Back to lobby</button></div></footer>`;
    if (lobby) {
      const ai = Math.max(0, lobby.options.players - lobby.seats.length);
      return `<footer class="online-footer ui-footer"><span>${lobby.seats.length} human ${lobby.seats.length === 1 ? 'player' : 'players'}${ai ? ` + ${ai} AI civilizations` : ''}. Everyone enters the world together.</span><div class="ui-footer-actions"><button type="button" data-act="leave">Leave lobby</button>${lobby.creator ? `<button type="button" data-act="start" class="primary"${this.connected ? '' : ' disabled'}>Start game</button>` : '<span class="waiting-host">Waiting for the host to start</span>'}</div></footer>`;
    }
    return `<footer class="online-footer ui-footer"><a class="online-brand game-wordmark" href="#" data-act="menu" aria-label="IV4ever main menu"><span class="brand-initials">IV</span><span class="brand-number">4</span>ever</a><span>Games save automatically on the server.</span><div class="ui-footer-actions"><button type="button" data-act="${this.session ? 'resume' : 'menu'}"${this.session ? ' class="primary"' : ''}>${this.session ? 'Back to game' : 'Main menu'}</button></div></footer>`;
  }

  private gameEntry(g: GameSummary): string {
    const state = g.status === 'lobby' ? 'In the lobby' : g.status === 'finished' ? 'Finished' : `Turn ${g.turn}`;
    return `<li><div class="game-entry-heading"><b>${esc(g.gameId)}</b><span class="game-state${g.yourTurn ? ' your-turn' : ''}">${g.yourTurn ? 'Your turn' : state}</span></div>
      <p>${esc(g.players.join(', '))}</p><small>${g.status === 'running' ? `${state} · ${g.yourTurn ? 'Ready for your orders' : `Waiting for ${esc(g.waitingFor.join(', ') || 'other players')}`}${g.deadline ? ` · ${formatLeft(g.deadline - Date.now())} left` : ''}` : g.status === 'lobby' ? 'Choose a civilization and meet your players' : 'This world’s history is complete'}</small>
      <div class="game-entry-actions"><button type="button" data-act="open" data-game="${esc(g.gameId)}">${g.status === 'lobby' ? 'Enter lobby' : 'Open game'}</button>
        <button type="button" data-act="seatlink" data-game="${esc(g.gameId)}" class="quiet" title="Private link to your seat on another device">Seat link</button>
        <button type="button" data-act="forget" data-game="${esc(g.gameId)}" class="quiet" aria-label="Remove game ${esc(g.gameId)}">Remove</button></div></li>`;
  }

  private worldSettings(o: NewGameOptions, inLobby: boolean): string {
    const size = MAP_SIZES.find((s) => s.width === o.width && s.height === o.height) ?? MAP_SIZES[2];
    const readonly = inLobby && !this.lobby?.creator;
    const disabled = readonly || (inLobby && !this.connected);
    const seats = inLobby ? this.lobby?.seats.length ?? 1 : 1;
    return `<div class="world-preview" aria-hidden="true"><div class="world-topography"></div><span>${esc(size.name)} world</span><small>${o.width} × ${o.height} hexes</small></div>
      <div class="world-fields">
      ${select('onlinesize', 'World size', MAP_SIZES.filter((s) => s.players >= seats).map((s) => [s.key, `${s.name} · ${s.players} civilizations`]), size.key, disabled)}
      ${select('onlinescript', 'Land & sea', [['continents', 'Continents'], ['pangaea', 'Pangaea'], ['archipelago', 'Archipelago']], o.script, disabled)}
      ${select('onlineturn', 'Time per turn', TURN_TIMES, inLobby ? this.lobby!.turnSeconds : this.turnSeconds, disabled)}
      </div><details class="world-advanced"><summary>World & game rules</summary><div class="world-fields">
      ${select('onlinesea', 'Sea level', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], o.seaLevel, disabled)}
      ${select('onlineclimate', 'Climate', [['cool', 'Cool'], ['temperate', 'Temperate'], ['warm', 'Warm']], o.climate, disabled)}
      ${select('onlineresources', 'Resources', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], o.resources ?? 'normal', disabled)}
      ${select('onlinedifficulty', 'AI difficulty', Object.entries(DIFFICULTY_NAMES), o.difficulty, disabled)}
      ${select('onlineelimination', 'Eliminated when', [['cities', 'No cities remain'], ['units', 'No cities or units remain']], o.elimination ?? 'cities', disabled)}
      </div></details>${readonly ? '<p class="hint">The host chooses the world and turn time.</p>' : ''}`;
  }

  private seatRow(x: SeatInfo, seat: number, running = false, creator = false): string {
    const p = x.choice.leader === undefined ? undefined : PERSONAS[x.choice.leader];
    const color = x.choice.color ?? x.choice.leader;
    const badge = p ? `<img src="${emblemUrl(x.choice.leader!, slotColor(color!))}" alt="" />` : '<span aria-hidden="true">?</span>';
    return `<li class="${x.seat === seat ? 'own-seat' : ''}"><div class="seat-emblem"${color !== undefined ? ` style="--seat-color:${hex(slotColor(color))}"` : ''}>${badge}</div>
      <div class="seat-name"><strong>${esc(x.name)}${x.seat === seat ? ' <small>You</small>' : ''}${x.seat === 0 ? ' <small>Host</small>' : ''}</strong><span>${esc(x.choice.peopleName || p?.people || 'Random civilization')}${p && x.choice.ruler !== undefined ? ` · ${esc(p.leaders[x.choice.ruler]?.name ?? '')}` : ''}</span></div>
      <span class="seat-presence ${x.connected ? 'present' : ''}"><i aria-hidden="true"></i>${running ? x.ai ? 'AI control' : x.ended ? 'Turn ended' : x.connected ? 'Playing' : 'Away' : x.connected ? 'In lobby' : 'Away'}</span>
      ${running && creator && !x.connected && !x.ai && x.seat !== seat ? `<button type="button" data-act="handover" data-seat="${x.seat}" class="quiet">Let AI play</button>` : ''}</li>`;
  }

  private renderLobby(l: LobbyView): string {
    const choice = l.seats.find((x) => x.seat === l.seat)?.choice ?? {};
    const persona = choice.leader === undefined ? undefined : PERSONAS[choice.leader];
    const ruler = choice.ruler === undefined ? undefined : persona?.leaders[choice.ruler];
    const ai = Math.max(0, l.options.players - l.seats.length);
    return `<div class="room-heading"><div><h3>Invite your players</h3><p>Share the lobby code or send an invite link.</p></div><div class="room-invite"><span>Lobby code</span><h2>Lobby · <b>${esc(l.gameId)}</b></h2><button type="button" data-act="invite" data-game="${esc(l.gameId)}">Copy invite link</button></div></div>
      <div class="lobby-grid"><section class="lobby-world"><div class="section-heading"><h2>Your world</h2><span>${l.creator ? 'Host controls' : 'Game setup'}</span></div>${this.worldSettings(l.options, true)}</section>
      <section class="lobby-players"><div class="section-heading"><h2>At the table</h2><span>${l.seats.length} / ${l.options.players} players</span></div>
        <ol class="seats">${l.seats.map((x) => this.seatRow(x, l.seat)).join('')}</ol>
        ${ai ? `<div class="open-seats"><span aria-hidden="true">＋</span><p><strong>${ai} open ${ai === 1 ? 'seat' : 'seats'}</strong><br />Invite friends, or let the AI fill the table at launch.</p></div>` : '<p class="table-full">Everyone is here. Your world is ready.</p>'}
        <div class="your-civilization"><h3>Your civilization</h3><div class="civilization-summary">
          ${persona ? `<img class="emblem" alt="" src="${emblemUrl(choice.leader!, slotColor(choice.color ?? choice.leader!))}">` : '<span class="random-crest" aria-hidden="true">?</span>'}
          <div><strong>${esc(choice.peopleName || persona?.people || 'Random civilization')}</strong><span>${esc(choice.leaderName || ruler?.name || (persona ? 'Random leader' : 'A new beginning awaits'))}</span></div></div>
          <p class="hint">${persona ? 'Discover your leaders, traits and unique unit.' : 'Explore the civilizations and find your place in history.'}</p>
          <button type="button" data-act="civilization"${this.connected ? '' : ' disabled'}>${persona ? 'Change civilization' : 'Choose civilization'} <span aria-hidden="true">→</span></button></div>
        ${l.creator ? '' : '<p class="hint">You’ll enter the world together when the host starts.</p>'}</section>
      <section class="lobby-chat"><div class="section-heading"><h2>Lobby chat</h2><span>${l.seats.filter((x) => x.connected).length} here</span></div><p class="hint">A little diplomacy before the first turn.</p>
        <ol id="lobbychatlog" aria-live="polite" aria-label="Lobby messages">${this.chatLines()}</ol>
        <form id="lobbychatform"><label class="visually-hidden" for="lobbychatinput">Lobby message</label><input id="lobbychatinput" maxlength="300" autocomplete="off" placeholder="Say hello…" value="${esc(this.chatDraft)}" /><button type="submit"${this.connected ? '' : ' disabled'}>Send</button></form>
      </section></div>`;
  }

  private chatLines(): string {
    return this.chat.length ? this.chat.map((l) => `<li><div><b>${esc(l.name)}</b><time>${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div><p>${esc(l.text)}</p></li>`).join('')
      : '<li class="chat-empty"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M6 5h20a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H14l-8 5v-5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 12h12m-12 5h8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg><p>Pull up a seat.<br />Say hello to your fellow players.</p></li>';
  }

  private renderCivilization(l: LobbyView): string {
    const choice = l.seats.find((x) => x.seat === l.seat)?.choice ?? {};
    const others = l.seats.filter((x) => x.seat !== l.seat);
    const view = civilizationPicker(choice.leader ?? -1, choice.ruler ?? -1, choice.color ?? -1, !this.connected,
      new Set(others.map((x) => x.choice.leader)), new Set(others.map((x) => x.choice.color)));
    return `<div class="online-civ-picker civ-picker"><aside class="online-civ-sidebar"><div class="section-heading"><h2>Civilizations</h2><span>${PERSONAS.length} beginnings</span></div><div class="people-list online-civ-list" role="radiogroup" aria-label="Civilization">${view.list}</div></aside>
      <section class="online-civ-profile" aria-label="Civilization and leader"><div class="people-detail" aria-live="polite"><div class="people-head">${view.head}</div><p class="people-info">${view.info}</p>
        <div class="leader-pick" role="radiogroup" aria-label="Leader"${choice.leader === undefined ? ' hidden' : ''}>${view.leaders}</div><div class="leader-bio"${view.bio ? '' : ' hidden'}>${view.bio}</div></div>
        <div class="online-civ-banner"><h3>Make it your own</h3><p class="hint">Choose the banner your civilization will carry.</p><div class="color-pick" role="radiogroup" aria-label="Banner color">${view.colors}</div><p class="hint">Slashed colors are already claimed by another player.</p></div></section></div>`;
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
    return `<div class="room-heading"><div><h3>Game ${esc(s.gameId)}</h3><p>${esc(turnLabel(s.turnSeconds))} per turn${s.deadline ? ` · ${formatLeft(s.deadline - Date.now())} left` : ''}</p></div></div>
      <section class="session-players"><div class="section-heading"><h2>Players</h2><span>${s.seats.filter((x) => x.connected).length} connected</span></div><ol class="seats">${s.seats.map((x) => this.seatRow(x, s.seat, true, s.creator)).join('')}</ol>
        <div class="session-actions"><div><button type="button" data-act="seatlink" data-game="${esc(s.gameId)}">Copy my private seat link</button><p class="hint">Continue on another device. This link gives access to your seat; keep it to yourself.</p></div><button type="button" data-act="leave">Return to lobby home</button><button type="button" data-act="resign" class="danger">Resign</button></div>
        <p class="hint">You can leave and return later. Resigning permanently hands your civilization to the AI.</p></section>`;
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
    if (!['onlinesize', 'onlinescript', 'onlineturn', 'onlinesea', 'onlineclimate', 'onlineresources', 'onlinedifficulty', 'onlineelimination'].includes(t.id)) return;
    const val = (id: string) => (this.el.querySelector(`#${id}`) as HTMLSelectElement).value;
    const size = MAP_SIZES.find((s) => s.key === val('onlinesize'))!;
    const options: NewGameOptions = { ...(this.lobby?.options ?? this.options), width: size.width, height: size.height,
      players: t.id === 'onlinesize' ? size.players : (this.lobby?.options ?? this.options).players,
      script: val('onlinescript') as NewGameOptions['script'], seaLevel: val('onlinesea') as NewGameOptions['seaLevel'],
      climate: val('onlineclimate') as NewGameOptions['climate'], difficulty: val('onlinedifficulty') as NewGameOptions['difficulty'],
      resources: val('onlineresources') as NewGameOptions['resources'],
      elimination: val('onlineelimination') as NewGameOptions['elimination'], mode: 'online' };
    const turnSeconds = Number(val('onlineturn'));
    if (this.lobby) this.h.onSettings(options, turnSeconds);
    else { this.options = options; this.turnSeconds = turnSeconds; this.render(); }
  }
}
