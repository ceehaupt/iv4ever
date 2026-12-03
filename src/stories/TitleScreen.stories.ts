import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import type { TitleGlobe } from '../render/globe';
import { hexTopoUrl } from '../render/titleBackground';
import { TitleScreen } from '../ui/titleScreen';
import { saveList } from './fixtures';
import { fromIndex, stage } from './helpers';

interface Args {
  saves: number;
  savesOpen: boolean;
  background: 'globe' | 'topo' | 'none';
  onNew: () => void;
  onOnline: () => void;
  onLoad: (slot: string) => void;
  onDelete: (slot: string, label: string) => void;
  onImport: (text: string) => void;
  onHandbook: () => void;
  onSettings: () => void;
}

/** Earth of the previous story – release on switch (WebGL contexts are limited). */
let globe: TitleGlobe | null = null;
/** Counter against stale loads when the story is switched faster than the earth loads. */
let generation = 0;

const meta: Meta<Args> = {
  title: 'Menus/Main menu',
  args: {
    saves: 3,
    savesOpen: false,
    background: 'topo',
    onNew: fn(),
    onOnline: fn(),
    onLoad: fn(),
    onDelete: fn(),
    onImport: fn(),
    onHandbook: fn(),
    onSettings: fn(),
  },
  argTypes: {
    saves: { control: { type: 'range', min: 0, max: 12 } },
    background: { control: 'inline-radio', options: ['globe', 'topo', 'none'] },
  },
  render: (a, ctx) => {
    globe?.destroy();
    globe = null;
    const gen = ++generation;
    const root = stage(ctx, fromIndex('title'));
    const title = new TitleScreen({
      onNew: a.onNew, onOnline: a.onOnline, onLoad: a.onLoad, onDelete: a.onDelete, onImport: a.onImport, onHandbook: a.onHandbook, onSettings: a.onSettings,
    });
    title.setSaves(saveList(a.saves));
    title.show();
    if (a.savesOpen) {
      root.querySelector<HTMLElement>('.title-saves')!.hidden = false;
      root.querySelector('[data-act="load"]')!.setAttribute('aria-expanded', 'true');
    }

    const el = root.querySelector<HTMLElement>('#title')!;
    if (a.background === 'topo') {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const url = hexTopoUrl(Math.round(innerWidth * scale), Math.round(innerHeight * scale), scale);
      if (url) el.style.backgroundImage = `url(${url})`;
    } else if (a.background === 'globe') {
      void import('../render/globe')
        .then(({ TitleGlobe }) => TitleGlobe.create(root.querySelector<HTMLCanvasElement>('#globe')!))
        .then((g) => {
          if (gen !== generation) return g.destroy();
          globe = g;
          title.setBackdrop(g);
        });
    }
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const FirstStart: Story = { name: 'First start (no save games)', args: { saves: 0 } };
export const SavesOpen: Story = { name: 'Save games expanded', args: { savesOpen: true, saves: 6 } };
export const WithEarth: Story = { name: 'With 3D earth', args: { background: 'globe' } };
