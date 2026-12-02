import './style.css';
import { SCENARIO_STORAGE } from './editor/shared';
import type { CityView, FromWorker, GameView, SessionInfo, ToWorker, UnitView } from './protocol';
import { GameRenderer, isTyping } from './render/renderer';
import { foundingBlockerAt } from './sim/city';
import { type Battlefield, bestDefender, type Fighter, predictCombat } from './sim/combat';
import { tileDistance } from './sim/hex';
import { playerColor, setBarbarianId, setPlayerSlots } from './render/palette';
import { Orders } from './sim/game';
import { UNIT_TYPES } from './sim/rules/units';
import { PERSONAS } from './sim/rules/leaders';
import { TRAITS } from './sim/rules/traits';
import { CityPanel, setCityPanelPeople } from './ui/cityPanel';
import { type GameMap, MAP_FIELDS } from './sim/map';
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
import { type GameBackend, LocalBackend, ServerBackend } from './net/backend';
import { forgetGame, inviteLink, loadIdentity, rememberSeat, seatLink, seatOf, setName, takeLinkFromUrl } from './net/identity';
import { formatLeft, OnlinePanel } from './ui/onlinePanel';
import { setAnimationSpeed } from './render/unitLayer';
import { setColorblind } from './render/palette';
import { VICTORY_NAMES } from './sim/victory';
import { GameUi, type JobOption, type UnitAction } from './ui/gameUi';
import { Hud } from './ui/hud';
import { TitleScreen } from './ui/titleScreen';
import type { TitleGlobe } from './render/globe';
import { hexTopoUrl } from './render/titleBackground';
import { emblemUrl } from './render/emblems';
import { Minimap } from './ui/minimap';
import { type KeyAction, Keymap } from './ui/keymap';
import { describeTile } from './ui/describe';
import { tileAt } from './sim/hex';
import { confirmDialog, initDiag, memoryMb, note, onWorkerCrumb, track, workerAnswered, workerRequested } from './diag/diag';

/**
 * Steuerung auf dem Hauptthread: Auswahl, Eingaben, Wegvorschau. Der Spielzustand selbst
 * liegt im Worker; hier gibt es nur die Sicht des menschlichen Spielers (GameView).
 */
const worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
// Absturzprotokoll (src/diag): Spur und Lebenszeichen an den Wachhund im Worker → logs/ABSTURZ.md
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
    graphics: settings?.graphics ?? '?',
    zoom: renderer?.camera.zoom ?? 1,
    memoryMb: memoryMb(),
    openPanels: [
      cityPanel?.openCityId >= 0 ? 'Stadt' : '', techPanel?.open ? 'Technologien' : '', diploPanel?.open ? 'Diplomatie' : '',
      settingsPanel?.open ? 'Einstellungen' : '',
    ].filter(Boolean).join(', '),
    selectedUnit: selected,
  };
});
/** Spiel auf dem Spielserver aktiv? Dann gehen Spielaktionen dorthin, nicht an den lokalen Worker. */
let serverGame = false;
const local = new LocalBackend(worker);
let active: GameBackend = local;
const send = (msg: ToWorker) => {
  note(`Auftrag ${msg.type}${msg.type === 'command' ? ` ${msg.command.type}` : ''}`);
  if (msg.type === 'command' || msg.type === 'endTurn') {
    if (active.kind === 'local') workerRequested();
    active.act(msg.type === 'command' ? { type: 'command', command: msg.command } : { type: 'endTurn' });
    return;
  }
  // Alles andere (Speichern, Laden, neues Spiel …) ist lokal: ein laufendes Server-Spiel dafür verlassen.
  if (msg.type === 'newGame' || msg.type === 'newScenario' || msg.type === 'load' || msg.type === 'loadData') leaveServerGame();
  worker.postMessage(msg);
};

// --- Online (Spielserver) ---------------------------------------------------------------------
/** Ende der Zugzeit (ms seit 1970), 0 = keine. */
let turnDeadline = 0;
/** Eigener Sitz im geöffneten Server-Spiel. */
let mySeat = -1;
/** Runde beendet, andere ziehen noch (Server-Spiel). */
let waitingForOthers = false;
/** Verbindungsstand der Mitspieler (für Hinweise beim Kommen und Gehen). */
let presence = new Map<number, boolean>();

const onlinePanel = new OnlinePanel({
  onName: (name) => setName(name),
  onRefresh: () => {
    server.connect()
      .then(() => server.send({ t: 'games', seats: loadIdentity().games }))
      .catch((e: unknown) => onlinePanel.setStatus(e instanceof Error ? e.message : String(e)));
  },
  onCreate: (turnSeconds) => {
    const name = onlineName();
    if (!name) return;
    const o = hud.currentOptions();
    const choice = { leader: o.leader, color: o.color, leaderName: o.leaderName, peopleName: o.peopleName };
    onlinePanel.setStatus('Spiel wird erstellt …');
    server.send({ t: 'create', name, options: { ...o, mode: 'online' }, turnSeconds, choice });
  },
  onJoin: (code) => {
    const name = onlineName();
    if (!name) return;
    if (!/^[A-Z2-9]{8}$/.test(code)) {
      onlinePanel.setStatus('Der Code hat 8 Zeichen');
      return;
    }
    server.send({ t: 'join', gameId: code, name });
  },
  onOpen: (gameId) => {
    const key = seatOf(gameId);
    if (!key) return;
    onlinePanel.setStatus('Spiel wird geöffnet …');
    server.open(key);
  },
  onForget: (gameId) => {
    if (!window.confirm('Spiel aus der Liste entfernen? Ohne den Sitz-Link kommst du dann nicht mehr hinein.')) return;
    forgetGame(gameId);
    onlinePanel.games = onlinePanel.games.filter((g) => g.gameId !== gameId);
    onlinePanel.render();
  },
  onCopySeatLink: (gameId) => {
    const key = seatOf(gameId);
    if (key) copyText(seatLink(key), 'Sitz-Link kopiert – nur für dich (anderes Gerät), nicht weitergeben');
  },
  onCopyInvite: (gameId) => copyText(inviteLink(gameId), 'Einladungslink kopiert – an die Mitspieler schicken'),
  onSeat: (choice) => server.send({ t: 'seat', choice }),
  onTurnTime: (turnSeconds) => {
    if (onlinePanel.lobby) server.send({ t: 'settings', options: onlinePanel.lobby.options, turnSeconds });
  },
  onStart: () => server.send({ t: 'start' }),
  onLeave: () => {
    onlinePanel.lobby = null;
    leaveServerGame();
    onlinePanel.render();
    onlinePanel.show();
  },
  onResign: () => {
    if (window.confirm('Wirklich aufgeben? Die KI führt dein Volk weiter, du kannst nicht zurück.')) server.send({ t: 'resign' });
  },
  onHandOver: (seat) => server.send({ t: 'handOver', seat }),
});

