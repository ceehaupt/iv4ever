import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { Keymap } from '../ui/keymap';
import { DEFAULT_SETTINGS, type Settings, SettingsPanel, type SettingsTab } from '../ui/settings';
import { fromIndex, stage } from './helpers';

interface Args {
  tab: SettingsTab;
  graphics: Settings['graphics'];
  unitStyle: Settings['unitStyle'];
  animations: Settings['animations'];
  musicOn: boolean;
  autoEndTurn: boolean;
  showTurnEvents: boolean;
  highContrast: boolean;
  colorblind: boolean;
  largeText: boolean;
  titleGlobeOff: boolean;
  onChange: (s: Settings) => void;
  onCapture: (capturing: boolean) => void;
}

const meta: Meta<Args> = {
  title: 'Menus/Settings',
  args: {
    tab: 'sound',
    graphics: DEFAULT_SETTINGS.graphics,
    unitStyle: DEFAULT_SETTINGS.unitStyle,
    animations: DEFAULT_SETTINGS.animations,
    musicOn: DEFAULT_SETTINGS.musicOn,
    autoEndTurn: DEFAULT_SETTINGS.autoEndTurn,
    showTurnEvents: DEFAULT_SETTINGS.showTurnEvents,
    highContrast: DEFAULT_SETTINGS.highContrast,
    colorblind: DEFAULT_SETTINGS.colorblind,
    largeText: DEFAULT_SETTINGS.largeText,
    titleGlobeOff: DEFAULT_SETTINGS.titleGlobeOff,
    onChange: fn(),
    onCapture: fn(),
  },
  argTypes: {
    tab: { control: 'inline-radio', options: ['sound', 'game', 'display', 'keys'] },
    graphics: { control: 'inline-radio', options: ['simple', 'detailed'] },
    unitStyle: { control: 'inline-radio', options: ['lowpoly', 'detailed', 'badge'] },
    animations: { control: 'inline-radio', options: ['fast', 'normal', 'off'] },
  },
  render: ({ tab, onChange, onCapture, ...s }, ctx) => {
    const root = stage(ctx, fromIndex('settingspanel'));
    // Note: changes end up in the Storybook server's localStorage, not in the game's.
    const panel = new SettingsPanel({ ...DEFAULT_SETTINGS, ...s }, onChange, new Keymap(), onCapture);
    panel.show();
    panel.selectTab(tab);
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const MusicOff: Story = { args: { musicOn: false } };
export const Game: Story = { args: { tab: 'game', autoEndTurn: true } };
export const Display: Story = { args: { tab: 'display' } };
export const UnitBadges: Story = { args: { tab: 'display', unitStyle: 'badge' } };
export const Accessible: Story = { args: { tab: 'display', highContrast: true, colorblind: true, largeText: true, animations: 'off' } };
export const KeyBindings: Story = { args: { tab: 'keys' } };
