import type { FromWorker, ToWorker, ViewReason } from '../protocol';
import type { TurnEvent } from '../sim/city';
import { addUnit, CommandError, createGame, type GameState, type MoveEvent, refreshVision } from '../sim/game';
import { UnitTypeId } from '../sim/rules/units';
import { tilesAround } from '../sim/hex';
import { isWater, Relief } from '../sim/rules/terrain';
import type { CombatEvent } from '../sim/war';
import { mapTransferables } from '../sim/map';
import { generateWorld } from '../sim/mapgen';
import { fromSaveData, type SaveData, SaveError, type SaveMeta, toSaveData } from '../sim/save';
import { decodeSave, encodeSave } from '../sim/saveCodec';
import { getSave, listSaves, putSave } from './storage';
import { onBeat, onMainCrumb, reportFromMain, reportWorkerError, startWatchdog, workerBegin, workerEnd } from './watchdog';
import { decodeScenario, ScenarioError, scenarioWorld } from '../sim/scenario';
import { buildView, filterOutcome, maskedMap, publicOptions, viewTransferables } from '../host/view';
import { GameSession, type RoundResult } from '../host/session';

/**
 * Die Simulation läuft vollständig hier. Der Hauptthread rendert nur und schickt Befehle,
 * damit KI-Züge und Rundenberechnung nie die Darstellung blockieren.
 */
let session: GameSession | null = null;

/** Sicht, die gerade gezeigt wird (Hotseat: wechselt). */
let viewer = 0;

/** Neues Spiel bzw. geladener Stand: Sitzung anlegen, Sicht auf den ersten Menschen. */
function begin(s: GameState, mode: GameSession['mode']): GameSession {
  session = new GameSession(s, mode);
  viewer = session.humans()[0] ?? 0;
  return session;
}

/** Rundenauswertung verschicken (Hotseat: Übergabe an den ersten Menschen) und automatisch speichern. */
async function roundDone(ses: GameSession, res: RoundResult): Promise<void> {
  const s = ses.state;
  const alive = ses.aliveHumans();
  viewer = alive[0] ?? viewer;
  sendView(ses, ses.mode === 'hotseat' && alive.length > 1 ? 'handoff' : 'turn', res);
  try {
    await putSave(saveMeta(ses, 'auto', 'Autosave'), toSaveData(s));
  } catch {
    notice('Autosave fehlgeschlagen', 'error');
  }
}

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  // Im Worker hat postMessage dieselbe Options-Signatur wie window.postMessage.
  self.postMessage(msg, { transfer });
}

function notice(text: string, level: 'info' | 'error' = 'info'): void {
  post({ type: 'notice', text, level });
}

/** Karte an den Hauptthread – nur das, was der Betrachter erkundet hat (Rest kommt mit den Sichten nach). */
function sendMap(s: GameState, genMs: number): void {
  const map = maskedMap(s, viewer, s.map.seed, revealAll);
  post({ type: 'mapReady', map, options: publicOptions(s.options, false), genMs }, mapTransferables(map));
}

/** Nur Entwicklung: Kartenebenen ohne Nebel schicken (Taste X). */
let revealAll = false;

/** Sicht von `viewer` mit dem, was er vom Ergebnis erfahren darf, an den Hauptthread. */
function sendView(
  ses: GameSession, reason: ViewReason,
  outcome: { moves?: MoveEvent[]; events?: TurnEvent[]; combats?: CombatEvent[] } = {}, foundedCity?: number,
): void {
  const s = ses.state;
  const view = buildView(s, viewer, {
    mode: ses.mode, humans: ses.humans(), waitingFor: [], revealAll,
  });
  const o = filterOutcome(s, viewer, outcome);
  post({ type: 'view', view, moves: o.moves, events: o.events, combats: o.combats, reason, foundedCity }, viewTransferables(view));
}

function saveMeta(ses: GameSession, slot: string, label: string): SaveMeta {
  const s = ses.state;
  const me = s.players[ses.humans()[0] ?? viewer];
  return {
    slot,
    label,
    turn: s.turn,
    savedAt: Date.now(),
    mapLabel: `${s.map.width}×${s.map.height}, Seed ${s.options.seed}`,
    ...(me?.slot !== undefined ? { people: me.slot, color: me.color ?? me.slot } : {}),
  };
}

/** Lokales Spiel: Einzelspiel oder Hotseat (Online-Spiele laufen auf dem Spielserver). */
function localMode(mode: GameState['options']['mode']): GameSession['mode'] {
  return mode === 'hotseat' ? 'hotseat' : 'single';
}