onlinePanel.name = loadIdentity().name;

const server = new ServerBackend(ServerBackend.defaultUrl(), {
  onHost: (msg) => {
    // Karte eines Server-Spiels: ab jetzt ist der Server der Gastgeber.
    if (msg.type === 'mapReady') enterServerGame();
    if (!serverGame) return;
    onHostMessage(msg);
  },
  onGameList: (games) => {
    onlinePanel.games = games;
    onlinePanel.setStatus(games.some((g) => g.yourTurn) ? 'Du bist in mindestens einem Spiel am Zug.' : '');
  },
  onJoined: (key) => {
    rememberSeat(key);
    onlinePanel.setStatus('');
  },
  onLobby: (lobby) => {
    if (serverGame) leaveServerGame();
    onlinePanel.lobby = lobby;
    if (!onlinePanel.open) onlinePanel.show();
    else onlinePanel.render();
  },
  onChat: (line) => chat.add(line.name, line.text, line.seat === mySeat),
  onChatLog: (lines) => {
    chat.clear();
    for (const l of lines) chat.add(l.name, l.text, l.seat === mySeat, true);
  },
  onClosed: (reason) => {
    ui.toast(reason, 'error');
    onlinePanel.lobby = null;
    leaveServerGame();
    onlinePanel.show();
  },
  onError: (code, text) => {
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
    if (state === 'lost') ui.toast('Verbindung zum Server verloren – verbinde neu …', 'error');
    else ui.toast('Wieder verbunden');
  },
}, __APP_VERSION__);

function onlineName(): string | null {
  const name = onlinePanel.name.trim();
  if (!name) {
    onlinePanel.setStatus('Bitte zuerst deinen Namen eingeben');
    (document.getElementById('onlinename') as HTMLInputElement | null)?.focus();
    return null;
  }
  return name;
}

function copyText(text: string, done: string): void {
  void navigator.clipboard?.writeText(text).then(() => ui.toast(done), () => window.prompt('Link kopieren:', text));
}

/** Server-Spiel übernimmt die Anzeige (Karte und Sichten kommen vom Server). */
function enterServerGame(): void {
  serverGame = true;
  active = server;
  waitingForOthers = false;
  presence = new Map();
  onlinePanel.lobby = null;
  onlinePanel.hide();
  title.hide();
  chat.show();
}

/** Server-Spiel verlassen (lokales Spiel, Übersicht, geschlossen). Das Spiel selbst läuft auf dem Server weiter. */
function leaveServerGame(): void {
  if (!serverGame) {
    if (server.current) server.leave();
    return;
  }
  serverGame = false;
  active = local;
  server.leave();
  onlinePanel.session = null;
  mySeat = -1;
  turnDeadline = 0;
  waitingForOthers = false;
  chat.el.hidden = true;
  chat.clear();
  updateTimer();
  view = null;
  selectUnit(-1, false);
  closeCity();
  title.show();
}

/** Laufendes Server-Spiel: Sitze, Zugzeit, Kommen und Gehen der Mitspieler. */
function onSession(info: SessionInfo): void {
  onlinePanel.session = info;
  mySeat = info.seat;
  turnDeadline = info.deadline;
  updateTimer();
  for (const s of info.seats) {
    const before = presence.get(s.seat);
    if (before !== undefined && before !== s.connected && s.seat !== info.seat && !s.ai) {
      ui.toast(s.connected ? `${s.name} ist wieder da` : `${s.name} hat das Spiel verlassen (spielt später weiter)`);
    }
    presence.set(s.seat, s.connected);
  }
  if (onlinePanel.open) onlinePanel.render();
}

/** Restzeit der Runde (Zeitlimit) neben der Rundenanzeige. */
const timerEl = document.getElementById('turntimer')!;
function updateTimer(): void {
  const left = turnDeadline - Date.now();
  timerEl.hidden = !serverGame || !turnDeadline;
  timerEl.textContent = `⏱ ${formatLeft(left)}`;
  timerEl.classList.toggle('low', left <= 15_000);
}
setInterval(updateTimer, 1000);

/** Chat im Online-Spiel. */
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
    who.textContent = own ? 'Du' : name;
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

