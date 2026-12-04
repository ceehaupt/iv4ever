import './style.css';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, victoryName } from './ui/gameChrome';
import { installGameHud } from './ui/gameHud';
import { actionModalOpen, cancelActionModal, confirmAction, showCopyLink } from './ui/actionModal';
import { EventNotifications } from './ui/eventNotifications';
import { EventLog } from './ui/eventLog';
import { SCENARIO_STORAGE } from './editor/shared';
import type { CityView, FromWorker, GameView, Msg, SeatKey, SessionInfo, ToWorker, UnitView } from './protocol';
import { say, setMsgContext } from './i18n/say';
import { type Lang, lang, setLang, t } from './i18n';
import { translateDom } from './i18n/dom';
import { msg } from './i18n/msg';
import { displayName, leaderOfName } from './i18n/render';
import { leaderName, peopleName, unitName } from './i18n/rules';
import { GameRenderer, isTyping } from './render/renderer';
import { foundingBlockerAt, type TurnEvent } from './sim/city';
import { type Battlefield, bestDefender, type Fighter, predictCombat } from './sim/combat';
import { tileDistance } from './sim/hex';
import { playerColor, setBarbarianId, setPlayerSlots } from './render/palette';
import { visibleFigureStyles } from './render/unitFigureStyle';
import { setPortraitStyle } from './render/unitPortrait';
import { Orders } from './sim/game';
import { UNIT_TYPES } from './sim/rules/units';
import { leaderOf, PERSONAS } from './sim/rules/leaders';
import { techUnlockHtml } from './ui/glossary';
import { CityPanel, setCityPanelPeople } from './ui/cityPanel';
import { showCivBadge } from './ui/civBadge';
import { leaderBio, leaderImageUrl } from './ui/leaderBios';
import { farewellSpeech } from './ui/farewell';
import { installTooltips, setTooltipUnitLook } from './ui/tooltip';
import { type GameMap, MAP_FIELDS } from './sim/map';
import { findPath, roadStepCost } from './sim/path';
import { unitCost } from './sim/naval';
import { isWater } from './sim/rules/terrain';
import { TechId, TECHS } from './sim/rules/techs';
import { jobBlocker, jobsFor, jobTech, jobTurns } from './sim/work';
import { canPillage, pillageTileBlocker, pillageUnitBlocker } from './sim/pillage';
import { TechPanel } from './ui/techPanel';
import { DiploPanel } from './ui/diploPanel';
import { DoctrinePanel } from './ui/doctrinePanel';
import { SoundEngine } from './audio/sound';
import { loadSettings, saveSettings, type Settings, SettingsPanel } from './ui/settings';
import { Tutorial } from './ui/tutorial';
import { type GameBackend, LocalBackend, ServerBackend } from './net/backend';
import { forgetGame, inviteLink, loadIdentity, rememberSeat, seatLink, seatOf, setName, takeLinkFromUrl } from './net/identity';
import { formatLeft, OnlinePanel } from './ui/onlinePanel';
import { setAnimationSpeed } from './render/unitLayer';
import { setColorblind } from './render/palette';
import { GameUi, type JobOption, type UnitAction } from './ui/gameUi';
import { Hud } from './ui/hud';
import { TitleScreen } from './ui/titleScreen';
import type { TitleGlobe } from './render/globe';
import { hexTopoUrl } from './render/titleBackground';
import { Minimap } from './ui/minimap';
import { type KeyAction, Keymap } from './ui/keymap';
import { describeTile } from './ui/describe';
import { tileAt } from './sim/hex';
import { initDiag, memoryMb, note, onWorkerCrumb, track, workerAnswered, workerRequested } from './diag/diag';

/**
 * Control on the main thread: selection, input, path preview. The game state itself
 * lives in the worker; here there is only the human player's view (GameView).
 */
// Static texts of index.html in the chosen language (before the panels read their markup).
translateDom();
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
/** Game on the game server active? Then game actions go there, not to the local worker. */
let serverGame = false;
const local = new LocalBackend(worker);
let active: GameBackend = local;
const send = (msg: ToWorker) => {
  note(`Task ${msg.type}${msg.type === 'command' ? ` ${msg.command.type}` : ''}`);
  if (msg.type === 'command' || msg.type === 'endTurn') {
    if (active.kind === 'local') workerRequested();
    active.act(msg.type === 'command' ? { type: 'command', command: msg.command } : { type: 'endTurn' });
    return;
  }
  // Everything else (saving, loading, new game …) is local: leave a running server game for it.
  if (msg.type === 'newGame' || msg.type === 'newScenario' || msg.type === 'load' || msg.type === 'loadData') leaveServerGame();
  worker.postMessage(msg);
};

// --- Online (game server) ---------------------------------------------------------------------
/** End of the turn time (ms since 1970), 0 = none. */
let turnDeadline = 0;
/** Own seat in the opened server game. */
let mySeat = -1;
/** Turn ended, others are still moving (server game). */
let waitingForOthers = false;
/** Connection state of the other players (for notices when they come and go). */
let presence = new Map<number, boolean>();

const onlinePanel = new OnlinePanel({
  onName: (name) => setName(name),
  onRefresh: () => {
    server.connect()
      .then(() => server.send({ t: 'games', seats: loadIdentity().games }))
      .catch((e: unknown) => onlinePanel.setStatus(e instanceof Error ? e.message : String(e)));
  },
  onCreate: (o, turnSeconds) => {
    const name = onlineName();
    if (!name) return;
    const choice = { leader: o.leader, ruler: o.ruler, color: o.color, leaderName: o.leaderName, peopleName: o.peopleName };
    onlinePanel.setStatus(t('online.creating'));
    server.send({ t: 'create', name, options: { ...o, mode: 'online' }, turnSeconds, choice });
  },
  onJoin: (code) => {
    const name = onlineName();
    if (!name) return;
    if (!/^[A-Z2-9]{8}$/.test(code)) {
      onlinePanel.setStatus(t('online.codeLength'));
      return;
    }
    server.send({ t: 'join', gameId: code, name });
  },
  onOpen: (gameId) => {
    const key = seatOf(gameId);
    if (!key) return;
    onlinePanel.setStatus(t('online.opening'));
    server.open(key);
  },
  onForget: async (gameId) => {
    if (!await confirmAction({ title: t('confirm.removeGame'), message: t('confirm.removeGameText'), confirmLabel: t('confirm.removeGameOk'), cancelLabel: t('confirm.removeGameCancel'), danger: true })) return;
    forgetGame(gameId);
    onlinePanel.games = onlinePanel.games.filter((g) => g.gameId !== gameId);
    onlinePanel.render();
  },
  onCopySeatLink: (gameId) => {
    const key = seatOf(gameId);
    if (key) copyText(seatLink(key), t('online.seatLinkCopied'));
  },
  onCopyInvite: (gameId) => copyText(inviteLink(gameId), t('online.inviteCopied')),
  onSeat: (choice) => server.send({ t: 'seat', choice }),
  onSettings: (options, turnSeconds) => server.send({ t: 'settings', options, turnSeconds }),
  onChat: (text) => server.send({ t: 'chat', text }),
  onStart: () => server.send({ t: 'start' }),
  onLeave: () => {
    onlinePanel.lobby = null;
    leaveServerGame();
    onlinePanel.setChat([]);
    onlinePanel.show();
  },
  onMenu: () => {
    if (serverGame) leaveServerGame();
    if (onlinePanel.lobby) {
      onlinePanel.lobby = null;
      leaveServerGame();
      onlinePanel.setChat([]);
    }
    title.show();
    updateTitleBackground();
  },
  onResign: async () => {
    if (await confirmAction({ title: t('confirm.resign'), message: t('confirm.resignText'), confirmLabel: t('confirm.resignOk'), cancelLabel: t('confirm.keepPlaying'), danger: true })) server.send({ t: 'resign' });
  },
  onHandOver: (seat) => server.send({ t: 'handOver', seat }),
});

