import { type GameSummary, type LobbyView, type SeatChoice, type SessionInfo, TURN_TIMES } from '../protocol';
import { PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { MAP_SIZES } from '../sim/mapSizes';
import { PLAYER_COLOR_NAMES } from '../render/palette';

export interface OnlineHandlers {
  onName(name: string): void;
  onRefresh(): void;
  /** New server game with the settings from "New game". */
  onCreate(turnSeconds: number): void;
  onJoin(code: string): void;
  onOpen(gameId: string): void;
  onForget(gameId: string): void;
  onCopySeatLink(gameId: string): void;
  onCopyInvite(gameId: string): void;
  onSeat(choice: SeatChoice): void;
  onTurnTime(turnSeconds: number): void;
  onStart(): void;
  onLeave(): void;
  onResign(): void;
  onHandOver(seat: number): void;
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const turnLabel = (s: number) => TURN_TIMES.find(([v]) => v === s)?.[1] ?? `${s} s`;

/** Remaining time, readable: "3:12", "5 h", "2 days". */
export function formatLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 48 * 3600) return `${Math.ceil(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

/**
 * Window for server games: "My games", new game, joining by code, lobby before the start and – in a running
 * game – seats, handing over to the AI and resigning.
 */
export class OnlinePanel {
  private readonly el = document.getElementById('onlinepanel')!;
  name = '';
  games: GameSummary[] = [];
  lobby: LobbyView | null = null;
  session: SessionInfo | null = null;
  status = '';
  connected = false;
  /** Prefilled game code (invite link). */
  code = '';

  constructor(private readonly h: OnlineHandlers) {
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('change', (e) => this.onChange(e));
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.el.hidden = false;
    this.render();
    this.h.onRefresh();
  }

  hide(): void {
    this.el.hidden = true;
  }

  setStatus(text: string): void {
    this.status = text;
    if (this.open) this.render();
  }

  render(): void {
    const body = this.lobby ? this.renderLobby(this.lobby) : this.renderHome();
    this.el.innerHTML = `<div class="panel settings-box online-box" role="dialog" aria-label="Online games">
      <header><h2>${this.lobby ? `Lobby · ${esc(this.lobby.gameId)}` : 'Online games'}</h2>
        <button type="button" class="x" data-close aria-label="Close">✕</button></header>
      ${body}
      <p class="hint" role="status">${esc(this.status)}${this.connected ? '' : ' (not connected)'}</p>
    </div>`;
  }

  private renderHome(): string {
    const s = this.session;
    const current = s
      ? `<section><h3>Running game ${esc(s.gameId)}</h3><ol class="seats">${s.seats.map((x) => `<li>
          ${esc(x.name)}${x.seat === s.seat ? ' (you)' : ''} – ${x.ai ? 'AI' : x.ended ? 'done' : 'moving'}${x.connected ? ' · ●' : ' · ○'}
          ${s.creator && !x.connected && !x.ai && x.seat !== s.seat ? `<button type="button" data-act="handover" data-seat="${x.seat}">AI takes over</button>` : ''}
        </li>`).join('')}</ol>
        <div class="row"><button type="button" data-act="seatlink" data-game="${esc(s.gameId)}">My seat link</button>
          <button type="button" data-act="leave">To the overview</button>
          <button type="button" data-act="resign" class="danger">Resign</button></div>
        <p class="hint">Turn time: ${esc(turnLabel(s.turnSeconds))}. The game is saved on the server – simply continue later.</p></section>`
      : '';
    const list = this.games.length
      ? `<ul class="games">${this.games.map((g) => `<li>
          <b>${esc(g.gameId)}</b> · ${g.status === 'lobby' ? 'Lobby' : g.status === 'finished' ? 'finished' : `Turn ${g.turn}`}
          · ${esc(g.players.join(', '))}<br/>
          <span class="${g.yourTurn ? 'your-turn' : 'hint'}">${g.status !== 'running' ? '' : g.yourTurn ? 'Your turn' : `Waiting for ${esc(g.waitingFor.join(', ') || '…')}`}
          ${g.deadline ? ` · ⏱ ${formatLeft(g.deadline - Date.now())}` : ''}</span>
          <span class="row"><button type="button" data-act="open" data-game="${esc(g.gameId)}">Open</button>
          <button type="button" data-act="seatlink" data-game="${esc(g.gameId)}" title="Link to your own seat (keep it secret)">Link</button>
          <button type="button" data-act="forget" data-game="${esc(g.gameId)}" title="Remove from the list (the seat remains)">Remove</button></span>
        </li>`).join('')}</ul>`
      : '<p class="hint">No online games in this browser yet.</p>';
    return `${current}
      <section><label>Your name <input id="onlinename" value="${esc(this.name)}" maxlength="24" autocomplete="nickname" /></label></section>
      <section><h3>My games</h3>${list}<button type="button" data-act="refresh">Refresh</button></section>
      <section><h3>New game</h3>
        <label>Turn time <select id="onlineturn">${TURN_TIMES.map(([v, l]) => `<option value="${v}"${v === 24 * 3600 ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <button type="button" data-act="create" class="primary">Create game</button>
        <p class="hint">Map, civilization and color as set under "New game". Other players join via the invite link.</p></section>
      <section><h3>Join</h3><div class="row">
        <input id="onlinecode" placeholder="Code" size="9" maxlength="8" aria-label="Game code" autocapitalize="characters" value="${esc(this.code)}" />
        <button type="button" data-act="join">Join</button></div></section>`;
  }

  private renderLobby(l: LobbyView): string {
    const o = l.options;
    const size = MAP_SIZES.find((s) => s.width === o.width && s.height === o.height);
    const me = l.seats.find((x) => x.seat === l.seat);
    const takenPeople = new Set(l.seats.filter((x) => x.seat !== l.seat).map((x) => x.choice.leader));
    const takenColor = new Set(l.seats.filter((x) => x.seat !== l.seat).map((x) => x.choice.color));
    const people = `<select id="lobbypeople" aria-label="Civilization"><option value="">Random civilization</option>${PERSONAS.map((p, i) =>
      `<option value="${i}"${me?.choice.leader === i ? ' selected' : ''}${takenPeople.has(i) ? ' disabled' : ''}>${esc(p.people)} (${esc(p.leaders.map((l) => l.name).join(', '))})</option>`).join('')}</select>`;
    const colors = `<select id="lobbycolor" aria-label="Color"><option value="">Random color</option>${Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) =>
      `<option value="${c}"${me?.choice.color === c ? ' selected' : ''}${takenColor.has(c) ? ' disabled' : ''}>${esc(PLAYER_COLOR_NAMES[c] ?? `Color ${c + 1}`)}</option>`).join('')}</select>`;
    return `<section><p>${esc(size?.name ?? `${o.width}×${o.height}`)} · ${esc(o.script)} · ${o.players} civilizations · turn time
        ${l.creator ? `<select id="lobbyturn" aria-label="Turn time">${TURN_TIMES.map(([v, t]) => `<option value="${v}"${v === l.turnSeconds ? ' selected' : ''}>${t}</option>`).join('')}</select>` : esc(turnLabel(l.turnSeconds))}</p>
        <div class="row"><button type="button" data-act="invite" data-game="${esc(l.gameId)}">Copy invite link</button>
        <span class="hint">Code: <b>${esc(l.gameId)}</b></span></div></section>
      <section><h3>Players (${l.seats.length}/${size?.players ?? '?'})</h3><ol class="seats">${l.seats.map((x) => `<li>
          ${esc(x.name)}${x.seat === 0 ? ' (creator)' : ''}${x.seat === l.seat ? ' (you)' : ''} ${x.connected ? '●' : '○'}
          ${x.seat === l.seat ? '' : `– ${x.choice.leader !== undefined ? esc(PERSONAS[x.choice.leader]?.people ?? '?') : 'random civilization'}`}
        </li>`).join('')}</ol>
        <div class="row">${people} ${colors}</div></section>
      <section>${l.creator
        ? `<button type="button" data-act="start" class="primary">Start game</button> <span class="hint">The AI takes over free civilizations.</span>`
        : '<p class="hint">Waiting for the creator to start … You can close the window – the game will be listed under "My games" later.</p>'}
        <button type="button" data-act="leave">To the overview</button></section>`;
  }

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    if (t === this.el || t.closest('[data-close]')) {
      this.hide();
      return;
    }
    const btn = t.closest<HTMLElement>('[data-act]');
    if (!btn) return;
    const game = btn.dataset.game ?? '';
    switch (btn.dataset.act) {
      case 'refresh':
        this.h.onRefresh();
        break;
      case 'create':
        this.h.onCreate(Number((this.el.querySelector('#onlineturn') as HTMLSelectElement).value));
        break;
      case 'join':
        this.h.onJoin((this.el.querySelector('#onlinecode') as HTMLInputElement).value.trim().toUpperCase());
        break;
      case 'open':
        this.h.onOpen(game);
        break;
      case 'forget':
        this.h.onForget(game);
        break;
      case 'seatlink':
        this.h.onCopySeatLink(game);
        break;
      case 'invite':
        this.h.onCopyInvite(game);
        break;
      case 'start':
        this.h.onStart();
        break;
      case 'leave':
        this.h.onLeave();
        break;
      case 'resign':
        this.h.onResign();
        break;
      case 'handover':
        this.h.onHandOver(Number(btn.dataset.seat));
        break;
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.id === 'onlinename') {
      this.name = t.value.trim();
      this.h.onName(this.name);
    } else if (t.id === 'lobbypeople' || t.id === 'lobbycolor') {
      const p = (this.el.querySelector('#lobbypeople') as HTMLSelectElement).value;
      const c = (this.el.querySelector('#lobbycolor') as HTMLSelectElement).value;
      this.h.onSeat({ ...(p ? { leader: Number(p) } : {}), ...(c ? { color: Number(c) } : {}) });
    } else if (t.id === 'lobbyturn') {
      this.h.onTurnTime(Number(t.value));
    }
  }
}