// --- Hotseat-Übergabe ------------------------------------------------------------------
const handoffEl = document.getElementById('handoff')!;
handoffEl.addEventListener('click', () => (handoffEl.hidden = true));
function showHandoff(v: GameView): void {
  const name = v.players.find((p) => p.id === v.human)?.name ?? 'Nächster Spieler';
  handoffEl.innerHTML = `<div class="panel victory-box"><h2>${name} ist am Zug</h2>
    <p>Runde ${v.turn}. Gerät weitergeben – die anderen bitte wegsehen.</p><button type="button">Weiter</button></div>`;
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
    // Server-Spiele liegen nur auf dem Server (der Browser kennt nicht das ganze Spiel).
    if (serverGame) ui.toast('Online-Spiele lassen sich nicht exportieren – der Server speichert sie', 'error');
    else if (view) worker.postMessage({ type: 'snapshot', purpose: 'export' });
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
});
const techPanel = new TechPanel((tech) => send({ type: 'command', command: { type: 'research', tech } }));
const diploPanel = new DiploPanel({
  onDeclareWar: (civ) => command({ type: 'command', command: { type: 'declareWar', target: civ } }),
  onPropose: (civ, proposal) => command({ type: 'command', command: { type: 'propose', target: civ, proposal } }),
  onRespond: (id, accept) => command({ type: 'command', command: { type: 'respond', proposal: id, accept } }),
  onCancelAlliance: (civ) => command({ type: 'command', command: { type: 'cancelAlliance', target: civ } }),
});
// Wappen im Diplomatiefenster: Volksplatz aus der Spielansicht (Plünderer ohne Wappen)
diploPanel.slotOf = (id) => {
  const p = view?.players.find((x) => x.id === id);
  return p && !p.barbarian ? p.slot : undefined;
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
    hud.openDialog(); // Einstellungen fürs nächste Spiel wählen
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
    <h2>${won ? '🏆 Sieg!' : '⚑ Niederlage'}</h2>
    <p>${won ? `${VICTORY_NAMES[v.winner!.type]} in Runde ${v.winner!.turn}.` : lost ? 'Dein Volk wurde vernichtet.' : `${winnerName} gewinnt durch ${VICTORY_NAMES[v.winner!.type]}.`}</p>
    <ol>${v.ranking.map((r) => `<li>${r.name} – ${r.score} Punkte</li>`).join('')}</ol>
    <div><button type="button" data-act="continue">Weiterspielen</button> <button type="button" data-act="new">Neues Spiel</button></div>
  </div>`;
  victoryEl.hidden = false;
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
      // Während der Stadtansicht belegt das Stadtpanel die linke Seite.
      track('Maus über Feld (Wegvorschau)', () => {
        if (cityPanel.openCityId < 0) hud.hoverTile(map, fogForUi(), i);
        updatePathPreview();
      });
    }
    track('Kampfvorschau', () => updateCombatTooltip(x, y));
  },
  onClick: (tile) => track('Klick auf Feld', () => handleClick(tile)),
  onRightClick: (tile) => track('Rechtsklick auf Feld', () => {
    const u = selectedUnit();
    if (u && isOwn(u)) moveOrAttack(u, tile);
  }),
  onFrame: () => {
    if (renderer.lastRenderMs > 200) note(`⚠ langsames Bild ${Math.round(renderer.lastRenderMs)} ms`);
    minimap.draw(renderer.viewRect());
    hud.setStats(`${mapStats} · Frame ${renderer.lastRenderMs.toFixed(1)} ms`);
  },
});
await renderer.init();

// --- Klang, Einstellungen, Tutorial, Handbuch (M9) ------------------------------------
const sound = new SoundEngine();
let settings = loadSettings();
function applySettings(s: Settings): void {
  settings = s;
  sound.apply(s);
  setAnimationSpeed(s.animations);
  renderer.effects.enabled = s.animations !== 'off';
  renderer.setDetailed(s.graphics === 'detailed');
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
    showCivName(view); // Wappen und Farbpunkt folgen dem Farbschema (Farbsehschwäche)
  }
  if (s.tutorial && view && tutorialIdle) {
    tutorialIdle = false;
    tutorial.begin(view);
  }
}
/** Erde hinter dem Startbildschirm (nur bis zum ersten Spiel, dann freigegeben). */
let globe: TitleGlobe | null = null;
/** Erde wird gerade geladen (nicht doppelt anlegen, wenn die Einstellung schnell umgeschaltet wird). */
let globeLoading = false;

/**
 * Startbildschirm: die Erde aus dem Orbit zeigen (abschaltbar: Einstellung „3D-Erde im Hauptmenü ausschalten“).
 * Erst nach dem ersten Bild laden, damit das Menü sofort steht.
 */
function showTitleBackdrop(): void {
  if (globe || globeLoading || view || settings.titleGlobeOff) return;
  globeLoading = true;
  requestAnimationFrame(() => setTimeout(() => void (async () => {
    try {
      const { TitleGlobe } = await import('./render/globe');
      const g = await TitleGlobe.create(document.getElementById('globe') as HTMLCanvasElement);
      // Spiel hat inzwischen begonnen oder die Erde wurde abgeschaltet
      if (view || settings.titleGlobeOff) return g.destroy();
      globe = g;
      g.setAnimate(settings.animations !== 'off');
      title.setBackdrop(g);
    } catch (e) {
      note(`Startbildschirm-Kulisse fehlt: ${String(e)}`); // rein dekorativ – Menü funktioniert trotzdem
    } finally {
      globeLoading = false;
    }
  })(), 0));
}

/** Erde abschalten und GPU-Speicher freigeben. */
function hideTitleBackdrop(): void {
  title.setBackdrop(null);
  globe?.destroy();
  globe = null;
}

/** Hexraster mit Höhenlinien schon gezeichnet? (einmal je Sitzung genügt) */
let topoDrawn = false;

/** Hintergrund des sichtbaren Startbildschirms: 3D-Erde oder, wenn abgeschaltet, Hexraster mit Höhenlinien. */
function updateTitleBackground(): void {
  if (view || !title.visible) return;
  if (!settings.titleGlobeOff) {
    showTitleBackdrop();
    return;
  }
  if (topoDrawn) return;
  topoDrawn = true;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  // Für die größte Fenstergröße zeichnen (CSS skaliert per „cover“), damit Vergrößern nichts aufdeckt.
  const w = Math.min(Math.round(Math.max(screen.width, innerWidth) * scale), 3840);
  const h = Math.min(Math.round(Math.max(screen.height, innerHeight) * scale), 2400);
  const url = track('Menühintergrund zeichnen', () => hexTopoUrl(w, h, scale));
  if (url) document.getElementById('title')!.style.backgroundImage = `url(${url})`;
}

let tutorialIdle = true;
const tutorial = new Tutorial(() => {
  tutorialIdle = true;
  settings = { ...settings, tutorial: false };
  saveSettings(settings);
});
const keymap = new Keymap();
/** Einstellungsdialog wartet auf eine neue Taste – dann keine Spielaktionen. */
let keyCapture = false;
const settingsPanel = new SettingsPanel(settings, applySettings, keymap, (capturing) => {
  keyCapture = capturing;
  if (!capturing) renderKeyHints();
});
document.getElementById('settingsbtn')!.addEventListener('click', () => settingsPanel.toggle());
const handbookEl = document.getElementById('handbook')!;
const title = new TitleScreen({
  onNew: () => hud.openDialog(),
  onOnline: () => onlinePanel.show(),
  onLoad: (slot) => send({ type: 'load', slot }),
  onImport: importText,
  onHandbook: () => void toggleHandbook(),
  onSettings: () => settingsPanel.toggle(),
});
// Einrichtung ohne Start verlassen: zurück zum Startbildschirm, solange noch kein Spiel läuft.
hud.onDialogClosed = () => {
  if (!view && !onlinePanel.open) title.show();
};
async function toggleHandbook(): Promise<void> {
  if (!handbookEl.hidden) {
    handbookEl.hidden = true;
    return;
  }
  const { openHandbook } = await import('./ui/handbook');
  // Einheitenbilder wie auf der Karte: eingestellter Stil, im Spiel in der eigenen Farbe.
  openHandbook(handbookEl, { unitStyle: settings.unitStyle, ...(view ? { color: playerColor(view.human) } : {}) });
}
document.getElementById('handbookbtn')!.addEventListener('click', () => void toggleHandbook());
// Audio darf erst nach einer Nutzereingabe starten; Klicks auf Knöpfe klingen leise.
const unlockAudio = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) sound.play('click');
});
applySettings(settings);

// --- Hilfen ------------------------------------------------------------------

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

/** Arbeiteraufträge, deren Technologie bekannt ist, mit Blockade-Grund (dieselben Regeln wie im Worker). */
function jobOptions(u: UnitView): JobOption[] {
  if (!map || !view || !UNIT_TYPES[u.type].canWork) return [];
  return ALL_JOBS.filter((j) => knows(jobTech(j))).map((job) => ({
    job,
    turns: jobTurns(job),
    blocker: jobBlocker(map!, view!.tileOwner, u.owner, u.tile, job, knows),
  }));
}

/**
 * Kartenebenen der Sicht in die lokale Karte übernehmen (neu erkundete Felder, Verbesserungen, Klimawandel …);
 * liefert die geänderten Felder.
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

/** null = Stadtgründung möglich, sonst Begründung (dieselbe Prüfung wie im Worker). */
function foundBlocker(u: UnitView): string | null {
  if (!map || !view || !UNIT_TYPES[u.type].canFound) return 'Diese Einheit kann keine Stadt gründen';
  return foundingBlockerAt(map, view.cities.map((c) => c.tile), view.tileOwner, u.owner, u.tile);
}

// --- Stadtansicht ------------------------------------------------------------------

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
 * Automatisches Rundenende (Einstellung). Nach jedem Befehl und zu Rundenbeginn wird geprüft, ob noch etwas zu tun ist.
 * Echte Gründe zum Anhalten (wartende Einheit, Stadt ohne Bauauftrag, kein Forschungsziel, Angebot, Sieg) entschärfen;
 * offene Fenster, laufende Befehle und Animationen nur aufschieben.
 */
let autoEndTimer = 0;
function scheduleAutoEnd(delayMs: number): void {
  window.clearTimeout(autoEndTimer);
  if (!settings.autoEndTurn || !view) return;
  autoEndTimer = window.setTimeout(tryAutoEndTurn, delayMs);
}
/** Grund, warum die Runde nicht von selbst enden darf, oder null. */
function autoEndBlocker(v: GameView): string | null {
  if (readyUnits().length) return 'Einheit wartet';
  if (v.victory.winner) return 'Sieg';
  if (v.diplomacy.pending.length) return 'offenes Angebot';
  if (researchMissing(v)) return 'kein Forschungsziel gewählt';
  const idle = v.cities.find((c) => c.owner === v.human && c.own && !c.own.queue.length);
  return idle ? `${idle.name} baut nichts` : null;
}
/** Zuletzt gemeldeter Grund (je Runde nur einmal melden). */
let autoEndNotice = '';
function tryAutoEndTurn(): void {
  if (!settings.autoEndTurn || !view) return;
  const blocker = autoEndBlocker(view);
  if (blocker) {
    const key = `${view.turn}:${blocker}`;
    if (blocker !== 'Einheit wartet' && blocker !== 'Sieg' && key !== autoEndNotice) {
      autoEndNotice = key;
      ui.toast(`Runde endet nicht automatisch: ${blocker}`);
    }
    return;
  }
  // Spieler ist noch beschäftigt oder es läuft etwas: später erneut prüfen.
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

/** Eigenes Volk (Herrscher, Name, Farbe) oben im Rundenfeld. */
function showCivName(v: GameView): void {
  const el = document.getElementById('civname')!;
  const me = v.players.find((p) => p.id === v.human);
  el.hidden = !me;
  if (!me) return;
  (el.firstElementChild as HTMLElement).style.background = `#${playerColor(me.id).toString(16).padStart(6, '0')}`;
  el.lastElementChild!.textContent = me.leader ? `${me.leader} · ${me.name}` : me.name;
  const people = me.slot !== undefined ? PERSONAS[me.slot] : undefined;
  // Wappen oben links in der Kopfleiste – in der eigenen Spielerfarbe
  const emblem = document.getElementById('civemblem') as HTMLImageElement;
  emblem.hidden = !people;
  if (people && me.slot !== undefined) {
    emblem.src = emblemUrl(me.slot, playerColor(me.id), 80);
    emblem.alt = `Wappen: ${me.name}`;
    emblem.title = me.leader ? `${me.leader} · ${me.name}` : me.name;
  }
  el.title = people
    ? `${people.traits.map((t) => `${TRAITS[t].name}: ${TRAITS[t].description}`).join('\n')}\nSpezialeinheit: ${UNIT_TYPES[people.unique].name}`
    : '';
}