onlinePanel.name = loadIdentity().name;
/** Links are staged at the main menu; entering online play is always a player's action. */
let pendingOnlineLink = takeLinkFromUrl(true);
if (pendingOnlineLink.seat) rememberSeat(pendingOnlineLink.seat);
onlinePanel.code = pendingOnlineLink.join ?? '';

const server = new ServerBackend(ServerBackend.defaultUrl(), {
  onHost: (msg) => {
    // Map of a server game: from now on the server is the host.
    if (msg.type === 'mapReady') enterServerGame();
    if (!serverGame) return;
    onHostMessage(msg);
  },
  onGameList: (games) => {
    onlinePanel.games = games;
    onlinePanel.setStatus(games.some((g) => g.yourTurn) ? t('online.yourTurnSomewhere') : '');
  },
  onJoined: (key) => {
    rememberSeat(key);
    onlinePanel.setStatus('');
  },
  onLobby: (lobby) => {
    if (serverGame) leaveServerGame();
    onlinePanel.lobby = lobby;
    onlinePanel.session = null;
    if (!onlinePanel.open) onlinePanel.show();
    else onlinePanel.render();
  },
  onChat: (line) => {
    onlinePanel.addChat(line);
    chat.add(line.name, line.text, line.seat === mySeat);
  },
  onChatLog: (lines) => {
    onlinePanel.setChat(lines);
    chat.clear();
    for (const l of lines) chat.add(l.name, l.text, l.seat === mySeat, true);
  },
  onClosed: (reason) => {
    cancelActionModal();
    ui.toast(say(reason), 'error');
    onlinePanel.lobby = null;
    leaveServerGame();
    onlinePanel.show();
  },
  onError: (code, m) => {
    const text = say(m);
    onlinePanel.setStatus(text);
    if (code === 'version') ui.toast(text, 'error');
    else if (serverGame || !onlinePanel.open) ui.toast(text, 'error');
    if (code !== 'rate' && busy) {
      busy = false;
      ui.setBusy(waitingForOthers);
    }
  },
  onConnection: (state) => {
    onlinePanel.connected = state === 'open';
    if (onlinePanel.open) onlinePanel.render();
    if (!serverGame) return;
    if (state === 'lost') ui.toast(t('toast.connectionLost'), 'error');
    else ui.toast(t('toast.reconnected'));
  },
}, __APP_VERSION__);

function onlineName(): string | null {
  const name = onlinePanel.name.trim();
  if (!name) {
    onlinePanel.setStatus(t('online.enterName'));
    (document.getElementById('onlinename') as HTMLInputElement | null)?.focus();
    return null;
  }
  return name;
}

function copyText(text: string, done: string): void {
  const copied = () => { ui.toast(done); onlinePanel.setStatus(done); };
  if (navigator.clipboard) void navigator.clipboard.writeText(text).then(copied, () => showCopyLink(text));
  else void showCopyLink(text);
}

/** The server game takes over the display (map and views come from the server). */
function enterServerGame(): void {
  serverGame = true;
  active = server;
  waitingForOthers = false;
  presence = new Map();
  onlinePanel.lobby = null;
  onlinePanel.hide();
  title.hide();
  chat.show();
  setOnlineControls(true);
}

/** Leave the server game (local game, overview, closed). The game itself continues on the server. */
function leaveServerGame(): void {
  if (!serverGame) {
    if (server.current) server.leave();
    return;
  }
  serverGame = false;
  eventNotifications.reset();
  eventLog.reset();
  active = local;
  server.leave();
  onlinePanel.session = null;
  mySeat = -1;
  turnDeadline = 0;
  waitingForOthers = false;
  chat.el.hidden = true;
  chat.clear();
  setOnlineControls(false);
  updateTimer();
  view = null;
  selectUnit(-1, false);
  closeCity();
  title.show();
  updateTitleBackground();
}

/** Local save files cannot represent a server game; its player menu replaces them. */
function setOnlineControls(online: boolean): void {
  document.getElementById('onlineplayersbtn')!.hidden = !online;
  document.getElementById('save')!.hidden = online;
  document.getElementById('load')!.hidden = online;
  document.getElementById('saves')!.hidden = true;
}

/** Running server game: seats, turn time, other players coming and going. */
function onSession(info: SessionInfo): void {
  onlinePanel.session = info;
  mySeat = info.seat;
  turnDeadline = info.deadline;
  updateTimer();
  document.getElementById('onlineplayersbtn')!.innerHTML = `${gameIcon('players')}<span>${escapeUi(t('ui.playersCount', { online: info.seats.filter((s) => s.connected).length, total: info.seats.length }))}</span>`;
  for (const s of info.seats) {
    const before = presence.get(s.seat);
    if (before !== undefined && before !== s.connected && s.seat !== info.seat && !s.ai) {
      ui.toast(s.connected ? t('toast.playerBack', { name: s.name }) : t('toast.playerLeft', { name: s.name }));
    }
    presence.set(s.seat, s.connected);
  }
  if (onlinePanel.open) onlinePanel.render();
}

/** Remaining time of the turn (time limit) next to the turn display. */
const timerEl = document.getElementById('turntimer')!;
function updateTimer(): void {
  const left = turnDeadline - Date.now();
  timerEl.hidden = !serverGame || !turnDeadline;
  timerEl.textContent = `⏱ ${formatLeft(left)}`;
  timerEl.classList.toggle('low', left <= 15_000);
}
setInterval(updateTimer, 1000);

/** Chat in the online game. */
const chat = {
  el: document.getElementById('chat')!,
  log: document.getElementById('chatlog')!,
  show() {
    this.el.hidden = false;
  },
  clear() {
    this.log.replaceChildren();
  },
  add(name: string, text: string, own: boolean, quiet = false) {
    const li = document.createElement('li');
    const who = document.createElement('b');
    who.textContent = own ? t('ui.you') : name;
    li.append(who, `: ${text}`);
    this.log.append(li);
    while (this.log.children.length > 50) this.log.firstElementChild?.remove();
    this.log.scrollTop = this.log.scrollHeight;
    if (!own && !quiet) sound.play('click');
  },
};
document.getElementById('chatform')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('chatinput') as HTMLInputElement;
  const text = input.value.trim();
  if (text && serverGame) server.send({ t: 'chat', text });
  input.value = '';
});

