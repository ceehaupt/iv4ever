import './style.css';
import { SCENARIO_STORAGE } from './editor/shared';
import type { CityView, FromWorker, GameView, ToWorker, UnitView } from './protocol';
import { GameRenderer, isTyping } from './render/renderer';
import { foundingBlockerAt } from './sim/city';
import { type Battlefield, bestDefender, type Fighter, predictCombat } from './sim/combat';
import { tileDistance } from './sim/hex';
import { playerColor, setBarbarianId, setPlayerSlots } from './render/palette';
import { Orders } from './sim/game';
import { UNIT_TYPES } from './sim/rules/units';
import { leaderOf, peopleOf } from './sim/rules/leaders';
import { CityPanel, setCityPanelPeople } from './ui/cityPanel';
import { showCivBadge } from './ui/civBadge';
import { leaderBio, leaderImageUrl } from './ui/leaderBios';
import { farewellSpeech } from './ui/farewell';
import { installTooltips, setTooltipUnitLook } from './ui/tooltip';
import type { GameMap } from './sim/map';
import { findPath, roadStepCost } from './sim/path';
import { unitCost } from './sim/naval';
import { isWater } from './sim/rules/terrain';
import { TechId, TECHS } from './sim/rules/techs';
import { ALL_JOBS, jobBlocker, jobTech, jobTurns } from './sim/work';
import { TechPanel } from './ui/techPanel';
import { DiploPanel } from './ui/diploPanel';
import { DoctrinePanel } from './ui/doctrinePanel';
import { SoundEngine } from './audio/sound';
import { loadSettings, saveSettings, type Settings, SettingsPanel } from './ui/settings';
import { Tutorial } from './ui/tutorial';
import { clearSession, OnlineClient, savedSession } from './net/online';
import type { SaveMeta } from './sim/save';
import { setAnimationSpeed } from './render/unitLayer';
import { setColorblind } from './render/palette';
import { VICTORY_NAMES } from './sim/victory';
import { GameUi, type JobOption, type UnitAction } from './ui/gameUi';
import { Hud } from './ui/hud';
import { TitleScreen } from './ui/titleScreen';
import type { TitleGlobe } from './render/globe';
import { hexTopoUrl } from './render/titleBackground';
import { Minimap } from './ui/minimap';
import { type KeyAction, Keymap } from './ui/keymap';
import { describeTile } from './ui/describe';
import { tileAt } from './sim/hex';
import { confirmDialog, initDiag, memoryMb, note, onWorkerCrumb, track, workerAnswered, workerRequested } from './diag/diag';

/**
 * Control on the main thread: selection, input, path preview. The game state itself
 * lives in the worker; here there is only the human player's view (GameView).
 */
const worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
// Crash log (src/diag): trail and heartbeat to the watchdog in the worker → logs/CRASH.md
let diagFrames = 0;
let diagGpu = '';
initDiag(worker, () => {
  const frames = renderer?.frames ?? 0;
  const fps = frames - diagFrames;
  diagFrames = frames;
  if (!diagGpu && renderer) diagGpu = renderer.gpuInfo();
  return {
    fps,
    gpu: diagGpu || '?',
    graphics: settings ? `${settings.graphics} (quality ${settings.graphicsQuality}: ${renderer?.qualityLevel ?? '?'})` : '?',
    zoom: renderer?.camera.zoom ?? 1,
    memoryMb: memoryMb(),
    openPanels: [
      cityPanel?.openCityId >= 0 ? 'City' : '', techPanel?.open ? 'Technologies' : '', diploPanel?.open ? 'Diplomacy' : '',
      settingsPanel?.open ? 'Settings' : '',
    ].filter(Boolean).join(', '),
    selectedUnit: selected,
  };
});
/** Online game active? Then game actions go through the server, not directly to the simulation. */
let onlineGame = false;
const send = (msg: ToWorker) => {
  note(`Task ${msg.type}${msg.type === 'command' ? ` ${msg.command.type}` : ''}`);
  if (!onlineGame && (msg.type === 'command' || msg.type === 'endTurn')) workerRequested();
  if (onlineGame && msg.type === 'command') online.act({ kind: 'command', command: msg.command });
  else if (onlineGame && msg.type === 'endTurn') online.act({ kind: 'endTurn' });
  else worker.postMessage(msg);
};

// --- Online ---------------------------------------------------------------------------
const onlineEl = document.getElementById('onlinepanel')!;
let lobbyPlayers: { seat: number; name: string; connected: boolean }[] = [];
/** Save games for "Resume online game" (from the worker's last list). */
let knownSaves: SaveMeta[] = [];
/** Action number at the time of the state request for a repair. */
let resyncUpto = -1;
let startTurnSeconds = 0;
let turnDeadline = 0;

const online = new OnlineClient({
  onJoined: (room) => {
    renderOnline(`Room <b>${room}</b> – share the code with the other players.`);
  },
  onLobby: (players) => {
    lobbyPlayers = players;
    renderOnline();
  },
  onStart: (options, _names, save) => {
    onlineGame = true;
    onlineEl.hidden = true;
    chat.show();
    if (save) worker.postMessage({ type: 'loadData', data: save, online: { seat: online.seat, humans: options.humans } });
    else worker.postMessage({ type: 'newGame', options: { ...options, seat: online.seat } });
  },
  onAction: (seat, action) => worker.postMessage({ type: 'remote', player: seat, action }),
  onReplay: (acts) => worker.postMessage({ type: 'remoteBatch', actions: acts.map((a) => ({ player: a.seat, action: a.action })) }),
  onResync: (save) => {
    worker.postMessage({ type: 'loadData', data: save, online: { seat: online.seat } });
    ui.toast('Game state synchronized with the host');
  },
  onDesync: (turn) => {
    if (online.host) {
      // The host repairs automatically: their state applies to everyone.
      resyncUpto = online.lastSeq;
      worker.postMessage({ type: 'snapshot', purpose: 'resync' });
      ui.toast(`Game states diverge in turn ${turn} – distributing the host's state …`, 'error');
    } else ui.toast(`Game states diverge in turn ${turn} – the host is synchronizing …`, 'error');
  },
  onLeft: (name, final) =>
    ui.toast(final ? `${name} has left the game – the AI takes over` : `${name} lost the connection …`, 'error'),
  onBack: (name) => ui.toast(`${name} is back`),
  onChat: (name, text, own) => chat.add(name, text, own),
  onTimer: (deadline) => {
    turnDeadline = deadline;
    updateTimer();
  },
  onError: (text) => {
    ui.toast(text, 'error');
    if (!onlineGame) renderOnline(text);
  },
});