/** Spielstand oder Szenario aus einer Datei laden – am Dateikennzeichen erkennen. */
function importText(text: string): void {
  if (!confirmDiscard()) return;
  if (text.includes('"iv4ever-scenario"')) startScenario(text);
  else send({ type: 'loadData', data: text });
}

function confirmDiscard(): boolean {
  return !view || view.turn <= 1 || confirmDialog('Das laufende Spiel wird verworfen. Fortfahren?');
}

// --- Auswahl -------------------------------------------------------------------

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

/** Nächste Einheit, die einen Befehl braucht (nach der aktuellen, zyklisch). */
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
  // Stadtansicht offen: Klick auf eigenes Feld der Stadt legt die Bewirtschaftung fest.
  const open = view.cities.find((c) => c.id === cityPanel.openCityId);
  if (open?.own && open.own.workable.includes(tile)) {
    command({ type: 'command', command: { type: 'toggleTile', city: open.id, tile } });
    return;
  }
  const city = cityAtTile(tile);
  const visibleStack = (revealAll || view.fog[tile] === 2) ? stackAt(tile) : [];
  // Eigene Stadt: Klick öffnet die Stadt; erneute Klicks wechseln durch die Einheiten darin und dann zurück zur Stadt.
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
  // Ausgewählte eigene Einheit: Klick auf ein erreichbares freies Feld bewegt sie dorthin (wie Rechtsklick).
  // Angriffe bleiben beim Rechtsklick bzw. Bewegen-Modus, damit ein Klick nie versehentlich einen Kampf auslöst.
  if (u && isOwn(u) && u.moves > 0 && !UNIT_TYPES[u.type].air && !visibleStack.length && !city && !hasEnemyTarget(u, tile) &&
      tile !== u.tile && previewPath(u, tile)) {
    moveOrAttack(u, tile);
    return;
  }
  if (visibleStack.length) {
    // Erneuter Klick auf denselben Stapel wechselt durch die Einheiten.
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
  // Flugzeuge haben keinen Weg: Einsatz bzw. Verlegen zeigt der Hinweis am Mauszeiger.
  if (!u || !isOwn(u) || !map || !view || hoverTile < 0 || hoverTile === u.tile || UNIT_TYPES[u.type].air) {
    renderer.setPath(-1, null, null);
    return;
  }
  const res = previewPath(u, hoverTile);
  renderer.setPath(u.tile, res?.tiles ?? null, res?.turns ?? null);
}