// --- Hotseat handoff ------------------------------------------------------------------
const handoffEl = document.getElementById('handoff')!;
handoffEl.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-handoff-continue]')) handoffEl.hidden = true; });
function showHandoff(v: GameView): void {
  const me = v.players.find((p) => p.id === v.human);
  const name = me ? displayName(me) : t('handoff.nextPlayer');
  handoffEl.innerHTML = `<div class="panel victory-box ui-dialog">${gameHeader(t('handoff.title', { name }), t('handoff.subtitle'), 'players', false)}<div class="window-content"><p>${escapeUi(t('handoff.text', { turn: v.turn }))}</p></div><footer class="ui-footer"><button type="button" class="primary" data-handoff-continue>${escapeUi(t('handoff.continue'))}</button></footer></div>`;
  handoffEl.hidden = false;
  handoffEl.querySelector<HTMLElement>('button')?.focus();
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
installGameHud();
const minimap = new Minimap(document.getElementById('minimap') as HTMLCanvasElement, (x, y) => renderer.centerOn(x, y));
const ui = new GameUi({
  onEndTurn: endTurnOrChooseResearch,
  onAction: (action, unitId) => runAction(action, unitId),
  onSelectUnit: (id) => selectUnit(id, false),
  onSave: save,
  onOpenLoad: () => send({ type: 'listSaves' }),
  onLoad: async (slot) => {
    if (await confirmDiscard()) send({ type: 'load', slot });
  },
  onDelete: (slot, label) => void deleteSave(slot, label),
  onExport: () => {
    // Server games live only on the server (the browser doesn't know the whole game).
    if (serverGame) ui.toast(t('toast.noExportOnline'), 'error');
    else if (view) worker.postMessage({ type: 'snapshot', purpose: 'export' });
  },
  onImport: importText,
  onRate: (rate) => send({ type: 'command', command: { type: 'setRate', rate } }),
  onEventClick: (tile) => {
    if (tile < 0) {
      if (view && researchMissing(view)) techPanel.showChoice();
      else techPanel.show();
      return;
    }
    renderer.centerOnTile(tile);
    const c = cityAtTile(tile);
    if (c?.own) openCity(c.id);
  },
  onOpenTech: () => toggleResearch(),
  onOpenDiplomacy: () => diploPanel.toggle(),
  onIdleCity: openNextIdleCity,
});
const techPanel = new TechPanel((tech) => send({ type: 'command', command: { type: 'research', tech } }));
const diploPanel = new DiploPanel({
  onDeclareWar: (civ) => command({ type: 'command', command: { type: 'declareWar', target: civ } }),
  onPropose: (civ, proposal) => command({ type: 'command', command: { type: 'propose', target: civ, proposal } }),
  onRespond: (id, accept) => command({ type: 'command', command: { type: 'respond', proposal: id, accept } }),
  onCounter: (id, counter) => command({ type: 'command', command: { type: 'respond', proposal: id, accept: false, counter } }),
  onCancelAlliance: (civ) => command({ type: 'command', command: { type: 'cancelAlliance', target: civ } }),
  onGift: (cs, gold) => command({ type: 'command', command: { type: 'giftGold', target: cs, amount: gold } }),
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
  return url && img ? { url, credit: t('ui.imageCredit', { name: leaderName(p!.slot ?? 0, p!.ruler ?? 0), artist: img.artist, license: img.license }) } : undefined;
};
// Names in the diplomacy window in the reader's language (civilization by slot, custom names as chosen)
diploPanel.nameOf = (id) => {
  const p = view?.players.find((x) => x.id === id);
  return p ? displayName(p) : undefined;
};
diploPanel.leaderNameOf = (id) => {
  const p = view?.players.find((x) => x.id === id);
  return p ? leaderOfName(p) || undefined : undefined;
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
  const winnerView = v.winner ? view.players.find((p) => p.id === v.winner!.player) : undefined;
  const winnerName = winnerView ? displayName(winnerView) : '?';
  const rankName = (r: { id: number; name: string }) => {
    if (r.id === view!.human) return t('ui.you');
    const p = view!.players.find((x) => x.id === r.id);
    return p ? displayName(p) : r.name;
  };
  const text = won ? t('victory.won', { victory: victoryName(v.winner!.type), turn: v.winner!.turn })
    : lost ? t('victory.destroyed')
      : t('victory.otherWon', { name: winnerName, victory: victoryName(v.winner!.type) });
  victoryEl.innerHTML = `<div class="panel victory-box ui-dialog">
    ${gameHeader(won ? t('victory.victory') : t('victory.defeat'), t('victory.subtitle'), 'trophy').replace('data-close', 'data-close data-act="continue"')}
    <div class="window-content"><p>${escapeUi(text)}</p>
    <ol>${v.ranking.map((r) => `<li>${escapeUi(rankName(r))} <strong>${r.score}</strong> ${escapeUi(t('victory.points', { n: r.score }))}</li>`).join('')}</ol></div>
    <footer class="ui-footer"><button type="button" data-act="continue">${escapeUi(t('confirm.keepPlaying'))}</button><button type="button" class="primary" data-act="new">${escapeUi(t('newGame.title'))}</button></footer>
  </div>`;
  victoryEl.hidden = false;
  victoryEl.querySelector<HTMLElement>('.ui-close')?.focus();
}
// Farewell of a defeated leader: when a civilization is eliminated, its leader says goodbye (out of respect).
// Several eliminations in one turn are shown one after another.
const farewellEl = document.getElementById('farewell')!;
bindWindowFocus(farewellEl);
const farewellQueue: { eliminated: number; by?: number }[] = [];
farewellEl.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('[data-act="close"]')) return;
  if (farewellEl.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
  farewellEl.hidden = true;
  showNextFarewell();
});

function queueFarewells(events: { player: number; eliminated?: number; by?: number }[]): void {
  if (!view) return;
  for (const e of events) {
    if (e.eliminated === undefined || e.player !== view.human || e.eliminated === view.human) continue;
    // City-states have no leader to say goodbye.
    if (view.players.find((x) => x.id === e.eliminated)?.cityState) continue;
    if (!farewellQueue.some((f) => f.eliminated === e.eliminated)) farewellQueue.push({ eliminated: e.eliminated, by: e.by });
  }
  if (farewellEl.hidden) showNextFarewell();
}