let onlineStatus = '';
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function renderOnline(status?: string): void {
  if (status !== undefined) onlineStatus = status;
  const inRoom = !!online.room && !onlineGame;
  const session = savedSession();
  const url = (document.getElementById('onlineurl') as HTMLInputElement | null)?.value ?? session?.url ?? `ws://${location.hostname || 'localhost'}:8787`;
  const name = (document.getElementById('onlinename') as HTMLInputElement | null)?.value ?? session?.name ?? 'Player';
  const host = inRoom && online.host;
  onlineEl.innerHTML = `<div class="panel settings-box" role="dialog" aria-label="Online game">
    <header><h2>Online game</h2><button type="button" class="x" data-close aria-label="Close">✕</button></header>
    <section>
      <label>Server <input id="onlineurl" value="${esc(url)}" ${inRoom ? 'disabled' : ''} /></label>
      <label>Name <input id="onlinename" value="${esc(name)}" maxlength="24" ${inRoom ? 'disabled' : ''} /></label>
      ${inRoom ? '' : `<div class="row"><button type="button" data-act="create">Create room</button>
        <input id="onlineroom" placeholder="Code" size="6" aria-label="Room code" /> <button type="button" data-act="join">Join</button></div>
        ${session ? `<div class="row"><button type="button" data-act="rejoin">Rejoin (room ${esc(session.room)})</button>
          <button type="button" data-act="forget">Forget</button></div>` : ''}`}
      <p class="hint">${onlineStatus || `Start the server with <code>npm run server</code>. Everyone needs the same game version (${esc(online.version)}).`}</p>
    </section>
    ${inRoom ? `<section><h3>Players</h3><ol>${lobbyPlayers.map((p) => `<li>${esc(p.name)}${p.seat === online.seat ? ' (you)' : ''}</li>`).join('')}</ol>
      ${host ? `<label>Time limit per turn <select id="onlinetimer">
          ${[[0, 'off'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes'], [600, '10 minutes']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select></label>
        <label>Resume save game <select id="onlinesave"><option value="">– new game (settings from the header bar) –</option>
          ${knownSaves.map((sv) => `<option value="${esc(sv.slot)}">${esc(sv.label)} · turn ${sv.turn}</option>`).join('')}</select></label>
        <button type="button" data-act="start">Start game</button>`
        : '<p class="hint">Waiting for the host to start …</p>'}</section>` : ''}
  </div>`;
  onlineEl.hidden = false;
}
onlineEl.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  if (t === onlineEl || t.closest('[data-close]')) {
    onlineEl.hidden = true;
    return;
  }
  const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!act) return;
  const url = (document.getElementById('onlineurl') as HTMLInputElement).value;
  const name = (document.getElementById('onlinename') as HTMLInputElement).value || 'Player';
  try {
    if (act === 'create' || act === 'join') {
      await online.connect(url, name);
      if (act === 'create') {
        online.create();
        worker.postMessage({ type: 'listSaves' });
      } else online.join((document.getElementById('onlineroom') as HTMLInputElement).value.trim());
    } else if (act === 'rejoin') {
      const session = savedSession();
      if (session) await online.rejoin(session);
    } else if (act === 'forget') {
      clearSession();
      renderOnline('');
    } else if (act === 'start') {
      startTurnSeconds = Number((document.getElementById('onlinetimer') as HTMLSelectElement).value);
      const slot = (document.getElementById('onlinesave') as HTMLSelectElement).value;
      if (slot) worker.postMessage({ type: 'snapshot', purpose: 'start', slot });
      else online.start(hud.currentOptions(), undefined, startTurnSeconds);
    }
  } catch (err) {
    renderOnline(err instanceof Error ? err.message : String(err));
  }
});

/** Remaining time of the turn (time limit) next to the turn display. */
const timerEl = document.getElementById('turntimer')!;
function updateTimer(): void {
  const left = Math.max(0, Math.ceil((turnDeadline - Date.now()) / 1000));
  timerEl.hidden = !onlineGame || !turnDeadline;
  timerEl.textContent = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  timerEl.classList.toggle('low', left <= 15);
}
setInterval(updateTimer, 1000);

/** Chat in the online game. */
const chat = {
  el: document.getElementById('chat')!,
  log: document.getElementById('chatlog')!,
  show() {
    this.el.hidden = false;
  },
  add(name: string, text: string, own: boolean) {
    const li = document.createElement('li');
    const who = document.createElement('b');
    who.textContent = own ? 'You' : name;
    li.append(who, `: ${text}`);
    this.log.append(li);
    while (this.log.children.length > 50) this.log.firstElementChild?.remove();
    this.log.scrollTop = this.log.scrollHeight;
    if (!own) sound.play('click');
  },
};
document.getElementById('chatform')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('chatinput') as HTMLInputElement;
  const text = input.value.trim();
  if (text) online.chat(text);
  input.value = '';
});

// --- Hotseat handoff ------------------------------------------------------------------
const handoffEl = document.getElementById('handoff')!;
handoffEl.addEventListener('click', () => (handoffEl.hidden = true));
function showHandoff(v: GameView): void {
  const name = v.players.find((p) => p.id === v.human)?.name ?? 'Next player';
  handoffEl.innerHTML = `<div class="panel victory-box"><h2>${name}'s turn</h2>
    <p>Turn ${v.turn}. Pass the device on – everyone else, please look away.</p><button type="button">Continue</button></div>`;
  handoffEl.hidden = false;
}

let map: GameMap | null = null;
let view: GameView | null = null;
let selected = -1;
let moveMode = false;
let busy = false;
let hoverTile = -1;
let revealAll = false;
let mapStats = '';

const hud = new Hud();
const minimap = new Minimap(document.getElementById('minimap') as HTMLCanvasElement, (x, y) => renderer.centerOn(x, y));
const ui = new GameUi({
  onEndTurn: endTurnOrChooseResearch,
  onAction: (action, unitId) => runAction(action, unitId),
  onSelectUnit: (id) => selectUnit(id, false),
  onSave: save,
  onOpenLoad: () => send({ type: 'listSaves' }),
  onLoad: (slot) => {
    if (confirmDiscard()) send({ type: 'load', slot });
  },
  onExport: () => {
    if (view) worker.postMessage({ type: 'snapshot', purpose: 'export' });
  },
  onImport: importText,
  onRate: (rate) => send({ type: 'command', command: { type: 'setRate', rate } }),
  onEventClick: (tile) => {
    if (tile < 0) {
      techPanel.show();
      return;
    }
    renderer.centerOnTile(tile);
    const c = cityAtTile(tile);
    if (c?.own) openCity(c.id);
  },
  onOpenTech: () => techPanel.toggle(),
  onOpenDiplomacy: () => diploPanel.toggle(),
  onIdleCity: openNextIdleCity,
});
const techPanel = new TechPanel((tech) => send({ type: 'command', command: { type: 'research', tech } }));
const diploPanel = new DiploPanel({
  onDeclareWar: (civ) => command({ type: 'command', command: { type: 'declareWar', target: civ } }),
  onPropose: (civ, proposal) => command({ type: 'command', command: { type: 'propose', target: civ, proposal } }),
  onRespond: (id, accept) => command({ type: 'command', command: { type: 'respond', proposal: id, accept } }),
  onCancelAlliance: (civ) => command({ type: 'command', command: { type: 'cancelAlliance', target: civ } }),
});
// Emblems in the diplomacy window: civilization slot from the game view (raiders without an emblem)
diploPanel.slotOf = (id) => {
  const p = view?.players.find((x) => x.id === id);
  return p && !p.barbarian ? p.slot : undefined;
};
// Leader portrait in the diplomacy window, image credit in the title
diploPanel.faceOf = (id) => {
  const p = view?.players.find((x) => x.id === id);
  const ruler = p && !p.barbarian ? leaderOf(p) : undefined;
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  return url && img ? { url, credit: `${ruler!.name} – image: ${img.artist}, ${img.license}` } : undefined;
};
const doctrinePanel = new DoctrinePanel(
  (doctrine) => command({ type: 'command', command: { type: 'setDoctrine', doctrine } }),
  (tenet) => command({ type: 'command', command: { type: 'foundReligion', tenet } }),
);
let victoryShown = false;
const victoryEl = document.getElementById('victory')!;
victoryEl.addEventListener('click', (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (act === 'continue') victoryEl.hidden = true;
  else if (act === 'new') {
    victoryEl.hidden = true;
    hud.openDialog(); // choose settings for the next game
  }
});

function showVictory(v: GameView['victory']): void {
  if (victoryShown || !view) return;
  const lost = !v.humanAlive;
  if (!v.winner && !lost) return;
  victoryShown = true;
  const won = v.winner && v.winner.player === view.human;
  const winnerName = v.winner ? (view.players.find((p) => p.id === v.winner!.player)?.name ?? '?') : '';
  victoryEl.innerHTML = `<div class="panel victory-box">
    <h2>${won ? '🏆 Victory!' : '⚑ Defeat'}</h2>
    <p>${won ? `${VICTORY_NAMES[v.winner!.type]} in turn ${v.winner!.turn}.` : lost ? 'Your civilization has been destroyed.' : `${winnerName} wins by ${VICTORY_NAMES[v.winner!.type]}.`}</p>
    <ol>${v.ranking.map((r) => `<li>${r.name} – ${r.score} points</li>`).join('')}</ol>
    <div><button type="button" data-act="continue">Keep playing</button> <button type="button" data-act="new">New game</button></div>
  </div>`;
  victoryEl.hidden = false;
}
// Farewell of a defeated leader: when a civilization is eliminated, its leader says goodbye (out of respect).
// Several eliminations in one turn are shown one after another.
const farewellEl = document.getElementById('farewell')!;
const farewellQueue: { eliminated: number; by?: number }[] = [];
farewellEl.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('[data-act="close"]')) return;
  farewellEl.hidden = true;
  showNextFarewell();
});