/** Weg einer eigenen Einheit zum Feld aus Sicht der Oberfläche (Vorschau und Klick-Bewegung). */
function previewPath(u: UnitView, target: number): ReturnType<typeof findPath> {
  if (!map || !view) return null;
  const fog = view.fog;
  const foreign = new Set(view.units.filter((x) => x.owner !== view!.human).map((x) => x.tile));
  for (const c of view.cities) if (c.owner !== view.human) foreign.add(c.tile);
  // Im Frieden ohne offene Grenzen ist fremdes Gebiet gesperrt.
  const closedBorders = new Set(view.diplomacy.civs.filter((c) => !c.war && !c.openBorders).map((c) => c.id));
  // Eigene Transportschiffe auf Wasser mit freiem Platz (zum Einsteigen).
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

// --- Befehle ---------------------------------------------------------------------

function command(cmd: Parameters<typeof send>[0]): void {
  if (busy) return;
  busy = true;
  ui.setBusy(true);
  send(cmd);
}

// --- Kampf ------------------------------------------------------------------------------

const combatEl = document.getElementById('combat')!;

function fighter(u: UnitView): Fighter {
  return { type: u.type, hp: u.hp, rank: u.rank, awards: u.awards, fortified: u.orders === Orders.Fortify || u.orders === Orders.Sentry };
}

/** Sichtbares feindliches Ziel auf dem Feld? (Einheiten, Stadt oder Lager) */
function hasEnemyTarget(u: UnitView, tile: number): boolean {
  if (!view || view.fog[tile] !== 2) return false;
  if (view.units.some((x) => x.tile === tile && x.owner !== u.owner)) return true;
  const c = cityAtTile(tile);
  return (!!c && c.owner !== u.owner) || view.camps.includes(tile);
}

/** Gleiche Regeln wie attackBlocker im Worker, aus Sicht der Oberfläche. */
function attackProblem(u: UnitView, tile: number): string | null {
  if (!map) return 'Keine Karte';
  const t = UNIT_TYPES[u.type];
  if (t.strength <= 0 && t.ranged <= 0) return 'Diese Einheit kann nicht angreifen';
  if (u.moves <= 0) return 'Keine Bewegung mehr übrig';
  const dist0 = tileDistance(map, u.tile, tile);
  if (t.air) {
    if (u.moves <= 0) return 'Dieses Flugzeug war in dieser Runde schon im Einsatz';
    if (dist0 > t.range) return `Außer Reichweite (Einsatzradius ${t.range} Felder)`;
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0 && !UNIT_TYPES[x.type].air)) {
      return 'Kein Ziel – Luftangriffe treffen Einheiten';
    }
    return null;
  }
  if (u.carriedBy) return 'Von Bord aus kann nicht angegriffen werden';
  const water = isWater(map.terrain[tile]);
  if (t.naval && !water) return 'Schiffe greifen nur Schiffe auf See an';
  if (!t.naval && water) return 'Schiffe auf See können nur Schiffe angreifen';
  const dist = tileDistance(map, u.tile, tile);
  if (t.ranged > 0) {
    if (dist > t.range) return `Außer Reichweite (${t.range} Felder)`;
    if (!view!.units.some((x) => x.tile === tile && x.owner !== u.owner && UNIT_TYPES[x.type].strength > 0)) {
      return 'Kein Ziel für Fernkampf';
    }
    return null;
  }
  return dist === 1 ? null : 'Erst neben das Ziel ziehen';
}

