import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { Keymap } from '../ui/keymap';
import { DEFAULT_SETTINGS, type Settings, SettingsPanel, type SettingsTab } from '../ui/settings';
import { fromIndex, stage } from './helpers';

interface Args {
  tab: SettingsTab;
  graphics: Settings['graphics'];
  animations: Settings['animations'];
  musicOn: boolean;
  autoEndTurn: boolean;
  highContrast: boolean;
  colorblind: boolean;
  largeText: boolean;
  titleGlobeOff: boolean;
  onChange: (s: Settings) => void;
  onCapture: (capturing: boolean) => void;
}

const meta: Meta<Args> = {
  title: 'Menüs/Einstellungen',
  args: {
    tab: 'sound',
    graphics: DEFAULT_SETTINGS.graphics,
    animations: DEFAULT_SETTINGS.animations,
    musicOn: DEFAULT_SETTINGS.musicOn,
    autoEndTurn: DEFAULT_SETTINGS.autoEndTurn,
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
    animations: { control: 'inline-radio', options: ['fast', 'normal', 'off'] },
  },
  render: ({ tab, onChange, onCapture, ...s }, ctx) => {
    const root = stage(ctx, fromIndex('settingspanel'));
    // Hinweis: Änderungen landen im localStorage des Storybook-Servers, nicht in dem des Spiels.
    const panel = new SettingsPanel({ ...DEFAULT_SETTINGS, ...s }, onChange, new Keymap(), onCapture);
    panel.show();
    panel.selectTab(tab);
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const Standard: Story = {};
export const Barrierearm: Story = { args: { tab: 'display', highContrast: true, colorblind: true, largeText: true, animations: 'off' } };
export const Tastenbelegung: Story = { args: { tab: 'keys' } };