function queueFarewells(events: { player: number; eliminated?: number; by?: number }[]): void {
  if (!view) return;
  for (const e of events) {
    if (e.eliminated === undefined || e.player !== view.human || e.eliminated === view.human) continue;
    if (!farewellQueue.some((f) => f.eliminated === e.eliminated)) farewellQueue.push({ eliminated: e.eliminated, by: e.by });
  }
  if (farewellEl.hidden) showNextFarewell();
}

function showNextFarewell(): void {
  const next = farewellQueue.shift();
  const p = next && view?.players.find((x) => x.id === next.eliminated);
  if (!next || !p || !view) return;
  const ruler = leaderOf(p);
  const name = p.leader ?? ruler?.name ?? p.name;
  const winner = next.by !== undefined ? view.players.find((x) => x.id === next.by) : undefined;
  const speech = farewellSpeech(name, ruler, {
    you: next.by === view.human,
    raiders: winner?.barbarian,
    people: winner && !winner.barbarian ? (winner.human ? winner.name : (peopleOf(winner)?.people ?? winner.name)) : undefined,
  });
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  const face = url
    ? `<img class="leader-face big" src="${url}" alt="" title="${esc(img ? `${ruler!.name} – image: ${img.artist}, ${img.license}` : name)}">`
    : '<span class="leader-face big none" aria-hidden="true">⚑</span>';
  farewellEl.innerHTML = `<div class="panel farewell-box">
    ${face}
    <div>
      <h2>${esc(name)}</h2>
      <p class="farewell-sub">${esc(p.name)} – the last city has fallen</p>
      <blockquote>“${esc(speech)}”</blockquote>
      <button type="button" data-act="close">Farewell</button>
    </div>
  </div>`;
  farewellEl.hidden = false;
  farewellEl.querySelector<HTMLButtonElement>('[data-act="close"]')?.focus();
}
const cityPanel = new CityPanel({
  onClose: closeCity,
  onBuild: (item, append) => {
    const id = cityPanel.openCityId;
    if (id >= 0) command({ type: 'command', command: { type: 'build', city: id, item, append } });
  },
  onUnqueue: (index) => {
    const id = cityPanel.openCityId;
    if (id >= 0) command({ type: 'command', command: { type: 'unqueue', city: id, index } });
  },
  onSelectUnit: (unitId) => {
    closeCity();
    selectUnit(unitId, false);
  },
});
const renderer = new GameRenderer(document.getElementById('game')!, {
  onHover: (i, x, y) => {
    if (i !== hoverTile) {
      hoverTile = i;
      // While the city view is open, the city panel occupies the left side.
      track('Mouse over tile (path preview)', () => {
        if (cityPanel.openCityId < 0) hud.hoverTile(map, fogForUi(), i);
        updatePathPreview();
      });
    }
    track('Combat preview', () => updateCombatTooltip(x, y));
  },
  onClick: (tile) => track('Click on tile', () => handleClick(tile)),
  onRightClick: (tile) => track('Right-click on tile', () => {
    const u = selectedUnit();
    if (u && isOwn(u)) moveOrAttack(u, tile);
  }),
  onFrame: () => {
    if (renderer.lastRenderMs > 200) note(`⚠ slow frame ${Math.round(renderer.lastRenderMs)} ms`);
    minimap.draw(renderer.viewRect());
    hud.setStats(`${mapStats} · Frame ${renderer.lastRenderMs.toFixed(1)} ms`);
  },
});
await renderer.init();

// --- Sound, settings, tutorial, handbook (M9) ------------------------------------
const sound = new SoundEngine();
let settings = loadSettings();
function applySettings(s: Settings): void {
  settings = s;
  sound.apply(s);
  setAnimationSpeed(s.animations);
  renderer.effects.enabled = s.animations !== 'off';
  renderer.setDetailed(s.graphics === 'detailed');
  renderer.setQuality(s.graphicsQuality);
  renderer.setUnitStyle(s.unitStyle);
  globe?.setAnimate(s.animations !== 'off');
  if (s.titleGlobeOff) hideTitleBackdrop();
  updateTitleBackground();
  document.body.classList.toggle('high-contrast', s.highContrast);
  document.body.classList.toggle('large-text', s.largeText);
  setColorblind(s.colorblind);
  if (view) {
    renderer.redrawColors(view.units, view.human, view.cities, view.tileOwner, view.camps);
    minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
    showCivName(view); // emblem and color dot follow the color scheme (color vision setting)
  }
  if (s.tutorial && view && tutorialIdle) {
    tutorialIdle = false;
    tutorial.begin(view);
  }
}
/** Earth behind the title screen (only until the first game, then released). */
let globe: TitleGlobe | null = null;
/** Earth is currently loading (don't create it twice if the setting is toggled quickly). */
let globeLoading = false;

/**
 * Title screen: show the earth from orbit (can be turned off: setting "Turn off the 3D earth in the main menu").
 * Load only after the first frame so the menu appears immediately.
 */
function showTitleBackdrop(): void {
  if (globe || globeLoading || !title.visible || settings.titleGlobeOff) return;
  globeLoading = true;
  requestAnimationFrame(() => setTimeout(() => void (async () => {
    try {
      const { TitleGlobe } = await import('./render/globe');
      const g = await TitleGlobe.create(document.getElementById('globe') as HTMLCanvasElement);
      // the game has started in the meantime or the globe was turned off
      if (!title.visible || settings.titleGlobeOff) return g.destroy();
      globe = g;
      g.setAnimate(settings.animations !== 'off');
      title.setBackdrop(g);
    } catch (e) {
      note(`Title screen backdrop missing: ${String(e)}`); // purely decorative – the menu works anyway
    } finally {
      globeLoading = false;
    }
  })(), 0));
}

/** Turn off the earth and free GPU memory. */
function hideTitleBackdrop(): void {
  title.setBackdrop(null);
  globe?.destroy();
  globe = null;
}

/** Hex grid with contour lines already drawn? (once per session is enough) */
let topoDrawn = false;

/** Background of the visible title screen: 3D earth or, if turned off, hex grid with contour lines. */
function updateTitleBackground(): void {
  if (!title.visible) return;
  if (!settings.titleGlobeOff) {
    showTitleBackdrop();
    return;
  }
  if (topoDrawn) return;
  topoDrawn = true;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  // Draw for the largest window size (CSS scales via "cover") so enlarging reveals nothing.
  const w = Math.min(Math.round(Math.max(screen.width, innerWidth) * scale), 3840);
  const h = Math.min(Math.round(Math.max(screen.height, innerHeight) * scale), 2400);
  const url = track('Draw menu background', () => hexTopoUrl(w, h, scale));
  if (url) document.getElementById('title')!.style.backgroundImage = `url(${url})`;
}

let tutorialIdle = true;
const tutorial = new Tutorial(() => {
  tutorialIdle = true;
  settings = { ...settings, tutorial: false };
  saveSettings(settings);
});
const keymap = new Keymap();
/** Settings dialog is waiting for a new key – then no game actions. */
let keyCapture = false;
const settingsPanel = new SettingsPanel(settings, applySettings, keymap, (capturing) => {
  keyCapture = capturing;
  if (!capturing) renderKeyHints();
});
document.getElementById('settingsbtn')!.addEventListener('click', () => settingsPanel.toggle());
const handbookEl = document.getElementById('handbook')!;
const title = new TitleScreen({
  onNew: () => hud.openDialog(),
  onLoad: (slot) => send({ type: 'load', slot }),
  onImport: importText,
  onHandbook: () => void toggleHandbook(),
  onSettings: () => settingsPanel.toggle(),
});
// Leaving setup without starting: back to the title screen as long as no game is running.
hud.onDialogClosed = () => {
  if (!view && onlineEl.hidden) title.show();
};
async function toggleHandbook(): Promise<void> {
  if (!handbookEl.hidden) {
    handbookEl.hidden = true;
    return;
  }
  const { openHandbook } = await import('./ui/handbook');
  // Unit images as on the map: selected style, in your own color in the game.
  openHandbook(handbookEl, { unitStyle: settings.unitStyle, ...(view ? { color: playerColor(view.human) } : {}) });
}
document.getElementById('handbookbtn')!.addEventListener('click', () => void toggleHandbook());
document.getElementById('mainmenubtn')!.addEventListener('click', toMainMenu);

