import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import { showCivBadge } from '../ui/civBadge';
import { GameUi } from '../ui/gameUi';
import { TechPanel } from '../ui/techPanel';
import { research, tech } from './fixtures';
import { fromIndex, stage } from './helpers';

interface Args {
  turn: number;
  readyUnits: number;
  gold: number;
  researchChosen: boolean;
  offers: number;
  idleCities: number;
  onEndTurn: () => void;
  onOpenTech: () => void;
  onOpenDiplomacy: () => void;
  onRate: (rate: number) => void;
}

const meta: Meta<Args> = {
  title: 'UI/Turn panel',
  args: {
    turn: 12,
    readyUnits: 2,
    gold: 34,
    researchChosen: true,
    offers: 0,
    idleCities: 0,
    onEndTurn: fn(),
    onOpenTech: fn(),
    onOpenDiplomacy: fn(),
    onRate: fn(),
  },
  argTypes: { readyUnits: { control: { type: 'range', min: 0, max: 9 } }, idleCities: { control: { type: 'range', min: 0, max: 9 } } },
  render: (a, ctx) => {
    // GameUi also binds the unit, save and message elements – all from index.html.
    const root = stage(ctx, fromIndex('topbar', 'saves', 'unitpanel', 'turnpanel', 'log', 'toast'));
    const ui = new GameUi({
      onEndTurn: a.onEndTurn,
      onOpenTech: a.onOpenTech,
      onOpenDiplomacy: a.onOpenDiplomacy,
      onRate: a.onRate,
      onAction: fn(),
      onSelectUnit: fn(),
      onSave: fn(),
      onOpenLoad: fn(),
      onLoad: fn(),
      onDelete: fn(),
      onExport: fn(),
      onImport: fn(),
      onEventClick: fn(),
      onIdleCity: fn(),
    });
    const r = a.researchChosen
      ? research({ known: [tech('agriculture')], current: tech('pottery'), goal: tech('pottery'), progress: 10 })
      : research({ known: [tech('agriculture')] });
    ui.setTurn(a.turn, a.readyUnits);
    ui.setEconomy({
      gold: a.gold, net: 3, trade: 8, research: 5, researchTotal: r.progress, rate: 60,
      goldIncome: 5, cityUpkeep: 1, unitUpkeep: 1, freeUnits: 3,
    });
    ui.setResearch(TechPanel.summary(r), !a.researchChosen);
    ui.setDiplomacy(a.offers);
    // Top bar and turn panel as in a running game (empire badge, leader line).
    showCivBadge({ name: PERSONAS[0].people, slot: 0, ruler: 0, color: slotColor(0) });
    ui.setIdleCities(a.idleCities);
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const NoResearchGoal: Story = { name: 'No research goal', args: { researchChosen: false } };
export const AllOrdersGiven: Story = { name: 'All orders given', args: { readyUnits: 0 } };
export const IdleCities: Story = { name: 'Cities without orders', args: { idleCities: 2 } };
export const DiplomacyOffer: Story = { name: 'Diplomacy offer', args: { offers: 2 } };
