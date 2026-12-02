import { emblemUrl } from '../render/emblems';
import { leaderOf, PERSONAS } from '../sim/rules/leaders';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { leaderBio, leaderImageUrl } from './leaderBios';

/** What the top bar and the turn panel show about the own civilization (from PlayerView). */
export interface CivInfo {
  /** Player name: civilization name, own name or in hotseat "Player n (civilization)". */
  name: string;
  /** Self-chosen leader name (otherwise the leader's). */
  leader?: string;
  slot?: number;
  ruler?: number;
  /** Player color 0xRRGGBB. */
  color: number;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const $ = (id: string) => document.getElementById(id)!;

/**
 * Fill the empire badge top left (leader portrait framed in the player color, emblem as a seal, empire title, leader)
 * and the leader line in the turn panel. `undefined` = no running game (badge off, logo on).
 */
export function showCivBadge(me: CivInfo | undefined): void {
  // The leader line in the turn panel is missing in stories that only show the top bar.
  const line = document.getElementById('civname');
  const badge = $('civbadge');
  if (line) line.hidden = !me;
  const people = me?.slot !== undefined ? PERSONAS[me.slot] : undefined;
  badge.hidden = !people;
  if (!me) return;
  const ruler = leaderOf(me);
  if (line) {
    (line.firstElementChild as HTMLElement).style.background = css(me.color);
    const leader = me.leader ?? ruler?.name;
    line.lastElementChild!.textContent = leader ? `${leader} · ${me.name}` : me.name;
  }
  if (line) line.title = people && ruler
    ? `${ruler.name}: ${ruler.traits.map((t) => `${TRAITS[t].name} (${TRAITS[t].description})`).join(', ')}\nSpezialeinheit: ${UNIT_TYPES[people.unique].name}`
    : '';
  if (!people || me.slot === undefined) return;

  badge.style.setProperty('--civ-color', css(me.color));
  const emblem = $('civemblem') as HTMLImageElement;
  emblem.src = emblemUrl(me.slot, me.color, 80);
  emblem.alt = `Emblem: ${me.name}`;
  emblem.title = me.leader ? `${me.leader} · ${me.name}` : me.name;
  // Title: name of the civilization (own name if chosen); in hotseat "Player n (civilization)" → civilization on top, player below.
  // Subtitle: leader (own name if set) and in hotseat the player.
  const hotseat = /^(Player \d+) \((.*)\)$/.exec(me.name);
  $('civtitle').textContent = hotseat ? hotseat[2] : me.name;
  $('civsub').textContent = [me.leader ?? ruler?.name, hotseat?.[1]].filter(Boolean).join(' · ');
  // Leader portrait; author and license in the title (attribution as in the handbook).
  const face = $('civleader') as HTMLImageElement;
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  face.hidden = !url;
  if (url && img) {
    face.src = url;
    face.alt = `Leader: ${me.leader ?? ruler!.name}`;
    face.title = `${me.leader ?? ruler!.name} · ${me.name}\nBild: ${img.artist}, ${img.license}`;
  }
}