/**
 * To the main menu: single-player and hotseat games are saved first (autosave), "Continue" resumes exactly here.
 * Online the room is left after confirmation. The game stays in the worker until another one is loaded or started.
 */
function toMainMenu(): void {
  if (view && onlineGame) {
    if (!confirmDialog('Leave the online game and go to the main menu?')) return;
    onlineGame = false;
    online.close();
    chat.el.hidden = true;
    turnDeadline = 0;
  } else if (view) worker.postMessage({ type: 'save', slot: 'auto', label: 'Autosave' });
  closeCity();
  selectUnit(-1, false);
  ui.hideEvents();
  techPanel.hide();
  diploPanel.hide();
  doctrinePanel.hide();
  handbookEl.hidden = true;
  title.show();
  updateTitleBackground();
  // List only after saving so that "Continue" shows the new state (the worker works in order).
  worker.postMessage({ type: 'listSaves' });
}
// Audio may only start after user input; clicks on buttons sound quietly.
const unlockAudio = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) sound.play('click');
});
applySettings(settings);
// Nested tooltips everywhere (technology tree, civilization choice, handbook …)
installTooltips();

// --- Helpers ------------------------------------------------------------------

function fogForUi(): Uint8Array | null {
  return revealAll ? null : (view?.fog ?? null);
}

function isOwn(u: UnitView): boolean {
  return !!view && u.owner === view.human;
}

function selectedUnit(): UnitView | undefined {
  return view?.units.find((u) => u.id === selected);
}

function isReady(u: UnitView): boolean {
  return isOwn(u) && u.moves > 0 && u.orders === Orders.None;
}

function readyUnits(): UnitView[] {
  return (view?.units ?? []).filter(isReady).sort((a, b) => a.id - b.id);
}

function stackAt(tile: number): UnitView[] {
  return (view?.units ?? []).filter((u) => u.tile === tile);
}

function cityAtTile(tile: number): CityView | undefined {
  return view?.cities.find((c) => c.tile === tile);
}

function knows(tech: number): boolean {
  return !!view && view.research.known.includes(tech);
}

/** Worker jobs whose technology is known, with a blocking reason (same rules as in the worker). */
function jobOptions(u: UnitView): JobOption[] {
  if (!map || !view || !UNIT_TYPES[u.type].canWork) return [];
  return ALL_JOBS.filter((j) => knows(jobTech(j))).map((job) => ({
    job,
    turns: jobTurns(job),
    blocker: jobBlocker(map!, view!.tileOwner, u.owner, u.tile, job, knows),
  }));
}

/** Apply changed map layers to the local map; returns the changed tiles. */
function applyLayers(layers: GameView['layers']): number[] {
  if (!map) return [];
  const changed: number[] = [];
  for (let i = 0; i < layers.road.length; i++) {
    if (map.improvement[i] !== layers.improvement[i] || map.road[i] !== layers.road[i] || map.feature[i] !== layers.feature[i] ||
      map.terrain[i] !== layers.terrain[i] || map.pollution[i] !== layers.pollution[i]) {
      changed.push(i);
    }
  }
  map.improvement.set(layers.improvement);
  map.road.set(layers.road);
  map.feature.set(layers.feature);
  map.terrain.set(layers.terrain);
  map.pollution.set(layers.pollution);
  return changed;
}

/** null = founding a city possible, otherwise the reason (same check as in the worker). */
function foundBlocker(u: UnitView): string | null {
  if (!map || !view || !UNIT_TYPES[u.type].canFound) return 'This unit cannot found a city';
  return foundingBlockerAt(map, view.cities.map((c) => c.tile), view.tileOwner, u.owner, u.tile);
}

// --- City view ------------------------------------------------------------------

function openCity(id: number): void {
  const c = view?.cities.find((x) => x.id === id);
  if (!c?.own) return;
  selectUnit(-1, false);
  renderer.setSelectedTile(-1);
  hud.unpin();
  ui.hideEvents();
  cityPanel.show(c, stackAt(c.tile).filter(isOwn));
  renderer.setCityFocus(c);
  if (!renderer.isTileOnScreen(c.tile, 200)) renderer.centerOnTile(c.tile);
}

function closeCity(): void {
  cityPanel.hide();
  renderer.setCityFocus(null);
}

/**
 * Automatic end of turn (setting). After every command and at the start of a turn it checks whether anything is left to do.
 * Real reasons to stop (waiting unit, city without anything to build, no research goal, offer, victory) are announced;
 * open windows, running commands and animations only postpone it.
 */
let autoEndTimer = 0;
function scheduleAutoEnd(delayMs: number): void {
  window.clearTimeout(autoEndTimer);
  if (!settings.autoEndTurn || !view) return;
  autoEndTimer = window.setTimeout(tryAutoEndTurn, delayMs);
}
/** Reason why the turn may not end by itself, or null. */
function autoEndBlocker(v: GameView): string | null {
  if (readyUnits().length) return 'unit waiting';
  if (v.victory.winner) return 'victory';
  if (v.diplomacy.pending.length) return 'open offer';
  if (researchMissing(v)) return 'no research goal chosen';
  const idle = idleCities(v)[0];
  return idle ? `${idle.name} builds nothing` : null;
}

/** Own cities without a build order (in a fixed order). */
function idleCities(v: GameView): CityView[] {
  return v.cities.filter((c) => c.owner === v.human && c.own && !c.own.queue.length);
}

/** Cycle to the next city without a build order (after the one currently open), move the map there, open the city window. */
function openNextIdleCity(): void {
  if (!view) return;
  const idle = idleCities(view);
  if (!idle.length) return;
  const at = idle.findIndex((c) => c.id === cityPanel.openCityId);
  const next = idle[(at + 1) % idle.length];
  renderer.centerOnTile(next.tile);
  openCity(next.id);
}
/** Last reported reason (report only once per turn). */
let autoEndNotice = '';
function tryAutoEndTurn(): void {
  if (!settings.autoEndTurn || !view) return;
  const blocker = autoEndBlocker(view);
  if (blocker) {
    const key = `${view.turn}:${blocker}`;
    if (blocker !== 'unit waiting' && blocker !== 'victory' && key !== autoEndNotice) {
      autoEndNotice = key;
      ui.toast(`Turn does not end automatically: ${blocker}`);
    }
    return;
  }
  // The player is still busy or something is running: check again later.
  const uiOpen = cityPanel.openCityId >= 0 || techPanel.open || diploPanel.open || doctrinePanel.open || settingsPanel.open ||
    !handoffEl.hidden || !victoryEl.hidden || !handbookEl.hidden;
  if (busy || uiOpen || renderer.animating) {
    scheduleAutoEnd(400);
    return;
  }
  endTurn();
}

function refreshCityPanel(): void {
  const id = cityPanel.openCityId;
  if (id < 0) return;
  const c = view?.cities.find((x) => x.id === id);
  if (c?.own) {
    cityPanel.show(c, stackAt(c.tile).filter(isOwn));
    renderer.setCityFocus(c);
  } else closeCity();
}

/** Own civilization (leader, name, color) at the top of the turn panel. */
function showCivName(v: GameView): void {
  const me = v.players.find((p) => p.id === v.human);
  showCivBadge(me && { name: me.name, leader: me.leader, slot: me.slot, ruler: me.ruler, color: playerColor(me.id) });
}

/** Load a save game or scenario from a file – recognized by the file marker. */
function importText(text: string): void {
  if (onlineGame) {
    ui.toast('Not possible in an online game – resume via "Online …"', 'error');
    return;
  }
  if (!confirmDiscard()) return;
  if (text.includes('"iv4ever-scenario"')) startScenario(text);
  else worker.postMessage({ type: 'loadData', data: text });
}

function confirmDiscard(): boolean {
  // From the main menu the game is already saved (see toMainMenu).
  return !view || view.turn <= 1 || title.visible || confirmDialog('The current game will be discarded. Continue?');
}

// --- Selection -------------------------------------------------------------------

