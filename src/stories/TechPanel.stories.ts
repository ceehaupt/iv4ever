import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import type { ResearchView } from '../protocol';
import { TechPanel } from '../ui/techPanel';
import { research, tech } from './fixtures';
import { fromIndex, stage } from './helpers';

interface Args {
  research: ResearchView;
  onGoal: (tech: number) => void;
}

const meta: Meta<Args> = {
  title: 'UI/Technology tree',
  args: { research: research(), onGoal: fn() },
  render: (a, ctx) => {
    const root = stage(ctx, fromIndex('techpanel'));
    const panel = new TechPanel(a.onGoal);
    panel.update(a.research);
    panel.show();
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const GameStart: Story = {};

export const WithGoal: Story = {
  name: 'With research goal',
  args: {
    research: research({
      known: [tech('agriculture'), tech('hunting'), tech('mining')],
      goal: tech('writing'),
      current: tech('pottery'),
      progress: 14,
    }),
  },
};