function showNextFarewell(): void {
  const next = farewellQueue.shift();
  const p = next && view?.players.find((x) => x.id === next.eliminated);
  if (!next || !p || !view) return;
  const ruler = leaderOf(p);
  const ownLeader = p.slot !== undefined ? leaderName(p.slot, p.ruler ?? 0) : undefined;
  const name = leaderOfName(p) || displayName(p);
  const winner = next.by !== undefined ? view.players.find((x) => x.id === next.by) : undefined;
  // The variant is picked by the (English) leader name, so it is the same in every language.
  const speech = farewellSpeech(ruler?.name ?? p.leader ?? p.name, ruler, {
    you: next.by === view.human,
    raiders: winner?.barbarian,
    people: winner && !winner.barbarian ? (winner.human || winner.slot === undefined ? displayName(winner) : peopleName(winner.slot)) : undefined,
  });
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  const face = url
    ? `<img class="leader-face big" src="${url}" alt="" title="${escapeUi(img ? t('ui.imageCredit', { name: ownLeader ?? name, artist: img.artist, license: img.license }) : name)}">`
    : '<span class="leader-face big none" aria-hidden="true">⚑</span>';
  farewellEl.innerHTML = `<div class="panel farewell-box ui-dialog">
    ${gameHeader(name, t('ui.farewellSubtitle', { people: displayName(p) }), 'players', false)}
    <div class="window-content"><div class="farewell-profile">${face}<blockquote>${escapeUi(t('ui.quote', { text: speech }))}</blockquote></div></div>
    <footer class="ui-footer"><button type="button" class="primary" data-act="close">${escapeUi(t('ui.farewell'))}</button></footer>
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
  onBuy: () => {
    const id = cityPanel.openCityId;
    if (id >= 0) command({ type: 'command', command: { type: 'buy', city: id } });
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
    hud.setStats(t('hud.frameStats', { stats: mapStats, ms: renderer.lastRenderMs.toFixed(1) }));
  },
});
await renderer.init();
window.addEventListener('resize', () => {
  if (innerWidth <= 640) requestAnimationFrame(() => { const unit = selectedUnit(); if (unit) renderer.centerOnTile(unit.tile); });
});
renderer.focusPoint = () => {
  if (innerWidth > 640) return null;
  const top = document.getElementById('topbar')!.getBoundingClientRect().bottom + 14;
  const panels = ['unitpanel', 'citypanel', 'turnpanel'].map((id) => document.getElementById(id)!).filter((el) => !el.hidden);
  const bottom = Math.min(...panels.map((el) => el.getBoundingClientRect().top));
  return { x: innerWidth / 2, y: (top + Math.max(top + 100, bottom)) / 2 };
};


// --- Sound, settings, tutorial, handbook (M9) ------------------------------------
const sound = new SoundEngine();
const eventLog = new EventLog((tile) => { closeCity(); renderer.scrollToTile(tile); });
document.getElementById('eventlogbtn')!.addEventListener('click', () => eventLog.show());
const eventNotifications = new EventNotifications({
  canShow: () => !title.visible && !!view && !document.querySelector('.overlay:not([hidden]), dialog[open]:not(#eventmodal)'),
  canRespond: () => !busy && !waitingForOthers && !!view?.victory.humanAlive,
  onRespond: (proposal, accept) => command({ type: 'command', command: { type: 'respond', proposal, accept } }),
  onNegotiate: (proposal) => diploPanel.negotiate(proposal),
  onLocate: (tile) => {
    closeCity();
    renderer.scrollToTile(tile);
  },
  faceOf: (id) => diploPanel.faceOf(id),
  onTechTree: () => techPanel.show(),
  // The compact choice also while a goal continues (picking replaces the current research); nothing left → the tree.
  onTechChoice: () => {
    techPanel.showChoice();
    if (!techPanel.open) techPanel.show();
  },
  unlocksOf: (tech) => {
    const slot = view?.players.find((p) => p.id === view!.human)?.slot;
    return techUnlockHtml(tech, false, { people: slot !== undefined ? PERSONAS[slot] : undefined });
  },
});
let settings = loadSettings();
function applySettings(s: Settings): void {
  if (s.language !== lang()) {
    void switchLanguage(s.language);
    s = { ...s, language: lang() };
  }
  settings = s;
  sound.apply(s);
  ui.setTurnEventsVisible(s.showTurnEvents);
  setAnimationSpeed(s.animations);
  eventNotifications.applySettings(s);
  eventLog.applySettings(s);
  renderer.scrollSpeed = s.animations;
  renderer.effects.enabled = s.animations !== 'off';
  renderer.setDetailed(s.graphics === 'detailed');
  renderer.setQuality(s.graphicsQuality);
  renderer.setUnitStyle(s.unitStyle);
  ui.unitStyle = s.unitStyle;
  setPortraitStyle(s.unitStyle);
  globe?.setAnimate(s.animations !== 'off');
  if (s.titleGlobeOff) hideTitleBackdrop();
  updateTitleBackground();
  document.body.classList.toggle('high-contrast', s.highContrast);
  document.body.classList.toggle('large-text', s.largeText);
  setColorblind(s.colorblind);
  if (view) {
    ui.unitCultures = visibleFigureStyles(view.players, view.cities, view.human, view.research);
    eventNotifications.unitCultures = ui.unitCultures;
    setTooltipUnitLook(s.unitStyle, playerColor(view.human), ui.unitCultures.get(view.human));
    const unit = selectedUnit();
    if (unit) ui.showUnits(stackAt(unit.tile), unit, view.human, foundBlocker(unit), isOwn(unit) ? jobOptions(unit) : [], isOwn(unit) ? pillageProblem(unit) : undefined);
    renderer.redrawColors(view.units, view.human, view.cities, view.tileOwner, view.camps, view.villages);
    minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
    showCivName(view); // emblem and color dot follow the color scheme (color vision setting)
  }
  if (s.tutorial && view && tutorialIdle) {
    tutorialIdle = false;
    tutorial.begin(view);
  }
}
/** Set when the language changes during a local game: reload once the worker has saved (next save list). */
let reloadAfterSave = false;
/** Marker for the page after a language switch: reopen the game that was running (sessionStorage). */
const RESUME = 'iv4ever.resume';

/** New language: the page reloads in it; a running game is saved first and opens again afterwards. */
async function switchLanguage(next: Lang): Promise<void> {
  const inGame = !!view && !title.visible;
  if (inGame && !await confirmAction({
    title: t('settings.languageReload'), message: t('settings.languageReloadText'),
    confirmLabel: t('settings.languageReloadOk'), cancelLabel: t('settings.languageReloadCancel'),
  })) {
    settingsPanel.show();
    return;
  }
  setLang(next);
  if (!inGame) return location.reload();
  if (serverGame && server.current) {
    sessionStorage.setItem(RESUME, JSON.stringify(server.current));
    return location.reload();
  }
  sessionStorage.setItem(RESUME, 'local');
  reloadAfterSave = true;
  worker.postMessage({ type: 'save', slot: 'auto', label: t('saves.autosave') });
  worker.postMessage({ type: 'listSaves' });
}

/** After a language switch: open the game that was running before the reload. */
function resumeAfterReload(): boolean {
  const marker = sessionStorage.getItem(RESUME);
  if (!marker) return false;
  sessionStorage.removeItem(RESUME);
  if (marker === 'local') {
    send({ type: 'load', slot: 'auto' });
    return true;
  }
  try {
    const key = JSON.parse(marker) as SeatKey;
    server.connect().then(() => server.open(key), () => title.show());
    return true;
  } catch {
    return false;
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
  onOnline: () => { openLinkFromUrl(); updateTitleBackground(); },
  onLoad: (slot) => send({ type: 'load', slot }),
  onDelete: (slot, label) => void deleteSave(slot, label),
  onImport: importText,
  onHandbook: () => void toggleHandbook(),
  onSettings: () => settingsPanel.toggle(),
});
renderer.allowIdleAnimation = () => !title.visible;
if (pendingOnlineLink.join) title.setOnlineEntry(t('title.joinInvited'), t('title.lobbyCode', { code: pendingOnlineLink.join }));
else if (pendingOnlineLink.seat) title.setOnlineEntry(t('title.resumeOnline'), t('title.gameCode', { code: pendingOnlineLink.seat.gameId }));
document.getElementById('onlineplayersbtn')!.addEventListener('click', () => onlinePanel.show());
document.getElementById('doctrinesbtn')!.addEventListener('click', () => doctrinePanel.toggle());
// Leaving setup without starting: back to the title screen as long as no game is running.
hud.onDialogClosed = () => {
  if (!view && !onlinePanel.open) title.show();
};
async function toggleHandbook(): Promise<void> {
  if (!handbookEl.hidden) {
    handbookEl.hidden = true;
    return;
  }
  const { openHandbook } = await import('./ui/handbook');
  // Unit images as on the map: selected style, in your own color in the game.
  openHandbook(handbookEl, {
    figureStyle: view ? visibleFigureStyles(view.players, view.cities, view.human, view.research).get(view.human) : undefined,
    unitStyle: settings.unitStyle, ...(view ? { color: playerColor(view.human) } : {}),
    // Terrain previews in the chosen map view and quality (auto: the level the renderer currently uses).
    tileStyle: settings.graphics === 'detailed' ? renderer.qualityLevel : 'simple',
  });
}
document.getElementById('handbookbtn')!.addEventListener('click', () => void toggleHandbook());
document.getElementById('mainmenubtn')!.addEventListener('click', toMainMenu);

/**
 * To the main menu: single-player and hotseat games are saved first (autosave), "Continue" resumes exactly here.
 * A server game keeps running on the server ("Online games" → "My games"). The local game stays in the worker until
 * another one is loaded or started.
 */
function toMainMenu(): void {
  eventNotifications.reset();
  eventLog.reset();
  if (serverGame) leaveServerGame();
  else if (view) worker.postMessage({ type: 'save', slot: 'auto', label: t('saves.autosave') });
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
/** Pillage blocker of an own unit on its tile (war check: the UI asks to declare war), undefined = cannot pillage at all. */
function pillageProblem(u: UnitView): Msg | null | undefined {
  if (!map || !view || !canPillage(u.type)) return undefined;
  return pillageUnitBlocker(u) ?? pillageTileBlocker(map, view.tileOwner, u.owner, u.tile, !!cityAtTile(u.tile));
}

function jobOptions(u: UnitView): JobOption[] {
  if (!map || !view || !UNIT_TYPES[u.type].canWork) return [];
  return jobsFor(u.type).filter((j) => knows(jobTech(j))).map((job) => ({
    job,
    turns: jobTurns(job),
    blocker: jobBlocker(map!, view!.tileOwner, u.owner, u.tile, job, knows),
  }));
}

/**
 * Apply the view's map layers to the local map (newly explored tiles, improvements, climate change …);
 * returns the changed tiles.
 */
function applyLayers(layers: GameView['layers']): number[] {
  if (!map) return [];
  const m = map;
  const changed: number[] = [];
  const n = layers.road.length;
  for (let i = 0; i < n; i++) {
    for (const f of MAP_FIELDS) {
      if (m[f][i] !== layers[f][i]) {
        changed.push(i);
        break;
      }
    }
  }
  for (const f of MAP_FIELDS) m[f].set(layers[f]);
  return changed;
}

/** null = founding a city possible, otherwise the reason (same check as in the worker). */
function foundBlocker(u: UnitView): Msg | null {
  if (!map || !view || !UNIT_TYPES[u.type].canFound) return msg('ui.cannotFound');
  return foundingBlockerAt(map, view.cities.map((c) => c.tile), view.tileOwner, u.owner, u.tile);
}

// --- City view ------------------------------------------------------------------

/** scroll = move the map there smoothly instead of jumping (cycling through idle cities). */
function openCity(id: number, scroll = false): void {
  const c = view?.cities.find((x) => x.id === id);
  if (!c?.own) return;
  selectUnit(-1, false);
  renderer.setSelectedTile(-1);
  hud.unpin();
  ui.hideEvents();
  cityPanel.show(c, stackAt(c.tile).filter(isOwn));
  renderer.setCityFocus(c);
  if (scroll) renderer.scrollToTile(c.tile);
  else renderer.centerOnTile(c.tile);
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
function autoEndBlocker(v: GameView): { kind: 'unit' | 'victory' | 'offer' | 'research' | 'idle'; text: string } | null {
  if (readyUnits().length) return { kind: 'unit', text: t('autoEnd.unit') };
  if (v.victory.winner) return { kind: 'victory', text: t('autoEnd.victory') };
  if (v.diplomacy.pending.some((p) => !p.answer)) return { kind: 'offer', text: t('autoEnd.offer') };
  if (researchMissing(v)) return { kind: 'research', text: t('autoEnd.research') };
  const idle = idleCities(v)[0];
  return idle ? { kind: 'idle', text: t('autoEnd.idle', { city: idle.name }) } : null;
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
  openCity(next.id, true);
}
/** Last reported reason (report only once per turn). */
let autoEndNotice = '';
function tryAutoEndTurn(): void {
  if (!settings.autoEndTurn || !view) return;
  const blocker = autoEndBlocker(view);
  if (blocker) {
    const key = `${view.turn}:${blocker.kind}:${blocker.text}`;
    if (blocker.kind !== 'unit' && blocker.kind !== 'victory' && key !== autoEndNotice) {
      autoEndNotice = key;
      ui.toast(t('autoEnd.notice', { reason: blocker.text }));
    }
    return;
  }
  // The player is still busy or something is running: check again later.
  const uiOpen = cityPanel.openCityId >= 0 || techPanel.open || diploPanel.open || doctrinePanel.open || settingsPanel.open ||
    !handoffEl.hidden || !victoryEl.hidden || !farewellEl.hidden || !handbookEl.hidden || actionModalOpen() || eventNotifications.pending || eventLog.open;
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
  showCivBadge(me && {
    name: displayName(me), leader: me.leader, slot: me.slot, ruler: me.ruler, color: playerColor(me.id),
    id: me.id, numbered: me.numbered, peopleName: me.peopleName,
  });
}

/** Load a save game or scenario from a file – recognized by the file marker. */
async function importText(text: string): Promise<void> {
  if (!await confirmDiscard()) return;
  if (text.includes('"iv4ever-scenario"')) startScenario(text);
  else send({ type: 'loadData', data: text });
}

async function confirmDiscard(): Promise<boolean> {
  // From the main menu the game is already saved (see toMainMenu).
  return !view || view.turn <= 1 || title.visible || confirmAction({ title: t('confirm.replace'), message: t('confirm.replaceText'), confirmLabel: t('confirm.replaceOk'), cancelLabel: t('confirm.keepPlaying'), danger: true });
}

// --- Selection -------------------------------------------------------------------

/** center: true = jump the map to the unit, 'scroll' = scroll there smoothly. */
function selectUnit(id: number, center: boolean | 'scroll'): void {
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
  ui.showUnits(stackAt(u.tile), u, view!.human, foundBlocker(u), isOwn(u) ? jobOptions(u) : [], isOwn(u) ? pillageProblem(u) : undefined);
  if (center === 'scroll') renderer.scrollToTile(u.tile);
  else if (center) renderer.centerOnTile(u.tile);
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
  selectUnit(next.id, 'scroll');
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
  // Left click only selects; moving and attacking is the right click (or move mode M, long press on touch).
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
  if (!map) return t('attack.noMap');
  const ut = UNIT_TYPES[u.type];
  if (ut.strength <= 0 && ut.ranged <= 0) return t('attack.cannot');
  if (u.moves <= 0) return t('attack.noMoves');
  const dist0 = tileDistance(map, u.tile, tile);
  if (ut.air) {
    if (u.moves <= 0) return t('attack.flown');
    if (dist0 > ut.range) return t('attack.outOfRadius', { n: ut.range });
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0 && !UNIT_TYPES[x.type].air)) {
      return t('attack.noAirTarget');
    }
    return null;
  }
  if (u.carriedBy) return t('attack.aboard');
  const water = isWater(map.terrain[tile]);
  if (ut.naval && !water) return t('attack.shipsAtSea');
  if (!ut.naval && water) return t('attack.onlyShips');
  const dist = tileDistance(map, u.tile, tile);
  if (ut.ranged > 0) {
    if (dist > ut.range) return t('attack.outOfRange', { n: ut.range });
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0)) {
      return t('attack.noRangedTarget');
    }
    return null;
  }
  return dist === 1 ? null : t('attack.moveNext');
}

function predictionFor(u: UnitView, tile: number) {
  if (!map || !view) return null;
  const ut = UNIT_TYPES[u.type];
  const ranged = ut.ranged > 0;
  // Aircraft on the ground never defend; air strikes hit land and naval units.
  const defenders = view.units.filter(
    (x) => x.tile === tile && x.owner !== u.owner && !x.carriedBy && !UNIT_TYPES[x.type].air && (ut.air || !!UNIT_TYPES[x.type].naval === !!ut.naval),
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
    html = `<div class="odds bad">${escapeUi(t('combat.noAttack'))}</div>`;
  } else if (p && p.prediction && p.defender) {
    const pr = p.prediction;
    const pct = Math.round(pr.win * 100);
    const cls = pr.win >= 0.7 ? 'good' : pr.win >= 0.4 ? 'mid' : 'bad';
    html = `<div class="odds ${cls}">${escapeUi(t('combat.victoryChance', { pct }))}</div>
      <small>${escapeUi(t('combat.versus', { att: unitName(u.type), a: pr.attack.toFixed(1), def: unitName(p.defender.type), d: pr.defense.toFixed(1) }))}</small>
      <small>${escapeUi(pr.dmgAtt[1] ? t('combat.damage', { min: pr.dmgDef[0], max: pr.dmgDef[1], ownMin: pr.dmgAtt[0], ownMax: pr.dmgAtt[1] }) : t('combat.damageNoReturn', { min: pr.dmgDef[0], max: pr.dmgDef[1] }))}</small>
      ${pr.loss > 0 ? `<small>${escapeUi(t('combat.risk', { pct: Math.round(pr.loss * 100) }))}</small>` : ''}`;
  } else {
    html = `<div class="odds good">${escapeUi(t('combat.noDefender'))}</div><small>${escapeUi(cityAtTile(hoverTile) ? t('combat.cityCaptured') : view!.camps.includes(hoverTile) ? t('combat.campDestroyed') : t('combat.unitsCaptured'))}</small>`;
  }
  if (UNIT_TYPES[u.type].air) {
    const threats = airThreats(u, hoverTile);
    html += threats ? `<small class="bad">${escapeUi(t('combat.interception', { threats }))}</small>` : `<small>${escapeUi(t('combat.noDefenses'))}</small>`;
  }
  if (problem) html += `<small class="bad">${escapeUi(problem)}</small>`;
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
    const rel = view.diplomacy.civs.find((x) => x.id === o) ?? view.diplomacy.cityStates.find((x) => x.id === o);
    if (!rel || !rel.war) return o;
  }
  return -1;
}

/** Visible enemy air defense against an attack on `tile` (text) – fighters within radius, anti-air nearby. */
function airThreats(u: UnitView, tile: number): string {
  if (!map || !view) return '';
  const hostile = new Set([view.barbarian, ...[...view.diplomacy.civs, ...view.diplomacy.cityStates].filter((c) => c.war).map((c) => c.id)]);
  let jets = 0;
  let flak = 0;
  for (const x of view.units) {
    if (x.owner === u.owner || !hostile.has(x.owner)) continue;
    const xt = UNIT_TYPES[x.type];
    const d = tileDistance(map, x.tile, tile);
    if (xt.interceptor && d <= xt.range) jets++;
    else if (xt.antiAir && d <= xt.antiAir) flak++;
  }
  return [jets ? t('combat.fighters', { n: jets }) : '', flak ? t('combat.antiAir', { n: flak }) : ''].filter(Boolean).join(', ');
}

async function moveOrAttack(u: UnitView, tile: number): Promise<void> {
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
      if (!await confirmWar(peaceful)) return;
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
      if (!await confirmWar(peaceful)) return;
      send({ type: 'command', command: { type: 'declareWar', target: peaceful } });
    }
    combatEl.hidden = true;
    command({ type: 'command', command: { type: 'attack', unit: u.id, target: tile } });
    return;
  }
  moveTo(u, tile);
}

/** Attacking or pillaging a civilization at peace declares war – ask first. */
function confirmWar(owner: number, act: 'attack' | 'pillage' = 'attack'): Promise<boolean> {
  const p = view?.players.find((x) => x.id === owner);
  const civ = p ? displayName(p) : t('confirm.thisCiv');
  return act === 'pillage'
    ? confirmAction({ title: t('confirm.warPillage'), message: t('confirm.warPillageText', { civ }), confirmLabel: t('confirm.warPillageOk'), cancelLabel: t('confirm.warCancel'), danger: true })
    : confirmAction({ title: t('confirm.war'), message: t('confirm.warText', { civ }), confirmLabel: t('confirm.warOk'), cancelLabel: t('confirm.warCancel'), danger: true });
}

function moveTo(u: UnitView, tile: number): void {
  moveMode = false;
  if (tile === u.tile) return;
  command({ type: 'command', command: { type: 'move', unit: u.id, target: tile } });
}

async function runAction(action: UnitAction, unitId: number): Promise<void> {
  const u = view?.units.find((x) => x.id === unitId);
  if (!u || !isOwn(u)) return;
  switch (action) {
    case 'moveMode':
      if (selected !== u.id) selectUnit(u.id, false);
      moveMode = !moveMode;
      if (moveMode) ui.toast(t('toast.clickTarget'));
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
      if (await confirmAction({ title: t('confirm.disband'), message: t('confirm.disbandText'), confirmLabel: t('confirm.disbandOk'), cancelLabel: t('confirm.disbandCancel'), danger: true })) command({ type: 'command', command: { type: 'disband', unit: u.id } });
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
    case 'pillage': {
      const blocker = pillageProblem(u);
      if (blocker) {
        ui.toast(say(blocker), 'error');
        break;
      }
      // Pillaging a civilization at peace declares war – ask first.
      const owner = view!.tileOwner[u.tile];
      const rel = view!.diplomacy.civs.find((x) => x.id === owner);
      if (owner !== view!.barbarian && (!rel || !rel.war)) {
        if (!await confirmWar(owner, 'pillage')) break;
        send({ type: 'command', command: { type: 'declareWar', target: owner } });
      }
      command({ type: 'command', command: { type: 'pillage', unit: u.id } });
      break;
    }
    case 'upgrade':
      if (!u.upgrade) break;
      if (u.upgrade.blocker) ui.toast(say(u.upgrade.blocker), 'error');
      else command({ type: 'command', command: { type: 'upgrade', unit: u.id } });
      break;
    case 'found': {
      const blocker = foundBlocker(u);
      if (blocker) ui.toast(say(blocker), 'error');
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

/** Research button / T: close an open window; without research the compact choice of the next one, otherwise the tree. */
function toggleResearch(): void {
  if (techPanel.open) techPanel.hide();
  else if (view && researchMissing(view)) techPanel.showChoice();
  else techPanel.show();
}

/** Turn button/key: without a research goal go to the technology tree first, otherwise end the turn. */
function endTurnOrChooseResearch(): void {
  // Online after ending the turn: the turn button takes it back while the others are still moving.
  if (serverGame && waitingForOthers) server.act({ type: 'unendTurn' });
  else if (view && researchMissing(view)) techPanel.showChoice();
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
  if (serverGame) {
    ui.toast(t('toast.serverSaves'));
    return;
  }
  if (view) send({ type: 'save', slot: 'quick', label: t('saves.quicksave') });
}

// --- Messages from the worker ------------------------------------------------------

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  // Crash log: record the worker's trail; every other message is an answer.
  if (msg.type === 'diagCrumb') return onWorkerCrumb(msg.crumb);
  workerAnswered();
  // During a server game the display belongs to the server (discard late answers of the worker).
  if (serverGame && (msg.type === 'mapReady' || msg.type === 'view')) return;
  onHostMessage(msg);
};

/** Message of the host (local worker or game server, see src/net/backend.ts). */
function onHostMessage(msg: FromWorker): void {
  const reason = msg.type === 'view' ? ` (${msg.reason})` : '';
  track(`Message ${msg.type}${reason}`, () => handleHostMessage(msg));
}

function handleHostMessage(msg: FromWorker): void {

  switch (msg.type) {
    case 'mapReady': {
      cancelActionModal();
      eventNotifications.reset();
      eventLog.reset();
      map = msg.map;
      view = null;
      selected = -1;
      victoryShown = false;
      closeCity();
      const t0 = performance.now();
      renderer.setMap(map);
      minimap.setMap(map);
      hud.showOptions(msg.options);
      mapStats = t('hud.mapStats', { w: map.width, h: map.height, gen: msg.genMs.toFixed(0), build: (performance.now() - t0).toFixed(0) });
      break;
    }
    case 'view': {
      if (view && (view.turn !== msg.view.turn || view.human !== msg.view.human)) cancelActionModal();
      if (view && view.human !== msg.view.human) { eventNotifications.reset(); eventLog.reset(); }
      const initialOnlineView = serverGame && !view;
      const prevSelected = selected;
      view = msg.view;
      setMsgContext({ viewer: view.human, player: (id) => view?.players[id] });
      eventLog.update(view.history);
      title.hide();
      hideTitleBackdrop();
      // Set colors before any drawing (borders, cities, units).
      setPlayerSlots(view.players.map((p) => p.color ?? p.slot));
      showCivName(view);
      const me = view.players.find((p) => p.id === view!.human);
      setCityPanelPeople(me?.slot, me?.ruler);
      techPanel.setPeople(me?.slot);
      // Unit images in tooltips: configured style, own color.
      const figureStyles = visibleFigureStyles(view.players, view.cities, view.human, view.research);
      ui.unitCultures = figureStyles;
      eventNotifications.unitCultures = figureStyles;
      setTooltipUnitLook(settings.unitStyle, playerColor(view.human), figureStyles.get(view.human));
      setBarbarianId(view.barbarian);
      // Online: whoever has ended the turn waits for the others (the turn button takes back the end of turn).
      const waiting = view.mode === 'online' && view.victory.humanAlive && !view.waitingFor.includes(view.human) && msg.reason !== 'turn';
      // Views because of other players' moves ('update') don't resolve an own, still open command.
      if (msg.reason !== 'update' || waiting !== waitingForOthers) {
        busy = waiting;
        ui.setBusy(waiting);
      }
      waitingForOthers = waiting;
      ui.setWaiting(waiting && serverGame);
      const changedTiles = applyLayers(view.layers);
      hud.knows = knows;
      renderer.setFog(view.fog);
      renderer.refreshTiles(changedTiles);
      techPanel.update(view.research);
      // Research finished: the event notifications show it (decide later, open the tree or choose the next technology).
      diploPanel.me = view.human;
      if (msg.reason === 'turn' || msg.reason === 'load' || msg.reason === 'new') diploPanel.newTurn();
      diploPanel.update(view.diplomacy, view.victory);
      if (msg.reason === 'command') diploPanel.report(msg.events, view.human);
      doctrinePanel.update(view.doctrines.active, view.doctrines.upheaval, view.research.known, view.religion);
      ui.setDiplomacy(view.diplomacy.pending.filter((p) => !p.answer).length);
      if (view.victory.winner && !victoryShown) sound.play('victory');
      showVictory(view.victory);
      // Sound and effects as feedback
      if (msg.combats.length) {
        sound.play('hit');
        for (const c of msg.combats) renderer.showCombat(c.from, c.tile, c.dmgAtt, c.dmgDef, c.attacker);
      } else if (msg.foundedCity !== undefined) sound.play('found');
      else if (msg.reason === 'turn') sound.play(msg.events.some((e) => e.msg.key === 'event.researched') ? 'tech' : 'turn');
      else if (msg.moves.some((m) => m.owner === view!.human)) sound.play('move');
      if (msg.reason === 'new' && settings.tutorial && tutorialIdle) {
        tutorialIdle = false;
        tutorial.begin(view);
      } else tutorial.update(view);
      if (msg.reason === 'command' && msg.events.length) ui.toast(say(msg.events[msg.events.length - 1].msg));
      ui.setResearch(TechPanel.summary(view.research), researchMissing(view));
      renderer.setCities(view.cities, view.tileOwner, view.camps, view.villages);
      // Own attacks: briefly show the result.
      for (const c of msg.combats) {
        if (c.attackerOwner !== view.human || msg.reason !== 'command') continue;
        const text = c.capturedCity
          ? t('combat.captured', { city: c.capturedCity })
          : c.destroyedCamp
            ? t('combat.campDestroyedToast')
            : c.defenderDied
              ? t('combat.won', { unit: c.defenderType !== null ? unitName(c.defenderType) : t('combat.enemy') })
              : c.attackerDied
                ? t('combat.lost', { unit: unitName(c.attackerType) })
                : c.dmgAtt ? t('combat.hitBoth', { def: c.dmgDef, att: c.dmgAtt }) : t('combat.hit', { def: c.dmgDef });
        ui.toast(text, c.attackerDied ? 'error' : 'info');
      }
      renderer.setUnitCultures(figureStyles);
      const animMs = renderer.setUnits(view.units, view.human, msg.moves, msg.reason === 'turn' || msg.reason === 'handoff');
      // Initial/reloaded views may carry historical turn events; pending offers are always current.
      // Defer presentation to the end of this task so handoffs and other windows take precedence.
      queueMicrotask(() => eventNotifications.update(msg.view,
        msg.reason === 'new' || msg.reason === 'load' || msg.reason === 'waiting' ? [] : msg.events, msg.combats));
      // Other players' moves: only refresh – selection, open windows and end of turn stay as they are.
      if (msg.reason === 'update') {
        minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
        ui.setTurn(view.turn, readyUnits().length);
        ui.setEconomy(view.economy);
        if (cityPanel.openCityId >= 0) refreshCityPanel();
        else if (selected >= 0) selectUnit(view.units.some((x) => x.id === selected) ? selected : -1, false);
        break;
      }
      // After commands and at the start of a turn (not after loading/restarting): continue automatically if appropriate once the animations are done.
      if (msg.reason === 'command' || msg.reason === 'turn' || msg.reason === 'handoff') scheduleAutoEnd(animMs + 500);
      minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
      ui.setTurn(view.turn, readyUnits().length);
      ui.setIdleCities(idleCities(view).length);
      ui.setEconomy(view.economy);
      if (msg.reason === 'turn' || msg.reason === 'new' || msg.reason === 'load') ui.showEvents(eventTexts(msg.events));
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
        const names = view.waitingFor.map((h) => (view!.players[h] ? displayName(view!.players[h]) : '?')).join(', ');
        ui.toast(names ? t('toast.waitingFor', { names }) : t('toast.waitingForOthers'));
        if (!initialOnlineView) break;
      }
      if (msg.reason === 'handoff') {
        showHandoff(view);
        ui.showEvents(eventTexts(msg.events.filter((e) => e.player === view!.human)));
      }
      if (initialOnlineView || msg.reason === 'new' || msg.reason === 'load' || msg.reason === 'handoff') {
        selected = -1;
        const first = readyUnits()[0] ?? view.units.find(isOwn);
        if (first) selectUnit(first.id, false);
        // Rejoining belongs at home, even when the player has already ended the turn.
        const home = initialOnlineView
          ? view.cities.find((c) => c.owner === view!.human && c.capital) ?? view.cities.find((c) => c.owner === view!.human)
          : undefined;
        const tile = home?.tile ?? first?.tile;
        if (tile !== undefined) renderer.centerOnTile(tile);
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
      if (reloadAfterSave) {
        location.reload();
        return;
      }
      if (title.visible) title.setSaves(msg.saves);
      else ui.showSaves(msg.saves);
      break;
    case 'session':
      onSession(msg.info);
      break;
    case 'snapshot':
      downloadSave(msg.data, msg.turn);
      break;
    case 'notice':
      if (msg.level === 'error') sound.play('error');
      ui.toast(say(msg.msg), msg.level);
      if (msg.level === 'error') diploPanel.reportError(say(msg.msg));
      if (msg.level === 'error') {
        busy = false;
        ui.setBusy(false);
        eventNotifications.refresh();
      }
      break;
  }
}

hud.confirmDiscard = confirmDiscard;


function eventTexts(events: TurnEvent[]): { tile: number; text: string }[] {
  return events.map((e) => ({ tile: e.tile, text: say(e.msg) }));
}

function startScenario(text: string): void {
  const options = hud.currentOptions();
  if (options.mode === 'online') {
    ui.toast(t('toast.noScenarioOnline'), 'error');
    return;
  }
  send({ type: 'newScenario', data: text, options });
}
hud.onNewMap = (options) => {
  if (options.mode === 'online') {
    // Server game: settings from the dialog, turn time and other players in the online window.
    onlinePanel.options = options;
    onlinePanel.setStatus(t('online.createHint'));
    onlinePanel.show();
    return;
  }
  send({ type: 'newGame', options });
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
    announce(t('cursor.off'));
    return;
  }
  const u = selectedUnit();
  const start = u?.tile ?? view?.cities.find((c) => c.owner === view?.human)?.tile ?? view?.units.find(isOwn)?.tile ?? 0;
  announce(t('cursor.on'));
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
  if (sel) announce(t('cursor.selected', { unit: unitName(sel.type) }));
}

window.addEventListener('keydown', (e) => track(`Key ${e.key}`, () => onKeyDown(e)));
document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('.game-window:not([hidden])')) { e.stopPropagation(); onKeyDown(e); }
});

function onKeyDown(e: KeyboardEvent): void {
  if (keyCapture) return;
  if (onlinePanel.open) return;
  if (title.visible || !view) return; // title screen: no game keys
  if (eventNotifications.open || eventLog.open) return;
  if (isTyping(e)) return;
  if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).closest('button, a, summary')) return;
  if (!handoffEl.hidden) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handoffEl.hidden = true; }
    return;
  }
  if (!farewellEl.hidden) { if (e.key === 'Escape') { e.preventDefault(); farewellEl.querySelector<HTMLButtonElement>('[data-act="close"]')?.click(); } return; }
  if (!victoryEl.hidden) { if (e.key === 'Escape') victoryEl.hidden = true; return; }
  if (techPanel.open || diploPanel.open || doctrinePanel.open) {
    const action = keymap.action(e);
    if (e.key === 'Escape') { e.preventDefault(); if (doctrinePanel.open) doctrinePanel.hide(); else if (diploPanel.open) diploPanel.hide(); else techPanel.hide(); }
    else if (action === 'techs') toggleResearch();
    else if (action === 'diplomacy') diploPanel.toggle();
    else if (action === 'doctrines') doctrinePanel.toggle();
    else if (action === 'handbook') { e.preventDefault(); void toggleHandbook(); }
    return;
  }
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
    // The worker only sends what is explored – looking behind the fog needs the whole map.
    worker.postMessage({ type: 'debugReveal', on: revealAll } satisfies ToWorker);
    if (view) minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
    ui.toast(revealAll ? t('toast.debugReveal') : t('toast.debugFog'));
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
      // The next command belongs to the selected unit, not the previously focused HUD button.
      (document.activeElement as HTMLElement | null)?.blur();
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
    case 'pillage':
      if (own && canPillage(u.type)) runAction('pillage', u.id);
      break;
    case 'upgrade':
      if (own && u.upgrade) runAction('upgrade', u.id);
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
      toggleResearch();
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
  document.getElementById('help')!.textContent = t('hud.help', {
    pan: `${k('panUp')}${k('panLeft')}${k('panDown')}${k('panRight')}`, move: k('moveMode'), skip: k('skip'), fortify: k('fortify'),
    explore: k('explore'), found: k('found'), next: k('nextUnit'), end: k('endTurn'), techs: k('techs'), diplomacy: k('diplomacy'),
    doctrines: k('doctrines'), handbook: k('handbook'), cursor: k('cursorMode'),
  });
  document.getElementById('diplobtn')!.title = t('hud.diploTitleKey', { key: k('diplomacy') });
  document.getElementById('doctrinesbtn')!.title = t('hud.doctrinesTitleKey', { key: k('doctrines') });
  document.getElementById('research')!.title = t('hud.researchTitleKey', { key: k('techs') });
}
renderKeyHints();

// From the map editor "Play": the scenario is waiting in the session.
const pendingScenario = new URLSearchParams(location.search).has('scenario') ? sessionStorage.getItem(SCENARIO_STORAGE) : null;
if (resumeAfterReload()) {
  // After a language switch: the game that was running opens again (before ?quickstart / ?scenario start a new one).
} else if (pendingScenario) {
  history.replaceState(null, '', location.pathname);
  startScenario(pendingScenario);
} else if (new URLSearchParams(location.search).has('quickstart')) {
  // Straight into the game (development, automated tests).
  hud.requestNewMap(false, false);
} else {
  title.show();
  worker.postMessage({ type: 'listSaves' });
  updateTitleBackground();
}

/** Delete a local save game after asking; the worker answers with the new list (title screen or in-game list). */
async function deleteSave(slot: string, label: string): Promise<void> {
  const confirmed = await confirmAction({
    title: t('confirm.deleteSave'),
    message: t('confirm.deleteSaveText', { label: label || slot }),
    confirmLabel: t('confirm.deleteSaveOk'),
    cancelLabel: t('confirm.deleteSaveCancel'),
    danger: true,
  });
  if (confirmed) worker.postMessage({ type: 'deleteSave', slot });
}

/** Enter online play from the main menu, consuming any staged invitation or private seat link. */
function openLinkFromUrl(): void {
  const link = pendingOnlineLink;
  if (link.join) takeLinkFromUrl();
  pendingOnlineLink = {};
  title.setOnlineEntry(t('title.online'));
  onlinePanel.show();
  if (link.seat) {
    rememberSeat(link.seat);
    onlinePanel.setStatus(t('online.opening'));
    server.open(link.seat);
  } else if (link.join) {
    const known = seatOf(link.join);
    if (known) server.open(known);
    else if (onlinePanel.name) server.send({ t: 'join', gameId: link.join, name: onlinePanel.name });
    else {
      onlinePanel.code = link.join;
      onlinePanel.setStatus(t('online.invitation', { code: link.join }));
    }
  }
}

// Hide the loading screen (index.html): stylesheet and UI are ready now; remove it afterwards.
document.body.classList.add('ready');
setTimeout(() => document.getElementById('boot')?.remove(), 500);