function selectUnit(id: number, center: boolean): void {
  selected = id;
  moveMode = false;
  const u = selectedUnit();
  if (!u) {
    selected = -1;
    renderer.setSelectedUnit(-1, -1);
    ui.showUnits([], null, 0);
    updatePathPreview();
    return;
  }
  if (cityPanel.openCityId >= 0) closeCity();
  renderer.setSelectedUnit(u.id, u.tile);
  renderer.setSelectedTile(-1);
  hud.unpin();
  ui.showUnits(stackAt(u.tile), u, view!.human, foundBlocker(u), isOwn(u) ? jobOptions(u) : []);
  if (center && !renderer.isTileOnScreen(u.tile)) renderer.centerOnTile(u.tile);
  updatePathPreview();
}

/** Next unit that needs an order (after the current one, cyclic). */
function selectNext(): void {
  const ready = readyUnits();
  if (!ready.length) {
    selectUnit(-1, false);
    return;
  }
  const next = ready.find((u) => u.id > selected) ?? ready[0];
  selectUnit(next.id, true);
}

function handleClick(tile: number): void {
  if (tile < 0 || !view || !map) return;
  const u = selectedUnit();
  if (moveMode && u && isOwn(u)) {
    moveOrAttack(u, tile);
    return;
  }
  // City view open: a click on one of the city's own tiles locks it as worked.
  const open = view.cities.find((c) => c.id === cityPanel.openCityId);
  if (open?.own && open.own.workable.includes(tile)) {
    command({ type: 'command', command: { type: 'toggleTile', city: open.id, tile } });
    return;
  }
  const city = cityAtTile(tile);
  const visibleStack = (revealAll || view.fog[tile] === 2) ? stackAt(tile) : [];
  // Own city: a click opens the city; further clicks cycle through the units in it and then back to the city.
  if (city?.own) {
    const ownHere = visibleStack.filter(isOwn);
    const idx = u && u.tile === tile ? ownHere.findIndex((x) => x.id === u.id) : -1;
    const cityOpen = cityPanel.openCityId === city.id;
    if (!ownHere.length || (!cityOpen && idx < 0) || idx === ownHere.length - 1) {
      openCity(city.id);
      return;
    }
    if (cityOpen) closeCity();
    selectUnit((idx < 0 ? (ownHere.find(isReady) ?? ownHere[0]) : ownHere[idx + 1]).id, false);
    return;
  }
  if (cityPanel.openCityId >= 0) closeCity();
  // Selected own unit: a click on a reachable free tile moves it there (like a right click).
  // Attacks stay with the right click or move mode so a click never starts a fight by accident.
  if (u && isOwn(u) && u.moves > 0 && !UNIT_TYPES[u.type].air && !visibleStack.length && !city && !hasEnemyTarget(u, tile) &&
      tile !== u.tile && previewPath(u, tile)) {
    moveOrAttack(u, tile);
    return;
  }
  if (visibleStack.length) {
    // Another click on the same stack cycles through the units.
    const idx = visibleStack.findIndex((x) => x.id === selected);
    const pick = idx >= 0 ? visibleStack[(idx + 1) % visibleStack.length] : (visibleStack.find(isReady) ?? visibleStack[0]);
    selectUnit(pick.id, false);
    return;
  }
  selectUnit(-1, false);
  renderer.setSelectedTile(tile);
  hud.selectTile(map, fogForUi(), tile);
}

function updatePathPreview(): void {
  const u = selectedUnit();
  // Aircraft have no path: mission or rebase is shown by the hint at the mouse pointer.
  if (!u || !isOwn(u) || !map || !view || hoverTile < 0 || hoverTile === u.tile || UNIT_TYPES[u.type].air) {
    renderer.setPath(-1, null, null);
    return;
  }
  const res = previewPath(u, hoverTile);
  renderer.setPath(u.tile, res?.tiles ?? null, res?.turns ?? null);
}

/** Path of an own unit to the tile from the UI's point of view (preview and click-to-move). */
function previewPath(u: UnitView, target: number): ReturnType<typeof findPath> {
  if (!map || !view) return null;
  const fog = view.fog;
  const foreign = new Set(view.units.filter((x) => x.owner !== view!.human).map((x) => x.tile));
  for (const c of view.cities) if (c.owner !== view.human) foreign.add(c.tile);
  // In peace without open borders foreign territory is closed.
  const closedBorders = new Set(view.diplomacy.civs.filter((c) => !c.war && !c.openBorders).map((c) => c.id));
  // Own transports on water with a free slot (for boarding).
  const transports = new Set<number>();
  for (const s of view.units) {
    const cap = UNIT_TYPES[s.type].cargo ?? 0;
    if (s.owner !== view.human || !cap || !isWater(map.terrain[s.tile])) continue;
    if (view.units.filter((x) => x.carriedBy === s.id).length < cap) transports.add(s.tile);
  }
  return findPath({
    map,
    from: u.tile,
    to: target,
    maxMoves: u.maxMoves,
    movesLeft: u.moves,
    cost: unitCost({
      map,
      type: u.type,
      isKnown: (i) => fog[i] > 0,
      isBlocked: (i) => foreign.has(i) || closedBorders.has(view!.tileOwner[i]),
      ownCities: new Set(view.cities.filter((c) => c.owner === view!.human).map((c) => c.tile)),
      transports,
      roadCost: roadStepCost(knows(TechId.Engineering), knows(TechId.Railroad)),
      navigation: knows(TechId.Navigation),
    }),
    limit: 6000,
  });
}

// --- Commands ---------------------------------------------------------------------

function command(cmd: Parameters<typeof send>[0]): void {
  if (busy) return;
  busy = true;
  ui.setBusy(true);
  send(cmd);
}

// --- Combat ------------------------------------------------------------------------------

const combatEl = document.getElementById('combat')!;

function fighter(u: UnitView): Fighter {
  return { type: u.type, hp: u.hp, rank: u.rank, awards: u.awards, fortified: u.orders === Orders.Fortify || u.orders === Orders.Sentry };
}

/** Visible enemy target on the tile? (units, city or camp) */
function hasEnemyTarget(u: UnitView, tile: number): boolean {
  if (!view || view.fog[tile] !== 2) return false;
  if (view.units.some((x) => x.tile === tile && x.owner !== u.owner)) return true;
  const c = cityAtTile(tile);
  return (!!c && c.owner !== u.owner) || view.camps.includes(tile);
}

/** Same rules as attackBlocker in the worker, from the UI's point of view. */
function attackProblem(u: UnitView, tile: number): string | null {
  if (!map) return 'No map';
  const t = UNIT_TYPES[u.type];
  if (t.strength <= 0 && t.ranged <= 0) return 'This unit cannot attack';
  if (u.moves <= 0) return 'No movement left';
  const dist0 = tileDistance(map, u.tile, tile);
  if (t.air) {
    if (u.moves <= 0) return 'This aircraft has already flown a mission this turn';
    if (dist0 > t.range) return `Out of range (operational radius ${t.range} tiles)`;
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0 && !UNIT_TYPES[x.type].air)) {
      return 'No target – air strikes hit units';
    }
    return null;
  }
  if (u.carriedBy) return 'Cannot attack from aboard a ship';
  const water = isWater(map.terrain[tile]);
  if (t.naval && !water) return 'Ships only attack ships at sea';
  if (!t.naval && water) return 'Ships at sea can only attack ships';
  const dist = tileDistance(map, u.tile, tile);
  if (t.ranged > 0) {
    if (dist > t.range) return `Out of range (${t.range} tiles)`;
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0)) {
      return 'No target for a ranged attack';
    }
    return null;
  }
  return dist === 1 ? null : 'Move next to the target first';
}

function predictionFor(u: UnitView, tile: number) {
  if (!map || !view) return null;
  const t = UNIT_TYPES[u.type];
  const ranged = t.ranged > 0;
  // Aircraft on the ground never defend; air strikes hit land and naval units.
  const defenders = view.units.filter(
    (x) => x.tile === tile && x.owner !== u.owner && !x.carriedBy && !UNIT_TYPES[x.type].air && (t.air || !!UNIT_TYPES[x.type].naval === !!t.naval),
  );
  const city = cityAtTile(tile);
  const bf: Battlefield = { map, attackerTile: u.tile, defenderTile: tile, cityDefense: city ? city.defense : null };
  const att = fighter(u);
  const k = bestDefender(defenders.map(fighter), att, bf, ranged);
  if (k < 0) return { defender: null, prediction: null };
  return { defender: defenders[k], prediction: predictCombat(att, fighter(defenders[k]), bf, ranged) };
}

