import type { Meta, StoryObj } from '@storybook/html-vite';
import { bakeFigure, type BakeOptions, FACING_DEGREES } from '../render/figureBake';
import { type Figure, type FigureMesh, lowPolyMesh } from '../render/figures3d';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { unitFigure } from '../render/unitFigures';
import { UNIT_TYPES } from '../sim/rules/units';
import { FIGURE_PEOPLES } from '../render/unitFigureStyle';
import { ERAS } from '../sim/rules/eras';
import { actionFigure, actionFrames, type FigureAction } from '../render/figureMotion';
import { Application, BitmapText, Graphics } from 'pixi.js';
import { LiveUnitFigures } from '../render/liveUnitFigures';
import { unitName } from '../i18n/rules';

interface Args {
  action: FigureAction;
  people: string;
  era: number;
  color: string;
  /** Display magnification (CSS). */
  zoom: number;
  /** Image pixels per figure unit; 1.3 matches the size on the map. */
  scale: number;
  outline: boolean;
  ground: 'dark' | 'grass' | 'desert' | 'sea';
  /** Facing (index: E, SE, SW, W, NW, NE). */
  facing: number;
}

const GROUNDS = { dark: '#0a1020', grass: '#5f9a3c', desert: '#d9c27a', sea: '#2a6fb0' } as const;
const FACING_NAMES = ['E', 'SE', 'SW', 'W', 'NW', 'NE'];

const meshCache = new Map<string, FigureMesh>();
function mesh(fig: Figure): FigureMesh {
  let m = meshCache.get(fig.key);
  if (!m) {
    m = lowPolyMesh(fig);
    meshCache.set(fig.key, m);
  }
  return m;
}

function opts(a: Args, fig: Figure, facing: number): BakeOptions {
  const team = PLAYER_COLORS[Math.max(0, PLAYER_COLOR_NAMES.indexOf(a.color))];
  return { facing, scale: a.scale, team, supersample: 3, outline: a.outline, shadow: fig.shadow };
}

function show(c: HTMLCanvasElement, zoom: number): HTMLCanvasElement {
  c.style.cssText = `width:${c.width * zoom}px;height:${c.height * zoom}px`;
  return c;
}

function cell(label: string, ...content: HTMLElement[]): HTMLElement {
  const fig = document.createElement('figure');
  fig.style.cssText = 'margin:0;display:flex;flex-direction:column;align-items:center;gap:2px';
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  cap.style.cssText = 'font-size:11px;color:#e8edf5;text-shadow:0 1px 2px #000';
  fig.append(...content, cap);
  return fig;
}

function page(a: Args, wrap = false): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = `display:flex;${wrap ? 'flex-wrap:wrap;align-content:flex-start' : 'flex-direction:column'};gap:12px;padding:16px;background:${GROUNDS[a.ground]};min-height:100vh;font-family:sans-serif`;
  return root;
}

function row(title: string): { el: HTMLElement; add: (e: HTMLElement) => void } {
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;gap:10px;align-items:flex-end';
  const h = document.createElement('div');
  h.textContent = title;
  h.style.cssText = 'flex:none;width:120px;font-size:13px;font-weight:bold;color:#e8edf5;text-shadow:0 1px 2px #000';
  el.append(h);
  return { el, add: (e) => el.append(e) };
}

/** Low-poly figures of all units (render/unitFigures.ts), pre-rendered once into images (render/figureBake.ts). */
const meta: Meta<Args> = {
  title: 'Map/3D figures',
  args: { action: 'move', color: PLAYER_COLOR_NAMES[0], people: 'Romans', era: 0, zoom: 1, scale: 2.6, outline: false, ground: 'grass', facing: 1 },
  argTypes: {
    action: { control: 'inline-radio', options: ['move', 'idle', 'attack', 'work'] },
    people: { control: 'select', options: FIGURE_PEOPLES },
    era: { control: 'select', options: ERAS.map((_, i) => i) },
    color: { control: 'select', options: PLAYER_COLOR_NAMES },
    zoom: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    scale: { control: { type: 'range', min: 1, max: 6, step: 0.1 } },
    ground: { control: 'inline-radio', options: Object.keys(GROUNDS) },
    facing: { control: { type: 'range', min: 0, max: 5, step: 1 } },
  },
};
export default meta;

type Story = StoryObj<Args>;

