import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { msg } from '../i18n/msg';
import { setMsgContext } from '../i18n/say';
import type { PlayerView } from '../protocol';
import type { TurnEvent } from '../sim/city';
import { t } from '../i18n';
import { leaderName } from '../i18n/rules';
import { leaderBio, leaderImageUrl } from '../ui/leaderBios';
import { PERSONAS } from '../sim/rules/leaders';
import { UnitTypeId } from '../sim/rules/units';
import type { CombatEvent } from '../sim/war';
import { EventNotifications } from '../ui/eventNotifications';
import type { NoticeView } from '../ui/eventNoticeState';
import { techUnlockHtml } from '../ui/glossary';
import { installTooltips } from '../ui/tooltip';
import { tech } from './fixtures';
import { stage } from './helpers';

type Scenario = 'war' | 'peaceOffer' | 'alliance' | 'combat' | 'research' | 'researchGoal';

interface Args {
  scenario: Scenario;
  /** Show the leader's portrait (as in the game) or only the civilization's emblem. */
  portraits: boolean;
  animations: 'normal' | 'fast' | 'off';
  onRespond: (id: number, accept: boolean) => void;
  onLocate: (tile: number) => void;
  onTechTree: () => void;
  onTechChoice: () => void;
}

/** You (Romans) and two computer players that have been met. */
const PLAYERS: PlayerView[] = [
  { id: 0, name: 'Romans', human: true, barbarian: false, alive: true, slot: 0, color: 0 },
  { id: 1, name: 'Egyptians', human: false, barbarian: false, alive: true, slot: 2, color: 2, leader: PERSONAS[2].leaders[0].name },
  { id: 2, name: 'Persians', human: false, barbarian: false, alive: true, slot: 3, color: 3, leader: PERSONAS[3].leaders[0].name },
];

const combat = (over: Partial<CombatEvent>): CombatEvent => ({
  attacker: 50, attackerOwner: 1, attackerType: UnitTypeId.Archer, defender: 1, defenderOwner: 0, defenderType: UnitTypeId.Spearman,
  from: 40, tile: 41, ranged: false, dmgAtt: 12, dmgDef: 38, attackerDied: false, defenderDied: false, ...over,
});

function scenario(s: Scenario): { view: NoticeView; events: TurnEvent[]; combats: CombatEvent[] } {
  const view: NoticeView = {
    human: 0,
    players: PLAYERS,
    units: [{ id: 1, owner: 0, hp: 62 }, { id: 2, owner: 0, hp: 100 }] as NoticeView['units'],
    diplomacy: { pending: [], civs: [], cityStates: [], gold: 0 },
    research: { current: s === 'researchGoal' ? tech('mathematics') : -1 },
  };
  const events: TurnEvent[] = [];
  const combats: CombatEvent[] = [];
  if (s === 'war') events.push({ player: 0, tile: -1, msg: msg('event.warDeclared', { a: { player: 1 }, b: { player: 0 } }) });
  if (s === 'alliance') events.push({ player: 0, tile: -1, msg: msg('event.alliance', { a: { player: 0 }, b: { player: 2 } }) });
  if (s === 'peaceOffer') view.diplomacy.pending.push({ id: 7, from: 1, kind: 'peace', text: msg('diplo.offersPeace'), deal: { kind: 'deal', give: [], get: [], peace: true }, ultimatum: false, counter: false, answer: false });
  if (s === 'research' || s === 'researchGoal') events.push({ player: 0, tile: -1, msg: msg('event.researched', { tech: { tech: tech('iron') } }) });
  if (s === 'combat') {
    combats.push(combat({}));
    combats.push(combat({ defender: 2, defenderType: UnitTypeId.Warrior, attackerType: UnitTypeId.Horseman, tile: 43, attackerDied: true }));
  }
  return { view, events, combats };
}

/** The notifications attach to <body> (like in the game) – remove the previous story's instance first. */
function cleanBody(): void {
  document.getElementById('eventmodal')?.remove();
  document.getElementById('combatnotices')?.remove();
}

const meta: Meta<Args> = {
  title: 'UI/Event notifications',
  args: { scenario: 'war', portraits: true, animations: 'normal', onRespond: fn(), onLocate: fn(), onTechTree: fn(), onTechChoice: fn() },
  argTypes: {
    scenario: { control: 'select', options: ['war', 'peaceOffer', 'alliance', 'combat', 'research', 'researchGoal'] },
    animations: { control: 'inline-radio', options: ['normal', 'fast', 'off'] },
  },
  render: (a, ctx) => {
    cleanBody();
    installTooltips(); // as in the game (main.ts): terms in the notice open their tooltip
    const root = stage(ctx, '<div style="min-height: 100vh"></div>');
    setMsgContext({ viewer: 0, player: (id) => PLAYERS[id] });
    const notices = new EventNotifications({
      canShow: () => true,
      canRespond: () => true,
      onRespond: a.onRespond,
      onNegotiate: () => {},
      onLocate: a.onLocate,
      onTechTree: a.onTechTree,
      onTechChoice: a.onTechChoice,
      // You are the Romans: Iron Working unlocks their Legionary instead of the Swordsman.
      unlocksOf: (id) => techUnlockHtml(id, false, { people: PERSONAS[0] }),
      // As in the game (main.ts): portrait with the leader's name in the reader's language and the image credit.
      faceOf: (id) => {
        const p = PLAYERS[id];
        const name = p?.slot !== undefined ? PERSONAS[p.slot].leaders[0].name : undefined;
        const url = a.portraits && name ? leaderImageUrl(name) : undefined;
        const img = name ? leaderBio(name)?.image : undefined;
        return url && img ? { url, credit: t('ui.imageCredit', { name: leaderName(p.slot!, 0), artist: img.artist, license: img.license }) } : undefined;
      },
    });
    notices.applySettings({ animations: a.animations, unitStyle: 'badge' });
    const { view, events, combats } = scenario(a.scenario);
    notices.update(view, events, combats);
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const WarDeclared: Story = { name: 'War declared' };
export const PeaceOffer: Story = { name: 'Peace offer (accept / decline)', args: { scenario: 'peaceOffer' } };
export const Alliance: Story = { args: { scenario: 'alliance', portraits: false } };
export const ResearchComplete: Story = { name: 'Research complete', args: { scenario: 'research' } };
export const ResearchCompleteWithGoal: Story = { name: 'Research complete (goal continues)', args: { scenario: 'researchGoal' } };
export const CombatReports: Story = { name: 'Combat reports', args: { scenario: 'combat' } };
