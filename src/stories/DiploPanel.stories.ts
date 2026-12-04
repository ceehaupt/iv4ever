import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { msg } from '../i18n/msg';
import type { CityStateView, DiplomacyView, VictoryView } from '../protocol';
import { BuildingId } from '../sim/rules/buildings';
import { GIFT_AMOUNTS, giftInfluence } from '../sim/rules/cityStates';
import { DiploPanel } from '../ui/diploPanel';
import { fromIndex, stage } from './helpers';

interface Args {
  diplomacy: DiplomacyView;
  onGift: (cs: number, gold: number) => void;
  onDeclareWar: (civ: number) => void;
}

const gifts = GIFT_AMOUNTS.map((gold) => ({ gold, influence: giftInfluence(gold, 80) }));
const cityState = (over: Partial<CityStateView>): CityStateView => ({
  id: 7, name: 'Ugarit', kind: 'seafaring', influence: 12, status: 'neutral', ally: -1, allyInfluence: 0, war: false, quest: null, gifts, ...over,
});

const victory: VictoryView = {
  progress: { landShare: 0.12, popShare: 0.18, cultureCities: 0, score: 240, rank: 2, turnsLeft: 220 },
  winner: null, humanAlive: true, ranking: [{ id: 0, name: 'You', score: 240 }, { id: 1, name: 'Greeks', score: 260 }], turnLimit: 300,
};

const meta: Meta<Args> = {
  title: 'UI/Diplomacy',
  args: {
    onGift: fn(),
    onDeclareWar: fn(),
    diplomacy: {
      civs: [],
      pending: [],
      gold: 180,
      cityStates: [
        cityState({ id: 7, name: 'Ugarit', kind: 'seafaring', influence: 34, status: 'friend', ally: 1, allyInfluence: 71, quest: msg('quest.camp', { city: 'Ugarit' }) }),
        cityState({ id: 8, name: 'Timbuktu', kind: 'merchant', influence: 82, status: 'ally', ally: 0, allyInfluence: 82, quest: msg('quest.wonder', { building: { building: BuildingId.GreatAmphitheater } }) }),
        cityState({ id: 9, name: 'Knossos', kind: 'artisan', influence: 0, status: 'neutral', ally: -2, allyInfluence: 64 }),
        cityState({ id: 10, name: 'Aksum', kind: 'martial', influence: -60, status: 'angry', war: true }),
      ],
    },
  },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('diplopanel'));
    const panel = new DiploPanel({ onDeclareWar: a.onDeclareWar, onPropose: fn(), onRespond: fn(), onCounter: fn(), onCancelAlliance: fn(), onGift: a.onGift });
    panel.me = 0;
    panel.nameOf = (id) => (id === 1 ? 'Greeks' : undefined);
    panel.update(a.diplomacy, victory);
    panel.toggle();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const CityStates: Story = { name: 'City-states' };

const civ = (over: Partial<DiplomacyView['civs'][number]>): DiplomacyView['civs'][number] => ({
  id: 1, name: 'Greeks', leader: 'Pericles', war: false, openBorders: true, alliance: false, attitude: 2,
  attitudeLabel: msg('diplo.attitudeFavorable'), powerRatio: 1.3, gold: 240, techsToGet: [3, 5], techsToGive: [2],
  citiesToGet: [{ id: 11, name: 'Corinth', size: 5 }], citiesToGive: [{ id: 4, name: 'Antium', size: 3 }],
  treaties: [], ...over,
});

/** Negotiation tables: trade at peace (with a running tribute), peace terms at war, a counter-proposal and an ultimatum. */
export const Negotiation: Story = {
  args: {
    diplomacy: {
      gold: 180,
      cityStates: [],
      civs: [
        civ({ treaties: [{ youPay: false, amount: 12, turnsLeft: 14 }] }),
        civ({ id: 2, name: 'Persians', leader: 'Cyrus', war: true, openBorders: false, attitude: -6, attitudeLabel: msg('diplo.attitudeHostile'), powerRatio: 1.8, citiesToGet: [], citiesToGive: [{ id: 4, name: 'Antium', size: 3 }, { id: 6, name: 'Ostia', size: 2 }] }),
      ],
      pending: [
        {
          id: 3, from: 2, kind: 'deal', ultimatum: false, counter: true, answer: true,
          deal: { kind: 'deal', give: [], get: [{ kind: 'goldPerTurn', amount: 8, turns: 20 }, { kind: 'city', city: 6 }], peace: true },
          text: msg('diplo.counter', { text: { msg: msg('diplo.offersPeaceTerms', { give: { msg: msg('diplo.nothing') }, get: { msg: msg('diplo.and', { a: { msg: msg('diplo.goldPerTurn', { amount: 8, turns: 20 }) }, b: { msg: msg('diplo.city', { city: 'Ostia' }) } }) } }) } }),
        },
        {
          id: 4, from: 1, kind: 'deal', ultimatum: true, counter: false, answer: false,
          deal: { kind: 'deal', give: [], get: [{ kind: 'gold', amount: 120 }], ultimatum: true },
          text: msg('diplo.ultimatum', { get: { msg: msg('diplo.gold', { amount: 120 }) } }),
        },
      ],
    },
  },
};