function predictionFor(u: UnitView, tile: number) {
  if (!map || !view) return null;
  const t = UNIT_TYPES[u.type];
  const ranged = t.ranged > 0;
  // Flugzeuge am Boden verteidigen nie; Luftangriffe treffen Land- und Seeeinheiten.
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
  // Einheiten ohne Kampfkraft (Arbeiter, Siedler …) können nicht angreifen – keine Siegchance berechnen.
  const ut = UNIT_TYPES[u.type];
  const p = ut.strength > 0 || ut.ranged > 0 ? predictionFor(u, hoverTile) : null;
  let html: string;
  if (ut.strength <= 0 && ut.ranged <= 0) {
    // Der Hinweis „kann nicht angreifen“ folgt unten aus attackProblem.
    html = `<div class="odds bad">Kein Angriff möglich</div>`;
  } else if (p && p.prediction && p.defender) {
    const pr = p.prediction;
    const pct = Math.round(pr.win * 100);
    const cls = pr.win >= 0.7 ? 'good' : pr.win >= 0.4 ? 'mid' : 'bad';
    html = `<div class="odds ${cls}">${pct} % Sieg</div>
      <small>${UNIT_TYPES[u.type].name} ${pr.attack.toFixed(1)} gegen ${UNIT_TYPES[p.defender.type].name} ${pr.defense.toFixed(1)}</small>
      <small>Schaden: Gegner −${pr.dmgDef[0]}–${pr.dmgDef[1]}${pr.dmgAtt[1] ? ` · eigene −${pr.dmgAtt[0]}–${pr.dmgAtt[1]}` : ' · kein Gegenschaden'}</small>
      ${pr.loss > 0 ? `<small>Risiko zu fallen: ${Math.round(pr.loss * 100)} %</small>` : ''}`;
  } else {
    html = `<div class="odds good">Kein Verteidiger</div><small>${cityAtTile(hoverTile) ? 'Stadt wird erobert' : view!.camps.includes(hoverTile) ? 'Lager wird ausgehoben' : 'Einheiten werden gefangen'}</small>`;
  }
  if (UNIT_TYPES[u.type].air) {
    const threats = airThreats(u, hoverTile);
    html += threats ? `<small class="bad">Abfanggefahr: ${threats}</small>` : '<small>Keine bekannte Abwehr</small>';
  }
  if (problem) html += `<small class="bad">${problem}</small>`;
  combatEl.innerHTML = html;
  combatEl.hidden = false;
  combatEl.style.left = `${Math.min(window.innerWidth - 220, x + 16)}px`;
  combatEl.style.top = `${Math.min(window.innerHeight - 120, y + 16)}px`;
}

/** Besitzer auf dem Ziel, mit dem kein Krieg herrscht (für die Kriegsrückfrage), sonst -1. */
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

/** Sichtbare feindliche Luftabwehr gegen einen Angriff auf `tile` (Text) – Jäger im Radius, Flugabwehr im Umkreis. */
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
  return [jets ? `${jets} Jäger` : '', flak ? `${flak} Flugabwehr` : ''].filter(Boolean).join(', ');
}

