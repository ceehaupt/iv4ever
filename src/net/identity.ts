import type { SeatKey } from '../protocol';

/**
 * Online-Identität ohne Konto: Name und die Sitzschlüssel der eigenen Server-Spiele im Browser (localStorage).
 * Wer den Schlüssel verliert (Browserdaten gelöscht), kommt über den Sitz-Link wieder hinein.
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
    // beschädigt → neu anfangen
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
    // privater Modus o. Ä.: dann eben nur für diese Sitzung
  }
}

export function setName(name: string): void {
  const id = loadIdentity();
  store({ ...id, name });
}

/** Sitz merken (ersetzt einen älteren Eintrag für dasselbe Spiel). */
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

/** Einladung zum Beitreten (vor dem Start). */
export function inviteLink(gameId: string): string {
  return `${base()}#join=${gameId}`;
}

/** Persönlicher Link zum eigenen Sitz (anderes Gerät, nach gelöschten Browserdaten) – geheim halten. */
export function seatLink(key: SeatKey): string {
  return `${base()}#seat=${key.gameId}:${key.seat}:${key.token}`;
}

/** Einladung oder Sitz-Link aus der Adresse lesen und danach aus der Adresszeile entfernen. */
export function takeLinkFromUrl(): { join?: string; seat?: SeatKey } {
  const h = location.hash;
  let out: { join?: string; seat?: SeatKey } = {};
  const join = /^#join=([A-Za-z0-9]{8})$/.exec(h);
  const seat = /^#seat=([A-Za-z0-9]{8}):(\d+):([0-9a-f]{32})$/.exec(h);
  if (join) out = { join: join[1].toUpperCase() };
  else if (seat) out = { seat: { gameId: seat[1].toUpperCase(), seat: Number(seat[2]), token: seat[3] } };
  if (join || seat) history.replaceState(null, '', base() + location.search);
  return out;
}