async function handle(msg: ToWorker): Promise<void> {
  switch (msg.type) {
    case 'newScenario': {
      try {
        const sc = decodeScenario(msg.data);
        const options = {
          ...msg.options, width: sc.map.width, height: sc.map.height, players: sc.starts.length, seed: sc.map.seed || msg.options.seed,
          turnLimit: sc.turnLimit, scenario: sc.name,
        };
        const ses = begin(createGame(scenarioWorld(sc), options), localMode(options.mode));
        sendMap(ses.state, 0);
        sendView(ses, ses.mode === 'hotseat' ? 'handoff' : 'new');
        notice(`Szenario „${sc.name}“ gestartet`, 'info');
      } catch (e) {
        notice(e instanceof ScenarioError ? `Szenario: ${e.message}` : 'Szenario konnte nicht geladen werden', 'error');
      }
      break;
    }
    case 'newGame': {
      const t0 = performance.now();
      const world = generateWorld(msg.options);
      const ses = begin(createGame(world, msg.options), localMode(msg.options.mode));
      sendMap(ses.state, performance.now() - t0);
      sendView(ses, ses.mode === 'hotseat' ? 'handoff' : 'new');
      break;
    }
    case 'command': {
      if (!session) return;
      try {
        const out = session.command(viewer, msg.command);
        if (out.kind === 'command') sendView(session, 'command', out.res, out.res.foundedCity);
      } catch (e) {
        if (e instanceof CommandError) notice(e.message, 'error');
        else throw e;
      }
      break;
    }
    case 'endTurn': {
      if (!session) return;
      const out = session.endTurn(viewer);
      if (out.kind === 'round') {
        await roundDone(session, out.res);
      } else {
        // Hotseat: nächster Mensch ist dran (gleiche Runde).
        viewer = session.waitingFor()[0] ?? viewer;
        sendView(session, 'handoff', { events: session.lastRoundEvents });
      }
      break;
    }
    case 'loadData': {
      try {
        const loaded = fromSaveData(decodeSave(msg.data));
        const ses = begin(loaded, localMode(loaded.options.mode));
        sendMap(loaded, 0);
        sendView(ses, ses.mode === 'hotseat' ? 'handoff' : 'load');
      } catch (e) {
        notice(e instanceof SaveError || e instanceof Error ? `Laden fehlgeschlagen: ${e.message}` : 'Laden fehlgeschlagen', 'error');
      }
      break;
    }
    case 'snapshot': {
      let data: SaveData | null | undefined;
      if (msg.slot) data = await getSave(msg.slot);
      else if (session) data = toSaveData(session.state);
      if (!data) {
        notice('Kein Spielstand vorhanden', 'error');
        return;
      }
      post({ type: 'snapshot', purpose: msg.purpose, data: encodeSave(data), turn: data.turn });
      break;
    }
    case 'save': {
      if (!session) return;
      await putSave(saveMeta(session, msg.slot, msg.label), toSaveData(session.state));
      notice(`Gespeichert: ${msg.label} (Runde ${session.state.turn})`);
      break;
    }
    case 'load': {
      const data = await getSave(msg.slot);
      if (!data) {
        notice('Kein Speicherstand gefunden', 'error');
        return;
      }
      try {
        // Sicht ist abgeleitet und wird neu berechnet.
        const loaded = fromSaveData(data);
        const ses = begin(loaded, localMode(loaded.options.mode));
        sendMap(loaded, 0);
        sendView(ses, ses.mode === 'hotseat' ? 'handoff' : 'load');
        notice(`Geladen: Runde ${loaded.turn}`);
      } catch (e) {
        notice(e instanceof SaveError ? e.message : 'Laden fehlgeschlagen', 'error');
      }
      break;
    }
    case 'debugRaider': {
      if (!session) return;
      const s = session.state;
      const free = tilesAround(s.map, msg.tile, 1).find(
        (t) => t !== msg.tile && !isWater(s.map.terrain[t]) && s.map.relief[t] !== Relief.Mountain && !s.units.some((u) => u.tile === t),
      );
      if (free === undefined) {
        notice('Kein freies Feld daneben', 'error');
        return;
      }
      addUnit(s, s.barbarian, UnitTypeId.Warrior, free);
      refreshVision(s, viewer);
      sendView(session, 'command');
      break;
    }
    case 'listSaves':
      post({ type: 'saves', saves: await listSaves() });
      break;
    case 'debugReveal':
      revealAll = msg.on;
      if (session) sendView(session, 'command');
      break;
  }
}

// Absturzprotokoll: Wachhund für den Hauptthread (watchdog.ts); Bericht mit Spielstand zum Nachstellen.
startWatchdog({
  summary: () => {
    const s = session?.state;
    if (!s) return '- kein Spiel geladen';
    const p = s.players[viewer];
    const alive = s.players.filter((x) => x.alive && !x.barbarian).length;
    return `- Runde ${s.turn}, Karte ${s.map.width}×${s.map.height} (${s.options.script ?? '?'}), Seed ${s.options.seed}\n` +
      `- Spieler: ${p ? p.name : '?'} · ${alive} Völker am Leben\n` +
      `- Einheiten: ${s.units.length} (eigene ${s.units.filter((u) => u.owner === viewer).length}) · Städte: ${s.cities.length} (eigene ${s.cities.filter((c) => c.owner === viewer).length})`;
  },
  save: () => (session ? encodeSave(toSaveData(session.state)) : null),
});

/** Name eines Auftrags für die Spur (Befehle mit ihrer Art). */
const taskName = (m: ToWorker) => `Worker: ${m.type}${m.type === 'command' ? ` ${m.command.type}` : ''}`;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  // Absturzprotokoll-Nachrichten des Hauptthreads laufen am Spielablauf vorbei.
  if (msg.type === 'diagCrumb') return onMainCrumb(msg.crumb);
  if (msg.type === 'diagBeat') return onBeat(msg.at, msg.info);
  if (msg.type === 'diagReport') return reportFromMain(msg.kind, msg.title, msg.details);
  const name = taskName(msg);
  const t0 = performance.now();
  post({ type: 'diagCrumb', crumb: workerBegin(name) });
  handle(msg)
    .catch((err: unknown) => {
      console.error(err);
      reportWorkerError(err);
      notice(`Interner Fehler: ${err instanceof Error ? err.message : String(err)}`, 'error');
    })
    .finally(() => post({ type: 'diagCrumb', crumb: workerEnd(name, performance.now() - t0) }));
};