function updateCombatTooltip(x: number, y: number): void {
  const u = selectedUnit();
  if (!u || !isOwn(u) || hoverTile < 0 || !hasEnemyTarget(u, hoverTile) || cityPanel.openCityId >= 0) {
    combatEl.hidden = true;
    return;
  }
  const problem = attackProblem(u, hoverTile);
  // Units without combat strength (workers, settlers …) cannot attack – don't compute a chance of victory.
  const ut = UNIT_TYPES[u.type];
  const p = ut.strength > 0 || ut.ranged > 0 ? predictionFor(u, hoverTile) : null;
  let html: string;
  if (ut.strength <= 0 && ut.ranged <= 0) {
    // The hint "cannot attack" follows below from attackProblem.
    html = `<div class="odds bad">No attack possible</div>`;
  } else if (p && p.prediction && p.defender) {
    const pr = p.prediction;
    const pct = Math.round(pr.win * 100);
    const cls = pr.win >= 0.7 ? 'good' : pr.win >= 0.4 ? 'mid' : 'bad';
    html = `<div class="odds ${cls}">${pct}% victory</div>
      <small>${UNIT_TYPES[u.type].name} ${pr.attack.toFixed(1)} vs. ${UNIT_TYPES[p.defender.type].name} ${pr.defense.toFixed(1)}</small>
      <small>Damage: enemy −${pr.dmgDef[0]}–${pr.dmgDef[1]}${pr.dmgAtt[1] ? ` · own −${pr.dmgAtt[0]}–${pr.dmgAtt[1]}` : ' · no return damage'}</small>
      ${pr.loss > 0 ? `<small>Risk of falling: ${Math.round(pr.loss * 100)}%</small>` : ''}`;
  } else {
    html = `<div class="odds good">No defender</div><small>${cityAtTile(hoverTile) ? 'city will be captured' : view!.camps.includes(hoverTile) ? 'camp will be destroyed' : 'units will be captured'}</small>`;
  }
  if (UNIT_TYPES[u.type].air) {
    const threats = airThreats(u, hoverTile);
    html += threats ? `<small class="bad">Interception risk: ${threats}</small>` : '<small>No known defenses</small>';
  }
  if (problem) html += `<small class="bad">${problem}</small>`;
  combatEl.innerHTML = html;
  combatEl.hidden = false;
  combatEl.style.left = `${Math.min(window.innerWidth - 220, x + 16)}px`;
  combatEl.style.top = `${Math.min(window.innerHeight - 120, y + 16)}px`;
}

/** Owner on the target with whom there is no war (for the war confirmation), otherwise -1. */
function peacefulOwnerAt(u: UnitView, tile: number): number {
  if (!view) return -1;
  const owners = new Set(view.units.filter((x) => x.tile === tile && x.owner !== u.owner).map((x) => x.owner));
  const c = cityAtTile(tile);
  if (c && c.owner !== u.owner) owners.add(c.owner);
  for (const o of owners) {
    if (o === view.barbarian) continue;
    const rel = view.diplomacy.civs.find((x) => x.id === o);
    if (!rel || !rel.war) return o;
  }
  return -1;
}

/** Visible enemy air defense against an attack on `tile` (text) – fighters within radius, anti-air nearby. */
function airThreats(u: UnitView, tile: number): string {
  if (!map || !view) return '';
  const hostile = new Set([view.barbarian, ...view.diplomacy.civs.filter((c) => c.war).map((c) => c.id)]);
  let jets = 0;
  let flak = 0;
  for (const x of view.units) {
    if (x.owner === u.owner || !hostile.has(x.owner)) continue;
    const t = UNIT_TYPES[x.type];
    const d = tileDistance(map, x.tile, tile);
    if (t.interceptor && d <= t.range) jets++;
    else if (t.antiAir && d <= t.antiAir) flak++;
  }
  return [jets ? `${jets} fighter${jets > 1 ? 's' : ''}` : '', flak ? `${flak} anti-air` : ''].filter(Boolean).join(', ');
}

function moveOrAttack(u: UnitView, tile: number): void {
  if (UNIT_TYPES[u.type].air) {
    moveMode = false;
    if (!hasEnemyTarget(u, tile)) {
      // Rebase into an own city or onto an own carrier (the worker checks the rules).
      command({ type: 'command', command: { type: 'rebase', unit: u.id, target: tile } });
      return;
    }
    const problem = attackProblem(u, tile);
    if (problem) {
      ui.toast(problem, 'error');
      return;
    }
    const peaceful = peacefulOwnerAt(u, tile);
    if (peaceful >= 0) {
      const civ = view!.players.find((p) => p.id === peaceful)?.name ?? 'this civilization';
      if (!confirmDialog(`You are at peace with ${civ}. Declare war and attack?`)) return;
      send({ type: 'command', command: { type: 'declareWar', target: peaceful } });
    }
    combatEl.hidden = true;
    command({ type: 'command', command: { type: 'airStrike', unit: u.id, target: tile } });
    return;
  }
  if (hasEnemyTarget(u, tile)) {
    moveMode = false;
    const problem = attackProblem(u, tile);
    if (problem) {
      ui.toast(problem, 'error');
      return;
    }
    const peaceful = peacefulOwnerAt(u, tile);
    if (peaceful >= 0) {
      const civ = view!.players.find((p) => p.id === peaceful)?.name ?? 'this civilization';
      if (!confirmDialog(`You are at peace with ${civ}. Declare war and attack?`)) return;
      send({ type: 'command', command: { type: 'declareWar', target: peaceful } });
    }
    combatEl.hidden = true;
    command({ type: 'command', command: { type: 'attack', unit: u.id, target: tile } });
    return;
  }
  moveTo(u, tile);
}

function moveTo(u: UnitView, tile: number): void {
  moveMode = false;
  if (tile === u.tile) return;
  command({ type: 'command', command: { type: 'move', unit: u.id, target: tile } });
}

function runAction(action: UnitAction, unitId: number): void {
  const u = view?.units.find((x) => x.id === unitId);
  if (!u || !isOwn(u)) return;
  switch (action) {
    case 'moveMode':
      if (selected !== u.id) selectUnit(u.id, false);
      moveMode = !moveMode;
      if (moveMode) ui.toast('Click the target (Esc cancels)');
      break;
    case 'fortify':
      command({ type: 'command', command: { type: 'fortify', unit: u.id } });
      break;
    case 'wake':
      command({ type: 'command', command: { type: 'wake', unit: u.id } });
      break;
    case 'explore':
      command({ type: 'command', command: { type: 'explore', unit: u.id } });
      break;
    case 'automate':
      command({ type: 'command', command: { type: 'automate', unit: u.id } });
      break;
    case 'skip':
      command({ type: 'command', command: { type: 'skip', unit: u.id } });
      break;
    case 'sentry':
      command({ type: 'command', command: { type: 'sentry', unit: u.id } });
      break;
    case 'disband':
      if (confirmDialog('Really disband this unit?')) command({ type: 'command', command: { type: 'disband', unit: u.id } });
      break;
    default: {
      if (action.startsWith('award:')) {
        command({ type: 'command', command: { type: 'award', unit: u.id, award: Number(action.slice(6)) } });
      } else if (action.startsWith('job:')) {
        const job = action.slice(4) as Parameters<typeof jobTurns>[0];
        command({ type: 'command', command: { type: 'work', unit: u.id, job } });
      }
      break;
    }
    case 'load':
      command({ type: 'command', command: { type: 'load', unit: u.id } });
      break;
    case 'route':
      command({ type: 'command', command: { type: 'establishRoute', unit: u.id } });
      break;
    case 'spread':
      command({ type: 'command', command: { type: 'spreadReligion', unit: u.id } });
      break;
    case 'found': {
      const blocker = foundBlocker(u);
      if (blocker) ui.toast(blocker, 'error');
      else command({ type: 'command', command: { type: 'found', unit: u.id } });
      break;
    }
  }
}

