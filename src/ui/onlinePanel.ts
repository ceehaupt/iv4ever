import { type GameSummary, type LobbyView, type SeatChoice, type SessionInfo, TURN_TIMES } from '../protocol';
import { PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { MAP_SIZES } from '../sim/mapSizes';
import { PLAYER_COLOR_NAMES } from '../render/palette';

export interface OnlineHandlers {
  onName(name: string): void;
  onRefresh(): void;
  /** Neues Server-Spiel mit den Einstellungen aus „Neues Spiel“. */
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

/** Restzeit lesbar: „3:12“, „5 Std.“, „2 Tage“. */
export function formatLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 48 * 3600) return `${Math.ceil(s / 3600)} Std.`;
  return `${Math.round(s / 86400)} Tage`;
}

/**
 * Fenster für Server-Spiele: „Meine Spiele“, neues Spiel, Beitreten per Code, Lobby vor dem Start und – im laufenden
 * Spiel – Sitze, Übergabe an die KI und Aufgeben.
 */
export class OnlinePanel {
  private readonly el = document.getElementById('onlinepanel')!;
  name = '';
  games: GameSummary[] = [];
  lobby: LobbyView | null = null;
  session: SessionInfo | null = null;
  status = '';
  connected = false;
  /** Vorbelegter Spielcode (Einladungslink). */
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
    this.el.innerHTML = `<div class="panel settings-box online-box" role="dialog" aria-label="Online-Spiele">
      <header><h2>${this.lobby ? `Lobby · ${esc(this.lobby.gameId)}` : 'Online-Spiele'}</h2>
        <button type="button" class="x" data-close aria-label="Schließen">✕</button></header>
      ${body}
      <p class="hint" role="status">${esc(this.status)}${this.connected ? '' : ' (nicht verbunden)'}</p>
    </div>`;
  }

  private renderHome(): string {
    const s = this.session;
    const current = s
      ? `<section><h3>Laufendes Spiel ${esc(s.gameId)}</h3><ol class="seats">${s.seats.map((x) => `<li>
          ${esc(x.name)}${x.seat === s.seat ? ' (du)' : ''} – ${x.ai ? 'KI' : x.ended ? 'fertig' : 'zieht'}${x.connected ? ' · ●' : ' · ○'}
          ${s.creator && !x.connected && !x.ai && x.seat !== s.seat ? `<button type="button" data-act="handover" data-seat="${x.seat}">KI übernimmt</button>` : ''}
        </li>`).join('')}</ol>
        <div class="row"><button type="button" data-act="seatlink" data-game="${esc(s.gameId)}">Mein Sitz-Link</button>
          <button type="button" data-act="leave">Zur Übersicht</button>
          <button type="button" data-act="resign" class="danger">Aufgeben</button></div>
        <p class="hint">Zugzeit: ${esc(turnLabel(s.turnSeconds))}. Das Spiel wird auf dem Server gespeichert – einfach später weiterspielen.</p></section>`
      : '';
    const list = this.games.length
      ? `<ul class="games">${this.games.map((g) => `<li>
          <b>${esc(g.gameId)}</b> · ${g.status === 'lobby' ? 'Lobby' : g.status === 'finished' ? 'beendet' : `Runde ${g.turn}`}
          · ${esc(g.players.join(', '))}<br/>
          <span class="${g.yourTurn ? 'your-turn' : 'hint'}">${g.status !== 'running' ? '' : g.yourTurn ? 'Du bist am Zug' : `Warte auf ${esc(g.waitingFor.join(', ') || '…')}`}
          ${g.deadline ? ` · ⏱ ${formatLeft(g.deadline - Date.now())}` : ''}</span>
          <span class="row"><button type="button" data-act="open" data-game="${esc(g.gameId)}">Öffnen</button>
          <button type="button" data-act="seatlink" data-game="${esc(g.gameId)}" title="Link zum eigenen Platz (geheim halten)">Link</button>
          <button type="button" data-act="forget" data-game="${esc(g.gameId)}" title="Aus der Liste entfernen (der Platz bleibt bestehen)">Entfernen</button></span>
        </li>`).join('')}</ul>`
      : '<p class="hint">Noch keine Online-Spiele in diesem Browser.</p>';
    return `${current}
      <section><label>Dein Name <input id="onlinename" value="${esc(this.name)}" maxlength="24" autocomplete="nickname" /></label></section>
      <section><h3>Meine Spiele</h3>${list}<button type="button" data-act="refresh">Aktualisieren</button></section>
      <section><h3>Neues Spiel</h3>
        <label>Zugzeit <select id="onlineturn">${TURN_TIMES.map(([v, l]) => `<option value="${v}"${v === 24 * 3600 ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <button type="button" data-act="create" class="primary">Spiel erstellen</button>
        <p class="hint">Karte, Volk und Farbe wie unter „Neues Spiel“ eingestellt. Mitspieler treten per Einladungslink bei.</p></section>
      <section><h3>Beitreten</h3><div class="row">
        <input id="onlinecode" placeholder="Code" size="9" maxlength="8" aria-label="Spielcode" autocapitalize="characters" value="${esc(this.code)}" />
        <button type="button" data-act="join">Beitreten</button></div></section>`;
  }

  private renderLobby(l: LobbyView): string {
    const o = l.options;
    const size = MAP_SIZES.find((s) => s.width === o.width && s.height === o.height);
    const me = l.seats.find((x) => x.seat === l.seat);
    const takenPeople = new Set(l.seats.filter((x) => x.seat !== l.seat).map((x) => x.choice.leader));
    const takenColor = new Set(l.seats.filter((x) => x.seat !== l.seat).map((x) => x.choice.color));
    const people = `<select id="lobbypeople" aria-label="Volk"><option value="">Volk nach Zufall</option>${PERSONAS.map((p, i) =>
      `<option value="${i}"${me?.choice.leader === i ? ' selected' : ''}${takenPeople.has(i) ? ' disabled' : ''}>${esc(p.people)} (${esc(p.leader)})</option>`).join('')}</select>`;
    const colors = `<select id="lobbycolor" aria-label="Farbe"><option value="">Farbe nach Zufall</option>${Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) =>
      `<option value="${c}"${me?.choice.color === c ? ' selected' : ''}${takenColor.has(c) ? ' disabled' : ''}>${esc(PLAYER_COLOR_NAMES[c] ?? `Farbe ${c + 1}`)}</option>`).join('')}</select>`;
    return `<section><p>${esc(size?.name ?? `${o.width}×${o.height}`)} · ${esc(o.script)} · ${o.players} Völker · Zugzeit
        ${l.creator ? `<select id="lobbyturn" aria-label="Zugzeit">${TURN_TIMES.map(([v, t]) => `<option value="${v}"${v === l.turnSeconds ? ' selected' : ''}>${t}</option>`).join('')}</select>` : esc(turnLabel(l.turnSeconds))}</p>
        <div class="row"><button type="button" data-act="invite" data-game="${esc(l.gameId)}">Einladungslink kopieren</button>
        <span class="hint">Code: <b>${esc(l.gameId)}</b></span></div></section>
      <section><h3>Spieler (${l.seats.length}/${size?.players ?? '?'})</h3><ol class="seats">${l.seats.map((x) => `<li>
          ${esc(x.name)}${x.seat === 0 ? ' (Ersteller)' : ''}${x.seat === l.seat ? ' (du)' : ''} ${x.connected ? '●' : '○'}
          ${x.seat === l.seat ? '' : `– ${x.choice.leader !== undefined ? esc(PERSONAS[x.choice.leader]?.people ?? '?') : 'Volk nach Zufall'}`}
        </li>`).join('')}</ol>
        <div class="row">${people} ${colors}</div></section>
      <section>${l.creator
        ? `<button type="button" data-act="start" class="primary">Spiel starten</button> <span class="hint">Freie Völker übernimmt die KI.</span>`
        : '<p class="hint">Warte auf den Start durch den Ersteller … Du kannst das Fenster schließen – das Spiel steht später unter „Meine Spiele“.</p>'}
        <button type="button" data-act="leave">Zur Übersicht</button></section>`;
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
