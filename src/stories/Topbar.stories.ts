import type { Meta, StoryObj } from '@storybook/html-vite';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import { showCivBadge } from '../ui/civBadge';
import { economyHtml } from '../ui/gameUi';
import { fromIndex, stage } from './helpers';

interface Args {
  /** Laufendes Spiel (Reichsplakette) oder Startzustand (Schriftzug). */
  inGame: boolean;
  people: string;
  /** Herrscher im Volk (0 = erster). */
  ruler: number;
  /** Spielerfarbe; „Farbe des Volks“ = Grundfarbe seines Platzes. */
  color: string;
  /** Eigener Volksname. */
  peopleName: string;
  /** Eigener Herrschername. */
  leaderName: string;
  /** Hotseat: Spielernummer (0 = kein Hotseat). */
  hotseat: number;
  /** Ressourcenleiste: Goldbestand und Überschuss je Runde. */
  gold: number;
  net: number;
}

const OWN_COLOR = 'Farbe des Volks';

/** Kopfleiste: links die Reichsplakette (im Spiel), rechts das Menü (Speichern, Laden, Handbuch, Einstellungen, Hauptmenü). */
const meta: Meta<Args> = {
  title: 'UI/Kopfleiste',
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
      name: a.hotseat ? `Spieler ${a.hotseat} (${people})` : people,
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
    document.getElementById('stats')!.textContent = '84×52 · Generierung 30 ms · Aufbau 2 ms';
    return root;
  },
};
export default meta;

type Story = StoryObj<Args>;

export const ImSpiel: Story = { name: 'Im Spiel' };
export const ZweiterHerrscher: Story = { name: 'Zweiter Herrscher', args: { people: 'Engländer', ruler: 1 } };
export const EigeneNamen: Story = { name: 'Eigene Namen', args: { people: 'Griechen', peopleName: 'Adarier', leaderName: 'Königin Ada', color: PLAYER_COLOR_NAMES[4] } };
export const Hotseat: Story = { args: { people: 'Japaner', hotseat: 2 } };
export const Schulden: Story = { name: 'Defizit', args: { gold: 3, net: -4 } };
export const OhneSpiel: Story = { name: 'Ohne Spiel', args: { inGame: false } };
