import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import { showCivBadge } from '../ui/civBadge';
import { economyHtml } from '../ui/gameUi';
import { fromIndex, stage } from './helpers';

interface Args {
  /** Running game (empire badge) or start state (logo). */
  inGame: boolean;
  people: string;
  /** Leader within the civilization (0 = first). */
  ruler: number;
  /** Player color; "Civilization color" = base color of its slot. */
  color: string;
  /** Own civilization name. */
  peopleName: string;
  /** Own leader name. */
  leaderName: string;
  /** Hotseat: player number (0 = no hotseat). */
  hotseat: number;
  /** Resource bar: gold stock and surplus per turn. */
  gold: number;
  net: number;
}

const OWN_COLOR = 'Civilization color';

/** Top bar: on the left the empire badge (in game), on the right the menu (save, load, handbook, settings, main menu). */
const meta: Meta<Args> = {
  title: 'UI/Top bar',
  args: { inGame: true, people: PERSONAS[0].people, ruler: 0, color: OWN_COLOR, peopleName: '', leaderName: '', hotseat: 0, gold: 134, net: 6 },
  argTypes: {
    people: { control: 'select', options: PERSONAS.map((p) => p.people) },
    ruler: { control: 'inline-radio', options: [0, 1] },
    color: { control: 'select', options: [OWN_COLOR, ...PLAYER_COLOR_NAMES] },
    hotseat: { control: { type: 'range', min: 0, max: 4 } },
  },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('topbar'));
    const slot = Math.max(0, PERSONAS.findIndex((p) => p.people === a.people));
    const c = PLAYER_COLOR_NAMES.indexOf(a.color);
    const people = a.peopleName.trim() || PERSONAS[slot].people;
    showCivBadge(a.inGame ? {
      name: a.hotseat ? `Player ${a.hotseat} (${people})` : people,
      ...(a.leaderName.trim() ? { leader: a.leaderName.trim() } : {}),
      slot,
      ruler: a.ruler,
      color: slotColor(c >= 0 ? c : slot),
    } : undefined);
    const eco = document.getElementById('economy')!;
    eco.hidden = !a.inGame;
    eco.innerHTML = economyHtml({
      gold: a.gold, net: a.net, trade: 14, research: 8, researchTotal: 31, rate: 60,
      goldIncome: a.net + 3, cityUpkeep: 1, unitUpkeep: 2, freeUnits: 9,
    });
    document.getElementById('stats')!.textContent = '84×52 · generation 30 ms · build 2 ms';
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const InGame: Story = { name: 'In game' };
export const SecondLeader: Story = { name: 'Second leader', args: { people: 'English', ruler: 1 } };
export const OwnNames: Story = { name: 'Own names', args: { people: 'Greeks', peopleName: 'Adarians', leaderName: 'Queen Ada', color: PLAYER_COLOR_NAMES[4] } };
export const Hotseat: Story = { args: { people: 'Japanese', hotseat: 2 } };
export const Deficit: Story = { name: 'Deficit', args: { gold: 3, net: -4 } };
export const NoGame: Story = { name: 'No game', args: { inGame: false } };
