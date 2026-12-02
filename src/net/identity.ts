import type { SeatKey } from '../protocol';

/**
 * Online identity without an account: name and the seat keys of one's own server games in the browser (localStorage).
 * Whoever loses the key (browser data deleted) gets back in via the seat link.
 */

const KEY = 'iv4ever-games';

export interface StoredGame extends SeatKey {
  addedAt: number;
}

export interface Identity {
  name: string;
  games: StoredGame[];
}

export function loadIdentity(): Identity {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Identity> | null;
    if (raw && typeof raw === 'object') {
      return {
        name: typeof raw.name === 'string' ? raw.name : '',
        games: Array.isArray(raw.games) ? raw.games.filter(isKey) : [],
      };
    }
  } catch {
    // damaged → start over
  }
  return { name: '', games: [] };
}

function isKey(x: unknown): x is StoredGame {
  const k = x as StoredGame;
  return !!k && typeof k.gameId === 'string' && Number.isInteger(k.seat) && typeof k.token === 'string';
}

function store(id: Identity): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(id));
  } catch {
    // private mode or similar: then just for this session
  }
}

export function setName(name: string): void {
  const id = loadIdentity();
  store({ ...id, name });
}

/** Remember a seat (replaces an older entry for the same game). */
export function rememberSeat(key: SeatKey): void {
  const id = loadIdentity();
  const games = id.games.filter((g) => g.gameId !== key.gameId);
  games.unshift({ gameId: key.gameId, seat: key.seat, token: key.token, addedAt: Date.now() });
  store({ ...id, games });
}

export function forgetGame(gameId: string): void {
  const id = loadIdentity();
  store({ ...id, games: id.games.filter((g) => g.gameId !== gameId) });
}

export function seatOf(gameId: string): SeatKey | undefined {
  return loadIdentity().games.find((g) => g.gameId === gameId);
}

const base = () => `${location.origin}${location.pathname}`;

/** Invitation to join (before the start). */
export function inviteLink(gameId: string): string {
  return `${base()}#join=${gameId}`;
}

/** Personal link to one's own seat (another device, after deleting browser data) – keep it secret. */
export function seatLink(key: SeatKey): string {
  return `${base()}#seat=${key.gameId}:${key.seat}:${key.token}`;
}

/** Read a link and remove it; invitations can stay until the player enters from the main menu. */
export function takeLinkFromUrl(keepInvitation = false): { join?: string; seat?: SeatKey } {
  const h = location.hash;
  let out: { join?: string; seat?: SeatKey } = {};
  const join = /^#join=([A-Za-z0-9]{8})$/.exec(h);
  const seat = /^#seat=([A-Za-z0-9]{8}):(\d+):([0-9a-f]{32})$/.exec(h);
  if (join) out = { join: join[1].toUpperCase() };
  else if (seat) out = { seat: { gameId: seat[1].toUpperCase(), seat: Number(seat[2]), token: seat[3] } };
  if ((join && !keepInvitation) || seat) history.replaceState(null, '', base() + location.search);
  return out;
}