/** The actual map meshes and GPU bones, with no intermediate canvas or sprite frames. */
export const LiveAnimation: Story = {
  args: { scale: 3, ground: 'dark' },
  render: (a) => {
    const root = page(a);
    const app = new Application();
    const models = new LiveUnitFigures();
    void app.init({ width: 1100, height: 600, background: GROUNDS[a.ground], antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true, autoStart: false, preference: 'webgl' }).then(() => {
      root.append(app.canvas);
      const actors = ['worker', 'spearman', 'infantry', 'horseman', 'tank', 'galley'].map((key, i) => {
        const x = 170 + (i % 3) * 350, y = 240 + Math.floor(i / 3) * 280;
        app.stage.addChild(new Graphics().ellipse(x, y, 42, 12).fill({ color: 0, alpha: 0.3 }));
        const actor = models.create(unitFigure(key, a), PLAYER_COLORS[Math.max(0, PLAYER_COLOR_NAMES.indexOf(a.color))], a.facing);
        actor.mesh.position.set(x, y);
        actor.mesh.scale.set(a.scale * a.zoom);
        app.stage.addChild(actor.mesh);
        const label = new BitmapText({ text: unitName(UNIT_TYPES.findIndex((u) => u.key === key)), style: { fontFamily: 'Arial', fontSize: 15, fill: 0xe8edf5 } });
        label.anchor.set(0.5); label.position.set(x, y + 32);
        app.stage.addChild(label);
        return actor;
      });
      let connected = false;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const frame = (now: number): void => {
        connected ||= root.isConnected;
        if (connected && !root.isConnected) { app.destroy(true, { children: true }); models.destroy(); return; }
        for (const actor of actors) actor.pose(a.action, reduced ? 0 : (now / (a.action === 'idle' ? 3040 : a.action === 'work' ? 2400 : a.action === 'attack' ? 1000 : 750)) % 1, a.facing);
        app.renderer.render(app.stage);
        if (!reduced || !connected) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    return root;
  },
};

/** All units in one facing. */
export const Gallery: Story = {
  render: (a) => {
    const root = page(a, true);
    for (const t of UNIT_TYPES) {
      const fig = unitFigure(t.key, a);
      root.append(cell(t.name, show(bakeFigure(mesh(fig), opts(a, fig, FACING_DEGREES[a.facing])), a.zoom)));
    }
    return root;
  },
};

/** All six hex directions – this is how units turn when moving. */
export const Blickrichtungen: Story = {
  args: { scale: 1.8 },
  render: (a) => {
    const root = page(a);
    for (const t of UNIT_TYPES) {
      const fig = unitFigure(t.key, a);
      const r = row(t.name);
      FACING_DEGREES.forEach((deg, i) => r.add(cell(FACING_NAMES[i], show(bakeFigure(mesh(fig), opts(a, fig, deg)), a.zoom))));
      root.append(r.el);
    }
    return root;
  },
};

/** Turntable: 24 pre-rendered images per figure, played like an animation (no rendering per frame). */
export const Drehteller: Story = {
  args: { scale: 2 },
  render: (a) => {
    const root = page(a, true);
    const players: { frames: HTMLCanvasElement[]; view: HTMLCanvasElement }[] = [];
    for (const key of ['warrior', 'knight', 'war_elephant', 'catapult', 'frigate', 'tank', 'bomber']) {
      const fig = unitFigure(key, a);
      const frames = Array.from({ length: 24 }, (_, i) => bakeFigure(mesh(fig), opts(a, fig, i * 15)));
      const view = document.createElement('canvas');
      view.width = view.height = frames[0].width;
      players.push({ frames, view });
      root.append(cell(UNIT_TYPES.find((u) => u.key === key)?.name ?? key, show(view, a.zoom)));
    }
    let i = 0;
    const timer = setInterval(() => {
      if (!root.isConnected && i > 0) return clearInterval(timer);
      for (const p of players) {
        const ctx = p.view.getContext('2d')!;
        ctx.clearRect(0, 0, p.view.width, p.view.height);
        ctx.drawImage(p.frames[i % 24], 0, 0);
      }
      i++;
    }, 90);
    return root;
  },
};

/** Same unit role and player color across every faction: costume must carry the distinction. */
export const Civilizations: Story = {
  args: { scale: 2.2 },
  render: (a) => {
    const root = page(a);
    for (const people of FIGURE_PEOPLES) {
      const r = row(people);
      for (const key of ['warrior', 'spearman', 'swordsman', 'musketeer', 'rifleman', 'infantry']) {
        const fig = unitFigure(key, { people, era: a.era });
        r.add(cell(key, show(bakeFigure(mesh(fig), opts(a, fig, FACING_DEGREES[a.facing])), a.zoom)));
      }
      root.append(r.el);
    }
    return root;
  },
};

export const Eras: Story = {
  args: { scale: 2.2 },
  render: (a) => {
    const root = page(a);
    ERAS.forEach((era, i) => {
      const r = row(era.name);
      for (const key of ['settler', 'worker', 'scout', 'infantry', 'tank']) {
        const fig = unitFigure(key, { people: a.people, era: i });
        r.add(cell(key, show(bakeFigure(mesh(fig), opts(a, fig, FACING_DEGREES[a.facing])), a.zoom)));
      }
      root.append(r.el);
    });
    return root;
  },
};

/** Articulated movement frames use the same poses as the map, including the selected faction. */
export const Movement: Story = {
  args: { scale: 3 },
  render: (a) => {
    const root = page(a, true);
    const players: { frames: HTMLCanvasElement[]; view: HTMLCanvasElement }[] = [];
    for (const key of ['worker', 'spearman', 'infantry', 'horseman', 'war_elephant', 'cannon', 'tank', 'galley', 'fighter']) {
      const fig = unitFigure(key, a);
      const frames = Array.from({ length: actionFrames(a.action) }, (_, i) =>
        bakeFigure(lowPolyMesh(actionFigure(fig, i, a.action)), opts(a, fig, FACING_DEGREES[a.facing])));
      const view = document.createElement('canvas');
      view.width = view.height = frames[0].width;
      players.push({ frames, view });
      root.append(cell(key, show(view, a.zoom)));
    }
    let frame = 0;
    const draw = (): void => {
      for (const p of players) {
        const ctx = p.view.getContext('2d')!;
        ctx.clearRect(0, 0, p.view.width, p.view.height);
        ctx.drawImage(p.frames[frame % p.frames.length], 0, 0);
      }
      frame++;
    };
    draw();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else draw(); }, a.action === 'idle' ? 350 : 70);
    }
    return root;
  },
};
