import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { msg } from '../i18n/msg';
import { setMsgContext } from '../i18n/say';
import type { PlayerView } from '../protocol';
import type { HistoryEvent } from '../sim/city';
import { EventLog } from '../ui/eventLog';
import { tech } from './fixtures';
import { stage } from './helpers';

interface Args {
  /** Number of turns of history (a few events per turn). */
  turns: number;
  onLocate: (tile: number) => void;
}

const PLAYERS: PlayerView[] = [
  { id: 0, name: 'Romans', human: true, barbarian: false, alive: true, slot: 0, color: 0 },
  { id: 1, name: 'Egyptians', human: false, barbarian: false, alive: true, slot: 2, color: 2 },
];

/** A plausible chronicle: founding, research, contact, war and peace. */
function history(turns: number): HistoryEvent[] {
  const out: HistoryEvent[] = [{ turn: 1, player: 0, tile: -1, msg: msg('event.gameStarted') }];
  const cities = ['Roma', 'Antium', 'Cumae', 'Neapolis', 'Ravenna'];
  const techs = ['pottery', 'bronze', 'writing', 'masonry', 'currency', 'mathematics', 'philosophy'];
  for (let turn = 1; turn <= turns; turn++) {
    if (turn % 9 === 1) out.push({ turn, player: 0, tile: 120 + turn, msg: msg('event.cityFounded', { city: cities[Math.floor(turn / 9) % cities.length] }) });
    if (turn % 5 === 0) out.push({ turn, player: 0, tile: -1, msg: msg('event.researched', { tech: { tech: tech(techs[(turn / 5 - 1) % techs.length]) } }) });
    if (turn === 12) out.push({ turn, player: 0, tile: 300, msg: msg('event.firstContact', { other: { player: 1 }, leader: { leaderOf: 1 } }) });
    if (turn === 20) out.push({ turn, player: 0, tile: -1, msg: msg('event.warDeclared', { a: { player: 1 }, b: { player: 0 } }) });
    if (turn === 27) out.push({ turn, player: 0, tile: -1, msg: msg('event.peace', { a: { player: 0 }, b: { player: 1 } }) });
  }
  return out;
}

const meta: Meta<Args> = {
  title: 'UI/Event log',
  args: { turns: 30, onLocate: fn() },
  argTypes: { turns: { control: { type: 'range', min: 0, max: 200 } } },
  render: (a, ctx) => {
    // The log attaches to <body> (like in the game) – remove the previous story's instance first.
    document.getElementById('eventlog')?.remove();
    const root = stage(ctx, '<div style="min-height: 100vh"></div>');
    setMsgContext({ viewer: 0, player: (id) => PLAYERS[id] });
    const log = new EventLog(a.onLocate);
    log.applySettings({ animations: 'off' });
    log.update(a.turns ? history(a.turns) : []);
    log.show();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Chronicle: Story = {};
export const LongGame: Story = { name: 'Long game (load older)', args: { turns: 200 } };
export const Empty: Story = { args: { turns: 0 } };