function endTurn(): void {
  if (!view) return;
  selectUnit(-1, false);
  closeCity();
  command({ type: 'endTurn' });
}

/** No research goal chosen (and still something to research)? */
function researchMissing(v: GameView): boolean {
  return v.research.current < 0 && v.research.known.length < TECHS.length;
}

/** Turn button/key: without a research goal go to the technology tree first, otherwise end the turn. */
function endTurnOrChooseResearch(): void {
  if (view && researchMissing(view)) techPanel.show();
  else endTurn();
}

/** Offer the save game as a file (export). */
function downloadSave(data: string, turn: number): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `iv4ever-turn-${turn}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function save(): void {
  if (onlineGame) {
    // In online games the host saves; resume via "Online …" → "Resume save game".
    if (!online.host) {
      ui.toast('In online games the host saves', 'error');
      return;
    }
    if (view) worker.postMessage({ type: 'save', slot: `online-${online.room}`, label: `Online ${online.room}` });
    return;
  }
  if (view) send({ type: 'save', slot: 'quick', label: 'Quicksave' });
}

// --- Messages from the worker ------------------------------------------------------

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  // Crash log: record the worker's trail; every other message is an answer.
  if (msg.type === 'diagCrumb') return onWorkerCrumb(msg.crumb);
  workerAnswered();
  const reason = msg.type === 'view' ? ` (${msg.reason})` : '';
  track(`Message ${msg.type}${reason}`, () => onWorkerMessage(msg));
};

function onWorkerMessage(msg: FromWorker): void {

  switch (msg.type) {
    case 'mapReady': {
      map = msg.map;
      view = null;
      selected = -1;
      victoryShown = false;
      closeCity();
      const t0 = performance.now();
      renderer.setMap(map);
      minimap.setMap(map);
      hud.showOptions(msg.options);
      mapStats = `${map.width}×${map.height} · generation ${msg.genMs.toFixed(0)} ms · build ${(performance.now() - t0).toFixed(0)} ms`;
      break;
    }
    case 'view': {
      const prevSelected = selected;
      view = msg.view;
      title.hide();
      hideTitleBackdrop();
      // Set colors before any drawing (borders, cities, units).
      setPlayerSlots(view.players.map((p) => p.color ?? p.slot));
      showCivName(view);
      const me = view.players.find((p) => p.id === view!.human);
      setCityPanelPeople(me?.slot, me?.ruler);
      // Unit images in tooltips: configured style, own color.
      setTooltipUnitLook(settings.unitStyle, playerColor(view.human));
      setBarbarianId(view.barbarian);
      busy = false;
      ui.setBusy(false);
      const changedTiles = applyLayers(view.layers);
      hud.knows = knows;
      renderer.setFog(view.fog);
      renderer.refreshTiles(changedTiles);
      techPanel.update(view.research);
      diploPanel.update(view.diplomacy, view.victory);
      doctrinePanel.update(view.doctrines.active, view.doctrines.upheaval, view.research.known, view.religion);
      ui.setDiplomacy(view.diplomacy.pending.length);
      if (view.victory.winner && !victoryShown) sound.play('victory');
      showVictory(view.victory);
      // Sound and effects as feedback
      if (msg.combats.length) {
        sound.play('hit');
        for (const c of msg.combats) renderer.showCombat(c.from, c.tile, c.dmgAtt, c.dmgDef);
      } else if (msg.foundedCity !== undefined) sound.play('found');
      else if (msg.reason === 'turn') sound.play(msg.events.some((e) => e.text.startsWith('Researched')) ? 'tech' : 'turn');
      else if (msg.moves.some((m) => m.owner === view!.human)) sound.play('move');
      if (msg.reason === 'new' && settings.tutorial && tutorialIdle) {
        tutorialIdle = false;
        tutorial.begin(view);
      } else tutorial.update(view);
      if (msg.reason === 'command' && msg.events.length) ui.toast(msg.events[msg.events.length - 1].text);
      ui.setResearch(TechPanel.summary(view.research), researchMissing(view));
      renderer.setCities(view.cities, view.tileOwner, view.camps);
      // Own attacks: briefly show the result.
      for (const c of msg.combats) {
        if (c.attackerOwner !== view.human || msg.reason !== 'command') continue;
        const text = c.capturedCity
          ? `${c.capturedCity} captured!`
          : c.destroyedCamp
            ? 'Camp destroyed!'
            : c.defenderDied
              ? `Victory! ${c.defenderType !== null ? UNIT_TYPES[c.defenderType].name : 'Enemy'} defeated`
              : c.attackerDied
                ? `Defeat – ${UNIT_TYPES[c.attackerType].name} fell`
                : `Enemy −${c.dmgDef} HP${c.dmgAtt ? `, own −${c.dmgAtt} HP` : ''}`;
        ui.toast(text, c.attackerDied ? 'error' : 'info');
      }
      const animMs = renderer.setUnits(view.units, view.human, msg.moves, msg.reason === 'turn' || msg.reason === 'handoff');
      // After commands and at the start of a turn (not after loading/restarting): continue automatically if appropriate once the animations are done.
      if (msg.reason === 'command' || msg.reason === 'turn' || msg.reason === 'handoff') scheduleAutoEnd(animMs + 500);
      minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
      ui.setTurn(view.turn, readyUnits().length);
      ui.setIdleCities(idleCities(view).length);
      ui.setEconomy(view.economy);
      if (msg.reason === 'turn' || msg.reason === 'new' || msg.reason === 'load') ui.showEvents(msg.events);
      if (msg.reason === 'turn' || msg.reason === 'command' || msg.reason === 'handoff') queueFarewells(msg.events);
      if (msg.foundedCity !== undefined) {
        openCity(msg.foundedCity);
        break;
      }
      if (cityPanel.openCityId >= 0) {
        refreshCityPanel();
        break;
      }

      if (msg.reason === 'waiting') {
        ui.setBusy(true);
        ui.toast(`Waiting for ${view.waitingFor.length} other player${view.waitingFor.length > 1 ? 's' : ''} …`);
        break;
      }
      if (msg.reason === 'handoff') {
        showHandoff(view);
        ui.showEvents(msg.events.filter((e) => e.player === view!.human));
      }
      if (msg.reason === 'new' || msg.reason === 'load' || msg.reason === 'handoff') {
        selected = -1;
        const first = readyUnits()[0] ?? view.units.find(isOwn);
        if (first) {
          renderer.centerOnTile(first.tile);
          selectUnit(first.id, false);
        }
        break;
      }
      const u = view.units.find((x) => x.id === prevSelected);
      if (msg.reason === 'command' && u && isReady(u)) {
        selectUnit(u.id, false);
      } else {
        // The selected unit is done – switch to the next one after the animation.
        if (u) selectUnit(u.id, false);
        else selectUnit(-1, false);
        window.setTimeout(() => {
          if (selected === prevSelected || selected === -1) selectNext();
        }, animMs);
      }
      break;
    }
    case 'saves':
      knownSaves = msg.saves;
      if (title.visible) title.setSaves(msg.saves);
      else if (!onlineEl.hidden) renderOnline();
      else ui.showSaves(msg.saves);
      break;
    case 'snapshot':
      if (msg.purpose === 'start') online.start(hud.currentOptions(), msg.data, startTurnSeconds);
      else if (msg.purpose === 'resync') online.resync(msg.data, resyncUpto);
      else downloadSave(msg.data, msg.turn);
      break;
    case 'hash':
      if (onlineGame) online.hash(msg.turn, msg.hash);
      break;
    case 'notice':
      if (msg.level === 'error') sound.play('error');
      ui.toast(msg.text, msg.level);
      if (msg.level === 'error') {
        busy = false;
        ui.setBusy(false);
      }
      break;
  }
}

hud.confirmDiscard = confirmDiscard;

function startScenario(text: string): void {
  const options = hud.currentOptions();
  if (options.mode === 'online') {
    ui.toast('Scenarios are not available online (yet) – please choose single player or hotseat', 'error');
    return;
  }
  onlineGame = false;
  online.close();
  chat.el.hidden = true;
  turnDeadline = 0;
  worker.postMessage({ type: 'newScenario', data: text, options });
}
hud.onNewMap = (options) => {
  if (options.mode === 'online') {
    renderOnline();
    return;
  }
  onlineGame = false;
  online.close();
  chat.el.hidden = true;
  turnDeadline = 0;
  worker.postMessage({ type: 'newGame', options });
};

// --- Keyboard ---------------------------------------------------------------------

// --- Map cursor (keyboard and screen readers) -----------------------------------------
let cursorTile = -1;
const announcer = document.getElementById('announcer')!;
function announce(text: string): void {
  // The same text twice in a row should be read out again.
  announcer.textContent = '';
  requestAnimationFrame(() => (announcer.textContent = text));
}
function moveCursor(tile: number): void {
  if (!map || !view || tile < 0) return;
  cursorTile = tile;
  renderer.setSelectedTile(tile);
  renderer.centerOnTile(tile);
  announce(describeTile(map, view, tile, knows));
}
function toggleCursor(): void {
  if (cursorTile >= 0) {
    cursorTile = -1;
    announce('Map cursor off');
    return;
  }
  const u = selectedUnit();
  const start = u?.tile ?? view?.cities.find((c) => c.owner === view?.human)?.tile ?? view?.units.find(isOwn)?.tile ?? 0;
  announce('Map cursor on: arrow keys move, Enter selects or moves the selected unit, Escape exits.');
  setTimeout(() => moveCursor(start), 600);
}
/** Arrow keys in cursor mode: row up/down, column left/right (world wrap respected). */
function cursorStep(key: string): boolean {
  if (cursorTile < 0 || !map) return false;
  const c = cursorTile % map.width;
  const r = (cursorTile / map.width) | 0;
  const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key];
  if (!d) return false;
  const next = tileAt(map, c + d[0], r + d[1]);
  if (next >= 0) moveCursor(next);
  return true;
}
function cursorEnter(): void {
  if (cursorTile < 0 || !view) return;
  const u = selectedUnit();
  if (u && isOwn(u) && u.tile !== cursorTile) {
    // Send the selected unit to the tile (or attack) – like a right click.
    moveOrAttack(u, cursorTile);
    return;
  }
  handleClick(cursorTile);
  const sel = selectedUnit();
  if (sel) announce(`${UNIT_TYPES[sel.type].name} selected. Move the cursor and press Enter to send it there.`);
}

window.addEventListener('keydown', (e) => track(`Key ${e.key}`, () => onKeyDown(e)));

function onKeyDown(e: KeyboardEvent): void {
  if (keyCapture) return;
  if (title.visible || !view) return; // title screen: no game keys
  if (isTyping(e)) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    save();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const u = selectedUnit();
  if (import.meta.env.DEV && e.shiftKey && e.key.toLowerCase() === 'p' && u) {
    send({ type: 'debugRaider', tile: u.tile });
    return;
  }
  // The map cursor captures arrow keys, Enter and Escape.
  if (cursorTile >= 0) {
    if (cursorStep(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      cursorEnter();
      return;
    }
    if (e.key === 'Escape') {
      toggleCursor();
      return;
    }
  }
  if (e.key === 'Escape') {
    if (doctrinePanel.open) doctrinePanel.hide();
    else if (diploPanel.open) diploPanel.hide();
    else if (techPanel.open) techPanel.hide();
    else if (cityPanel.openCityId >= 0) closeCity();
    else if (moveMode) moveMode = false;
    else if (selected >= 0) selectUnit(-1, false);
    else {
      renderer.setSelectedTile(-1);
      hud.unpin();
    }
    return;
  }
  // Debug only on the dev server and never in online games (there it would be a peek behind the fog).
  if (e.key.toLowerCase() === 'x' && !e.shiftKey && import.meta.env.DEV && view?.mode !== 'online') {
    revealAll = renderer.toggleRevealAll();
    if (view) minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
    ui.toast(revealAll ? 'Debug: map revealed' : 'Debug: fog back on');
    return;
  }
  const action = keymap.action(e);
  if (!action) return;
  const own = u && isOwn(u);
  switch (action) {
    case 'endTurn':
      e.preventDefault();
      if (!busy) endTurnOrChooseResearch();
      break;
    case 'skip':
      e.preventDefault();
      if (own) runAction('skip', u.id);
      break;
    case 'nextUnit':
      e.preventDefault();
      selectNext();
      break;
    case 'disband':
      if (own) runAction('disband', u.id);
      break;
    case 'fortify':
      if (own) runAction(u.auto || u.orders === Orders.Fortify || u.orders === Orders.Sentry || u.orders === Orders.Goto || u.orders === Orders.Explore ? 'wake' : 'fortify', u.id);
      break;
    case 'sentry':
      if (own) runAction(u.orders === Orders.Sentry ? 'wake' : 'sentry', u.id);
      break;
    case 'moveMode':
      if (own) runAction('moveMode', u.id);
      break;
    case 'explore':
      if (own && !UNIT_TYPES[u.type].air) runAction('explore', u.id);
      break;
    case 'automate':
      if (own && UNIT_TYPES[u.type].canWork && !u.auto) runAction('automate', u.id);
      break;
    case 'found':
      if (own) runAction('found', u.id);
      break;
    case 'load':
      if (own && UNIT_TYPES[u.type].cargo) runAction('load', u.id);
      break;
    case 'route':
      if (own && UNIT_TYPES[u.type].trade) runAction('route', u.id);
      break;
    case 'spread':
      if (own && UNIT_TYPES[u.type].missionary) runAction('spread', u.id);
      break;
    case 'center': {
      const target = u ?? view?.units.find(isOwn);
      if (target) renderer.centerOnTile(target.tile);
      break;
    }
    case 'grid':
      renderer.toggleGrid();
      break;
    case 'resources':
      renderer.toggleResources();
      break;
    case 'techs':
      techPanel.toggle();
      break;
    case 'diplomacy':
      diploPanel.toggle();
      break;
    case 'doctrines':
      doctrinePanel.toggle();
      break;
    case 'handbook':
      e.preventDefault();
      void toggleHandbook();
      break;
    case 'newMap':
      hud.openDialog();
      break;
    case 'cursorMode':
      toggleCursor();
      break;
  }
}

/** Key bindings: the camera follows the bindings (except in cursor mode), the help line and tooltips show the current keys. */
renderer.panKey = (e) => {
  if (cursorTile >= 0 || e.altKey) return null;
  const a = keymap.action(e);
  return a === 'panUp' ? 'up' : a === 'panDown' ? 'down' : a === 'panLeft' ? 'left' : a === 'panRight' ? 'right' : null;
};
function renderKeyHints(): void {
  const k = (a: KeyAction) => keymap.label(a);
  document.getElementById('help')!.textContent =
    `Drag / ${k('panUp')}${k('panLeft')}${k('panDown')}${k('panRight')}: map · wheel: zoom · click: select or move the selected unit · right-click or ${k('moveMode')}: move/attack · ` +
    `${k('skip')}: skip · ${k('fortify')}: fortify · ${k('explore')}: explore · ${k('found')}: found city · ${k('nextUnit')}: next unit · ${k('endTurn')}: end turn · ` +
    `${k('techs')}: technologies · ${k('diplomacy')}: diplomacy · ${k('doctrines')}: doctrines · ${k('handbook')}: handbook · ${k('cursorMode')}: map cursor · change keys: ⚙`;
  document.getElementById('diplobtn')!.title = `Diplomacy and victory conditions (${k('diplomacy')})`;
  document.getElementById('research')!.title = `Technologies (${k('techs')})`;
}
renderKeyHints();

// From the map editor "Play": the scenario is waiting in the session.
const pendingScenario = new URLSearchParams(location.search).has('scenario') ? sessionStorage.getItem(SCENARIO_STORAGE) : null;
if (pendingScenario) {
  history.replaceState(null, '', location.pathname);
  startScenario(pendingScenario);
} else if (new URLSearchParams(location.search).has('quickstart')) {
  // Straight into the game (development, automated tests).
  hud.requestNewMap(false, false);
} else {
  title.show();
  updateTitleBackground();
  worker.postMessage({ type: 'listSaves' });
}

// Hide the loading screen (index.html): stylesheet and UI are ready now; remove it afterwards.
document.body.classList.add('ready');
setTimeout(() => document.getElementById('boot')?.remove(), 500);
