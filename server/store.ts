import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { ChatLine, NewGameOptions, SeatChoice } from '../src/protocol';
import type { SessionMeta } from '../src/host/session';
import type { GameState } from '../src/sim/game';
import { fromSaveData, toSaveData } from '../src/sim/save';
import { decodeSave, encodeSave } from '../src/sim/saveCodec';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

/**
 * Ablage der Server-Spiele: je Spiel ein Ordner mit meta.json (Sitze, Sitzung, Chat) und dem Spielstand
 * (state.iv4save.gz, dazu der Stand der vorigen Runde als Rückfall). Schreiben ist atomar (tmp → fsync → rename)
 * und je Spiel nacheinander.
 */

export interface StoredSeat {
  name: string;
  /** sha256 des Sitzschlüssels (der Schlüssel selbst bleibt im Browser). */
  tokenHash: string;
  choice: SeatChoice;
  /** Aufgegeben: Die KI spielt endgültig. */
  resigned?: boolean;
  /** Vom Ersteller der KI übergeben: Kehrt der Spieler zurück, übernimmt er wieder. */
  handedOver?: boolean;
}

export interface GameMeta {
  metaVersion: 1;
  gameId: string;
  status: 'lobby' | 'running' | 'finished';
  createdAt: number;
  lastActivity: number;
  appVersion: string;
  /** Seed für das Darstellungsrauschen im Browser (der Weltseed bleibt geheim). */
  visualSeed: number;
  /** Einstellungen inkl. Weltseed (nie an Browser). */
  options: NewGameOptions;
  turnSeconds: number;
  seats: StoredSeat[];
  session?: SessionMeta;
  chat: ChatLine[];
  /** Für „Meine Spiele“, ohne den Spielstand zu laden. */
  summary: { turn: number; waitingFor: number[]; names: string[] };
}

export class GameStore {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly dataDir: string) {}

  private dir(gameId: string): string {
    return join(this.dataDir, 'games', gameId);
  }

  /** Schreibaufträge eines Spiels nacheinander ausführen. */
  private queue<T>(gameId: string, job: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(gameId) ?? Promise.resolve();
    const next = prev.then(job, job);
    const tail = next.catch(() => undefined);
    this.queues.set(gameId, tail);
    void tail.then(() => {
      if (this.queues.get(gameId) === tail) this.queues.delete(gameId);
    });
    return next;
  }

  /** Alle ausstehenden Schreibaufträge abwarten (Herunterfahren, Tests). */
  async flush(): Promise<void> {
    while (this.queues.size) await Promise.all([...this.queues.values()]);
  }

  async listMeta(): Promise<GameMeta[]> {
    const root = join(this.dataDir, 'games');
    let ids: string[];
    try {
      ids = await readdir(root);
    } catch {
      return [];
    }
    const out: GameMeta[] = [];
    for (const id of ids) {
      try {
        const meta = JSON.parse(await readFile(join(root, id, 'meta.json'), 'utf8')) as GameMeta;
        if (meta.metaVersion === 1 && meta.gameId === id) out.push(meta);
      } catch {
        // Unvollständiger Ordner (z. B. Absturz beim Anlegen) – überspringen.
      }
    }
    return out;
  }

  writeMeta(meta: GameMeta): Promise<void> {
    const text = JSON.stringify(meta);
    return this.queue(meta.gameId, async () => {
      await mkdir(this.dir(meta.gameId), { recursive: true });
      await atomicWrite(join(this.dir(meta.gameId), 'meta.json'), text);
    });
  }

  /** Spielstand schreiben; `rotate` = bisherigen Stand als Rückfall behalten (Rundenende). */
  writeState(gameId: string, state: GameState, rotate: boolean): Promise<void> {
    // Sofort serialisieren: Der Zustand ändert sich weiter, während geschrieben wird.
    const text = encodeSave(toSaveData(state));
    return this.queue(gameId, async () => {
      const dir = this.dir(gameId);
      await mkdir(dir, { recursive: true });
      const file = join(dir, 'state.iv4save.gz');
      if (rotate) await rename(file, join(dir, 'state.prev.iv4save.gz')).catch(() => undefined);
      await atomicWrite(file, await gzipAsync(text));
    });
  }

  /** Spielstand laden (bei Schaden der Stand der vorigen Runde); null = keiner vorhanden. */
  async readState(gameId: string): Promise<GameState | null> {
    await this.queues.get(gameId);
    for (const name of ['state.iv4save.gz', 'state.prev.iv4save.gz']) {
      try {
        const raw = await readFile(join(this.dir(gameId), name));
        return fromSaveData(decodeSave((await gunzipAsync(raw)).toString('utf8')));
      } catch {
        // nächste Datei versuchen
      }
    }
    return null;
  }

  /** Absturzbericht: Spielstand und Fehler zum Nachstellen. */
  writeCrash(gameId: string, state: GameState | null, error: unknown): Promise<void> {
    const at = new Date().toISOString().replace(/[:.]/g, '-');
    const body = JSON.stringify({ gameId, at, error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error) });
    const save = state ? encodeSave(toSaveData(state)) : null;
    return this.queue(gameId, async () => {
      const dir = join(this.dataDir, 'crash');
      await mkdir(dir, { recursive: true });
      await atomicWrite(join(dir, `${gameId}-${at}.json`), body);
      if (save) await atomicWrite(join(dir, `${gameId}-${at}.iv4save.gz`), await gzipAsync(save));
    });
  }

  remove(gameId: string): Promise<void> {
    return this.queue(gameId, () => rm(this.dir(gameId), { recursive: true, force: true }));
  }
}

async function atomicWrite(file: string, data: string | Uint8Array): Promise<void> {
  const tmp = `${file}.tmp`;
  const fh = await open(tmp, 'w');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmp, file);
}
