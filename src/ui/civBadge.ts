import { emblemUrl } from '../render/emblems';
import { t } from '../i18n';
import * as N from '../i18n/rules';
import { leaderOf, PERSONAS } from '../sim/rules/leaders';
import { leaderBio, leaderImageUrl } from './leaderBios';

/** What the top bar and the turn panel show about the own civilization (from PlayerView). */
export interface CivInfo {
  /** Player name in the reader's language (i18n/render.ts displayName): civilization, own name or "Player n (civilization)". */
  name: string;
  /** Self-chosen leader name (otherwise the leader's). */
  leader?: string;
  slot?: number;
  ruler?: number;
  /** Player color 0xRRGGBB. */
  color: number;
  /** Player ID and hotseat numbering (PlayerView): then the civilization is the title and "Player n" the subtitle. */
  id?: number;
  numbered?: boolean;
  /** Self-chosen name of the civilization. */
  peopleName?: string;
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
  // Leader in the reader's language (identifiers for bio/portrait stay the English names).
  const rulerName = ruler && me.slot !== undefined ? N.leaderName(me.slot, me.ruler ?? 0) : undefined;
  if (line) {
    (line.firstElementChild as HTMLElement).style.background = css(me.color);
    const leader = me.leader ?? rulerName;
    line.lastElementChild!.textContent = leader ? `${leader} · ${me.name}` : me.name;
  }
  if (line) line.title = people && ruler && me.slot !== undefined
    ? `${rulerName}: ${ruler.traits.map((k) => `${N.traitName(k)} (${N.traitDescription(k)})`).join(', ')}\n${t('civ.uniqueUnitLine', { unit: N.unitName(people.unique) })}`
    : '';
  if (!people || me.slot === undefined) return;

  badge.style.setProperty('--civ-color', css(me.color));
  const emblem = $('civemblem') as HTMLImageElement;
  emblem.src = emblemUrl(me.slot, me.color, 80);
  emblem.alt = t('civ.emblem', { name: me.name });
  emblem.title = me.leader ? `${me.leader} · ${me.name}` : me.name;
  // Title: name of the civilization (own name if chosen); in hotseat "Player n (civilization)" → civilization on top, player below.
  // Subtitle: leader (own name if set) and in hotseat the player.
  const hotseat = me.numbered && me.id !== undefined;
  $('civtitle').textContent = hotseat ? me.peopleName ?? N.peopleName(me.slot) : me.name;
  $('civsub').textContent = [me.leader ?? rulerName, hotseat ? t('civ.playerN', { n: me.id! + 1 }) : undefined].filter(Boolean).join(' · ');
  // Leader portrait; author and license in the title (attribution as in the handbook).
  const face = $('civleader') as HTMLImageElement;
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  face.hidden = !url;
  if (url && img) {
    face.src = url;
    face.alt = t('civ.leader', { name: me.leader ?? rulerName ?? ruler!.name });
    face.title = `${me.leader ?? rulerName ?? ruler!.name} · ${me.name}\n${t('hb.imageCredit', { artist: img.artist, license: img.license })}`;
  }
}
