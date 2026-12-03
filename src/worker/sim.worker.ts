import { type Msg, msg as message } from '../i18n/msg';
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
import { deleteSave, getSave, listSaves, putSave } from './storage';
import { onBeat, onMainCrumb, reportFromMain, reportWorkerError, startWatchdog, workerBegin, workerEnd } from './watchdog';
import { decodeScenario, ScenarioError, scenarioWorld } from '../sim/scenario';
import { buildView, filterOutcome, maskedMap, publicOptions, viewTransferables } from '../host/view';
import { GameSession, type RoundResult } from '../host/session';

/**
 * The simulation runs entirely here. The main thread only renders and sends commands,
 * so AI moves and turn processing never block rendering.
 */
let session: GameSession | null = null;

/** View currently shown (hotseat: changes). */
let viewer = 0;

/** New game or loaded state: create the session, view of the first human. */
function begin(s: GameState, mode: GameSession['mode']): GameSession {
  session = new GameSession(s, mode);
  viewer = session.humans()[0] ?? 0;
  return session;
}

/** Send the turn result (hotseat: handoff to the first human) and autosave. */
async function roundDone(ses: GameSession, res: RoundResult): Promise<void> {
  const s = ses.state;
  const alive = ses.aliveHumans();
  viewer = alive[0] ?? viewer;
  sendView(ses, ses.mode === 'hotseat' && alive.length > 1 ? 'handoff' : 'turn', res);
  try {
    await putSave(saveMeta(ses, 'auto', 'Autosave'), toSaveData(s));
  } catch {
    notice(message('notice.autosaveFailed'), 'error');
  }
}

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  // In the worker postMessage has the same options signature as window.postMessage.
  self.postMessage(msg, { transfer });
}

function notice(m: Msg, level: 'info' | 'error' = 'info'): void {
  post({ type: 'notice', msg: m, level });
}

/** Reason of a failed load: translated for our own errors, otherwise the technical text. */
function loadReason(e: unknown): Msg {
  if (e instanceof SaveError || e instanceof ScenarioError) return e.msg;
  return message('notice.raw', { text: e instanceof Error ? e.message : String(e) });
}

/** Map to the main thread – only what the viewer has explored (the rest follows with the views). */
function sendMap(s: GameState, genMs: number): void {
  const map = maskedMap(s, viewer, s.map.seed, revealAll);
  post({ type: 'mapReady', map, options: publicOptions(s.options, false), genMs }, mapTransferables(map));
}

/** Development only: send map layers without fog (key X). */
let revealAll = false;

/** View of `viewer`, with what they may learn of the outcome, to the main thread. */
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
    ...(me?.slot !== undefined ? { people: me.slot, color: me.color ?? me.slot, ...(me.ruler !== undefined ? { ruler: me.ruler } : {}) } : {}),
  };
}

/** Local game: single player or hotseat (online games run on the game server). */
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
        notice(message('notice.scenarioStarted', { name: sc.name }), 'info');
      } catch (e) {
        notice(e instanceof ScenarioError ? message('notice.scenarioFailed', { reason: { msg: e.msg } }) : message('notice.scenarioUnreadable'), 'error');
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
        if (e instanceof CommandError) notice(e.msg, 'error');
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
        // Hotseat: the next human's turn (same turn).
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
        notice(e instanceof Error ? message('notice.loadFailedReason', { reason: { msg: loadReason(e) } }) : message('notice.loadFailed'), 'error');
      }
      break;
    }
    case 'snapshot': {
      let data: SaveData | null | undefined;
      if (msg.slot) data = await getSave(msg.slot);
      else if (session) data = toSaveData(session.state);
      if (!data) {
        notice(message('notice.noGame'), 'error');
        return;
      }
      post({ type: 'snapshot', purpose: msg.purpose, data: encodeSave(data), turn: data.turn });
      break;
    }
    case 'save': {
      if (!session) return;
      await putSave(saveMeta(session, msg.slot, msg.label), toSaveData(session.state));
      notice(message('notice.saved', { label: msg.label, turn: session.state.turn }));
      break;
    }
    case 'load': {
      const data = await getSave(msg.slot);
      if (!data) {
        notice(message('notice.noSave'), 'error');
        return;
      }
      try {
        // Vision is derived and recomputed.
        const loaded = fromSaveData(data);
        const ses = begin(loaded, localMode(loaded.options.mode));
        sendMap(loaded, 0);
        sendView(ses, ses.mode === 'hotseat' ? 'handoff' : 'load');
        notice(message('notice.loaded', { turn: loaded.turn }));
      } catch (e) {
        notice(e instanceof SaveError ? e.msg : message('notice.loadFailed'), 'error');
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
        notice(message('notice.noFreeTile'), 'error');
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
    case 'deleteSave':
      await deleteSave(msg.slot);
      post({ type: 'saves', saves: await listSaves() });
      break;
    case 'debugReveal':
      revealAll = msg.on;
      if (session) sendView(session, 'command');
      break;
  }
}

// Crash log: watchdog for the main thread (watchdog.ts); report with save game for reproduction.
startWatchdog({
  summary: () => {
    const s = session?.state;
    if (!s) return '- no game loaded';
    const p = s.players[viewer];
    const alive = s.players.filter((x) => x.alive && !x.barbarian).length;
    return `- Turn ${s.turn}, map ${s.map.width}×${s.map.height} (${s.options.script ?? '?'}), Seed ${s.options.seed}\n` +
      `- Player: ${p ? p.name : '?'} · ${alive} civilizations alive\n` +
      `- Units: ${s.units.length} (own ${s.units.filter((u) => u.owner === viewer).length}) · Cities: ${s.cities.length} (own ${s.cities.filter((c) => c.owner === viewer).length})`;
  },
  save: () => (session ? encodeSave(toSaveData(session.state)) : null),
});

/** Name of a task for the trail (commands with their kind). */
const taskName = (m: ToWorker) => `Worker: ${m.type}${m.type === 'command' ? ` ${m.command.type}` : ''}`;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  // Crash log messages from the main thread bypass the game flow.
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
      notice(message('notice.internalError', { error: err instanceof Error ? err.message : String(err) }), 'error');
    })
    .finally(() => post({ type: 'diagCrumb', crumb: workerEnd(name, performance.now() - t0) }));
};
