import type { Meta, StoryObj } from '@storybook/html-vite';
import { bakeFigure, type BakeOptions, FACING_DEGREES } from '../render/figureBake';
import { type Figure, type FigureMesh, lowPolyMesh } from '../render/figures3d';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../render/palette';
import { unitFigure } from '../render/unitFigures';
import { UNIT_TYPES } from '../sim/rules/units';

interface Args {
  color: string;
  /** Anzeigevergrößerung (CSS). */
  zoom: number;
  /** Bildpixel je Figureneinheit; 1,3 entspricht der Größe auf der Karte. */
  scale: number;
  outline: boolean;
  ground: 'dunkel' | 'Gras' | 'Wüste' | 'Meer';
  /** Blickrichtung (Index: O, SO, SW, W, NW, NO). */
  facing: number;
}

const GROUNDS = { dunkel: '#0a1020', Gras: '#5f9a3c', Wüste: '#d9c27a', Meer: '#2a6fb0' } as const;
const FACING_NAMES = ['O', 'SO', 'SW', 'W', 'NW', 'NO'];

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

/** Low-Poly-Figuren aller Einheiten (render/unitFigures.ts), einmal vorab in Bilder gerendert (render/figureBake.ts). */
const meta: Meta<Args> = {
  title: 'Karte/3D-Figuren',
  args: { color: PLAYER_COLOR_NAMES[0], zoom: 1, scale: 2.6, outline: true, ground: 'Gras', facing: 1 },
  argTypes: {
    color: { control: 'select', options: PLAYER_COLOR_NAMES },
    zoom: { control: { type: 'range', min: 1, max: 6, step: 1 } },
    scale: { control: { type: 'range', min: 1, max: 6, step: 0.1 } },
    ground: { control: 'inline-radio', options: Object.keys(GROUNDS) },
    facing: { control: { type: 'range', min: 0, max: 5, step: 1 } },
  },
};
export default meta;

type Story = StoryObj<Args>;

/** Alle Einheiten in einer Blickrichtung. */
export const Galerie: Story = {
  render: (a) => {
    const root = page(a, true);
    for (const t of UNIT_TYPES) {
      const fig = unitFigure(t.key);
      root.append(cell(t.name, show(bakeFigure(mesh(fig), opts(a, fig, FACING_DEGREES[a.facing])), a.zoom)));
    }
    return root;
  },
};

/** Alle sechs Hex-Richtungen – so drehen sich die Einheiten beim Ziehen. */
export const Blickrichtungen: Story = {
  args: { scale: 1.8 },
  render: (a) => {
    const root = page(a);
    for (const t of UNIT_TYPES) {
      const fig = unitFigure(t.key);
      const r = row(t.name);
      FACING_DEGREES.forEach((deg, i) => r.add(cell(FACING_NAMES[i], show(bakeFigure(mesh(fig), opts(a, fig, deg)), a.zoom))));
      root.append(r.el);
    }
    return root;
  },
};

/** Drehteller: 24 vorab gerenderte Bilder je Figur, abgespielt wie eine Animation (kein Rendern pro Frame). */
export const Drehteller: Story = {
  args: { scale: 2 },
  render: (a) => {
    const root = page(a, true);
    const players: { frames: HTMLCanvasElement[]; view: HTMLCanvasElement }[] = [];
    for (const key of ['warrior', 'knight', 'war_elephant', 'catapult', 'frigate', 'tank', 'bomber']) {
      const fig = unitFigure(key);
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
