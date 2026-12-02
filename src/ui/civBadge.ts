import { emblemUrl } from '../render/emblems';
import { leaderOf, PERSONAS } from '../sim/rules/leaders';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { leaderBio, leaderImageUrl } from './leaderBios';

/** Was die Kopfleiste und das Rundenfeld über das eigene Volk zeigen (aus PlayerView). */
export interface CivInfo {
  /** Name des Spielers: Volksname, eigener Name oder im Hotseat „Spieler n (Volk)“. */
  name: string;
  /** Selbst gewählter Herrschername (sonst der des Herrschers). */
  leader?: string;
  slot?: number;
  ruler?: number;
  /** Spielerfarbe 0xRRGGBB. */
  color: number;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const $ = (id: string) => document.getElementById(id)!;

/**
 * Reichsplakette oben links (Herrscherbild im Rahmen der Spielerfarbe, Wappen als Siegel, Reichstitel, Herrscher)
 * und die Herrscherzeile im Rundenfeld befüllen. `undefined` = kein laufendes Spiel (Plakette aus, Schriftzug an).
 */
export function showCivBadge(me: CivInfo | undefined): void {
  // Herrscherzeile im Rundenfeld fehlt in Stories, die nur die Kopfleiste zeigen.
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
  emblem.alt = `Wappen: ${me.name}`;
  emblem.title = me.leader ? `${me.leader} · ${me.name}` : me.name;
  // Titel: Name des Volks (eigener Name, falls gewählt); im Hotseat „Spieler n (Volk)“ → Volk oben, Spieler darunter.
  // Untertitel: Herrscher (ggf. eigener Name) und im Hotseat der Spieler.
  const hotseat = /^(Spieler \d+) \((.*)\)$/.exec(me.name);
  $('civtitle').textContent = hotseat ? hotseat[2] : me.name;
  $('civsub').textContent = [me.leader ?? ruler?.name, hotseat?.[1]].filter(Boolean).join(' · ');
  // Herrscherbild; Urheber und Lizenz im Titel (Nachweis wie im Handbuch).
  const face = $('civleader') as HTMLImageElement;
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const img = ruler ? leaderBio(ruler.name)?.image : undefined;
  face.hidden = !url;
  if (url && img) {
    face.src = url;
    face.alt = `Herrscher: ${me.leader ?? ruler!.name}`;
    face.title = `${me.leader ?? ruler!.name} · ${me.name}\nBild: ${img.artist}, ${img.license}`;
  }
}