function moveOrAttack(u: UnitView, tile: number): void {
  if (UNIT_TYPES[u.type].air) {
    moveMode = false;
    if (!hasEnemyTarget(u, tile)) {
      // Verlegen in eigene Stadt oder auf eigenen Träger (Regeln prüft der Worker).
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
      const civ = view!.players.find((p) => p.id === peaceful)?.name ?? 'diesem Volk';
      if (!confirmDialog(`Mit ${civ} herrscht Frieden. Krieg erklären und angreifen?`)) return;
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
      const civ = view!.players.find((p) => p.id === peaceful)?.name ?? 'diesem Volk';
      if (!confirmDialog(`Mit ${civ} herrscht Frieden. Krieg erklären und angreifen?`)) return;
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
      if (moveMode) ui.toast('Ziel anklicken (Esc bricht ab)');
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
      if (confirmDialog('Einheit wirklich auflösen?')) command({ type: 'command', command: { type: 'disband', unit: u.id } });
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

/** Kein Forschungsziel gewählt (und noch etwas zu erforschen)? */
function researchMissing(v: GameView): boolean {
  return v.research.current < 0 && v.research.known.length < TECHS.length;
}

/** Rundenknopf/-taste: ohne Forschungsziel zuerst zum Technologiebaum, sonst Runde beenden. */
function endTurnOrChooseResearch(): void {
  // Online nach dem Beenden: Der Rundenknopf nimmt es zurück, solange die anderen noch ziehen.
  if (serverGame && waitingForOthers) server.act({ type: 'unendTurn' });
  else if (view && researchMissing(view)) techPanel.show();
  else endTurn();
}

/** Spielstand als Datei anbieten (Export). */
function downloadSave(data: string, turn: number): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `iv4ever-runde-${turn}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function save(): void {
  if (serverGame) {
    ui.toast('Online-Spiele speichert der Server automatisch – später einfach über „Online-Spiele“ weiterspielen');
    return;
  }
  if (view) send({ type: 'save', slot: 'quick', label: 'Schnellspeicherung' });
}

// --- Nachrichten vom Worker ------------------------------------------------------

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  // Absturzprotokoll: Spur des Workers mitschreiben; jede andere Nachricht ist eine Antwort.
  if (msg.type === 'diagCrumb') return onWorkerCrumb(msg.crumb);
  workerAnswered();
  // Während eines Server-Spiels gehört die Anzeige dem Server (späte Antworten des Workers verwerfen).
  if (serverGame && (msg.type === 'mapReady' || msg.type === 'view')) return;
  onHostMessage(msg);
};

/** Nachricht des Gastgebers (lokaler Worker oder Spielserver, siehe src/net/backend.ts). */
function onHostMessage(msg: FromWorker): void {
  const reason = msg.type === 'view' ? ` (${msg.reason})` : '';
  track(`Nachricht ${msg.type}${reason}`, () => handleHostMessage(msg));
}

function handleHostMessage(msg: FromWorker): void {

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
      mapStats = `${map.width}×${map.height} · Generierung ${msg.genMs.toFixed(0)} ms · Aufbau ${(performance.now() - t0).toFixed(0)} ms`;
      break;
    }
    case 'view': {
      const prevSelected = selected;
      view = msg.view;
      title.hide();
      hideTitleBackdrop();
      // Farben vor allem Zeichnen setzen (Grenzen, Städte, Einheiten).
      setPlayerSlots(view.players.map((p) => p.color ?? p.slot));
      showCivName(view);
      setCityPanelPeople(view.players.find((p) => p.id === view!.human)?.slot);
      setBarbarianId(view.barbarian);
      // Online: Wer die Runde beendet hat, wartet auf die anderen (Rundenknopf nimmt das Beenden zurück).
      const waiting = view.mode === 'online' && view.victory.humanAlive && !view.waitingFor.includes(view.human) && msg.reason !== 'turn';
      // Sichten wegen fremder Züge ('update') lösen keinen eigenen, noch offenen Befehl.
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
      diploPanel.update(view.diplomacy, view.victory);
      doctrinePanel.update(view.doctrines.active, view.doctrines.upheaval, view.research.known, view.religion);
      ui.setDiplomacy(view.diplomacy.pending.length);
      if (view.victory.winner && !victoryShown) sound.play('victory');
      showVictory(view.victory);
      // Klang und Effekte zur Rückmeldung
      if (msg.combats.length) {
        sound.play('hit');
        for (const c of msg.combats) renderer.showCombat(c.from, c.tile, c.dmgAtt, c.dmgDef);
      } else if (msg.foundedCity !== undefined) sound.play('found');
      else if (msg.reason === 'turn') sound.play(msg.events.some((e) => e.text.startsWith('Erforscht')) ? 'tech' : 'turn');
      else if (msg.moves.some((m) => m.owner === view!.human)) sound.play('move');
      if (msg.reason === 'new' && settings.tutorial && tutorialIdle) {
        tutorialIdle = false;
        tutorial.begin(view);
      } else tutorial.update(view);
      if (msg.reason === 'command' && msg.events.length) ui.toast(msg.events[msg.events.length - 1].text);
      ui.setResearch(TechPanel.summary(view.research), researchMissing(view));
      renderer.setCities(view.cities, view.tileOwner, view.camps);
      // Eigene Angriffe: Ergebnis kurz einblenden.
      for (const c of msg.combats) {
        if (c.attackerOwner !== view.human || msg.reason !== 'command') continue;
        const text = c.capturedCity
          ? `${c.capturedCity} erobert!`
          : c.destroyedCamp
            ? 'Lager ausgehoben!'
            : c.defenderDied
              ? `Sieg! ${c.defenderType !== null ? UNIT_TYPES[c.defenderType].name : 'Gegner'} besiegt`
              : c.attackerDied
                ? `Niederlage – ${UNIT_TYPES[c.attackerType].name} gefallen`
                : `Gegner −${c.dmgDef} LP${c.dmgAtt ? `, eigene −${c.dmgAtt} LP` : ''}`;
        ui.toast(text, c.attackerDied ? 'error' : 'info');
      }
      const animMs = renderer.setUnits(view.units, view.human, msg.moves, msg.reason === 'turn' || msg.reason === 'handoff');
      // Fremde Züge: nur auffrischen – Auswahl, offene Fenster und Rundenende bleiben, wie sie sind.
      if (msg.reason === 'update') {
        minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
        ui.setTurn(view.turn, readyUnits().length);
        ui.setEconomy(view.economy);
        if (cityPanel.openCityId >= 0) refreshCityPanel();
        else if (selected >= 0) selectUnit(view.units.some((x) => x.id === selected) ? selected : -1, false);
        break;
      }
      // Nach Befehlen und zu Rundenbeginn (nicht nach Laden/Neustart): ggf. automatisch weiter, wenn die Animationen durch sind.
      if (msg.reason === 'command' || msg.reason === 'turn' || msg.reason === 'handoff') scheduleAutoEnd(animMs + 500);
      minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
      ui.setTurn(view.turn, readyUnits().length);
      ui.setEconomy(view.economy);
      if (msg.reason === 'turn' || msg.reason === 'new' || msg.reason === 'load') ui.showEvents(msg.events);
      if (msg.foundedCity !== undefined) {
        openCity(msg.foundedCity);
        break;
      }
      if (cityPanel.openCityId >= 0) {
        refreshCityPanel();
        break;
      }

      if (msg.reason === 'waiting') {
        const names = view.waitingFor.map((h) => view!.players[h]?.name ?? '?').join(', ');
        ui.toast(`Runde beendet – warte auf ${names || 'die Mitspieler'} …`);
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
        // Ausgewählte Einheit ist fertig – nach der Animation zur nächsten wechseln.
        if (u) selectUnit(u.id, false);
        else selectUnit(-1, false);
        window.setTimeout(() => {
          if (selected === prevSelected || selected === -1) selectNext();
        }, animMs);
      }
      break;
    }
    case 'saves':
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
    ui.toast('Szenarien gibt es (noch) nicht online – bitte Einzelspieler oder Hotseat wählen', 'error');
    return;
  }
  send({ type: 'newScenario', data: text, options });
}
hud.onNewMap = (options) => {
  if (options.mode === 'online') {
    // Server-Spiel: Einstellungen aus dem Dialog, Zugzeit und Mitspieler im Online-Fenster.
    onlinePanel.setStatus('Zugzeit wählen und „Spiel erstellen“ – danach Mitspieler einladen.');
    onlinePanel.show();
    return;
  }
  send({ type: 'newGame', options });
};

// --- Tastatur ---------------------------------------------------------------------

// --- Kartencursor (Tastatur und Screenreader) -----------------------------------------
let cursorTile = -1;
const announcer = document.getElementById('announcer')!;
function announce(text: string): void {
  // Gleicher Text zweimal hintereinander soll erneut vorgelesen werden.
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
    announce('Kartencursor aus');
    return;
  }
  const u = selectedUnit();
  const start = u?.tile ?? view?.cities.find((c) => c.owner === view?.human)?.tile ?? view?.units.find(isOwn)?.tile ?? 0;
  announce('Kartencursor an: Pfeiltasten bewegen, Enter wählt oder zieht die ausgewählte Einheit, Escape beendet.');
  setTimeout(() => moveCursor(start), 600);
}
/** Pfeiltasten im Cursor-Modus: Zeile hoch/runter, Spalte links/rechts (Weltumrundung beachtet). */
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
    // Ausgewählte Einheit zum Feld schicken (bzw. angreifen) – wie Rechtsklick.
    moveOrAttack(u, cursorTile);
    return;
  }
  handleClick(cursorTile);
  const sel = selectedUnit();
  if (sel) announce(`${UNIT_TYPES[sel.type].name} ausgewählt. Cursor bewegen und Enter drücken, um sie dorthin zu schicken.`);
}

window.addEventListener('keydown', (e) => track(`Taste ${e.key}`, () => onKeyDown(e)));

function onKeyDown(e: KeyboardEvent): void {
  if (keyCapture) return;
  if (title.visible || !view) return; // Startbildschirm: keine Spieltasten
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
  // Kartencursor fängt Pfeiltasten, Enter und Escape ab.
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
  // Debug nur auf dem Dev-Server und nie im Online-Spiel (dort wäre es ein Blick hinter den Nebel).
  if (e.key.toLowerCase() === 'x' && !e.shiftKey && import.meta.env.DEV && view?.mode !== 'online') {
    revealAll = renderer.toggleRevealAll();
    // Der Worker schickt nur Erkundetes – für den Blick hinter den Nebel braucht es die ganze Karte.
    worker.postMessage({ type: 'debugReveal', on: revealAll } satisfies ToWorker);
    if (view) minimap.update(fogForUi(), view.units, view.tileOwner, view.cities);
    ui.toast(revealAll ? 'Debug: Karte aufgedeckt' : 'Debug: Nebel wieder an');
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

/** Tastenbelegung: Kamera folgt der Belegung (außer im Cursor-Modus), Hilfezeile und Tooltips zeigen die aktuellen Tasten. */
renderer.panKey = (e) => {
  if (cursorTile >= 0 || e.altKey) return null;
  const a = keymap.action(e);
  return a === 'panUp' ? 'up' : a === 'panDown' ? 'down' : a === 'panLeft' ? 'left' : a === 'panRight' ? 'right' : null;
};
function renderKeyHints(): void {
  const k = (a: KeyAction) => keymap.label(a);
  document.getElementById('help')!.textContent =
    `Ziehen / ${k('panUp')}${k('panLeft')}${k('panDown')}${k('panRight')}: Karte · Rad: Zoom · Klick: wählen bzw. ausgewählte Einheit bewegen · Rechtsklick oder ${k('moveMode')}: bewegen/angreifen · ` +
    `${k('skip')}: überspringen · ${k('fortify')}: befestigen · ${k('explore')}: erkunden · ${k('found')}: Stadt gründen · ${k('nextUnit')}: nächste Einheit · ${k('endTurn')}: Runde beenden · ` +
    `${k('techs')}: Technologien · ${k('diplomacy')}: Diplomatie · ${k('doctrines')}: Leitbilder · ${k('handbook')}: Handbuch · ${k('cursorMode')}: Kartencursor · Tasten ändern: ⚙`;
  document.getElementById('diplobtn')!.title = `Diplomatie und Siegbedingungen (${k('diplomacy')})`;
  document.getElementById('research')!.title = `Technologien (${k('techs')})`;
}
renderKeyHints();

// Aus dem Karteneditor „Spielen“: Szenario liegt in der Sitzung bereit.
const pendingScenario = new URLSearchParams(location.search).has('scenario') ? sessionStorage.getItem(SCENARIO_STORAGE) : null;
if (pendingScenario) {
  history.replaceState(null, '', location.pathname);
  startScenario(pendingScenario);
} else if (new URLSearchParams(location.search).has('quickstart')) {
  // Direkt ins Spiel (Entwicklung, automatische Tests).
  hud.requestNewMap(false, false);
} else {
  title.show();
  updateTitleBackground();
  worker.postMessage({ type: 'listSaves' });
  openLinkFromUrl();
}

/** Einladung (#join=CODE) oder eigener Sitz-Link (#seat=…) in der Adresse: Online-Fenster bzw. Spiel öffnen. */
function openLinkFromUrl(): void {
  const link = takeLinkFromUrl();
  if (link.seat) {
    rememberSeat(link.seat);
    onlinePanel.setStatus('Spiel wird geöffnet …');
    onlinePanel.show();
    server.open(link.seat);
  } else if (link.join) {
    const known = seatOf(link.join);
    onlinePanel.show();
    if (known) server.open(known);
    else if (onlinePanel.name) server.send({ t: 'join', gameId: link.join, name: onlinePanel.name });
    else {
      onlinePanel.code = link.join;
      onlinePanel.setStatus(`Einladung zu Spiel ${link.join}: Namen eingeben, dann „Beitreten“.`);
    }
  }
}
