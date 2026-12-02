import { emblemUrl } from '../render/emblems';
import { slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import type { SaveMeta } from '../sim/save';
import { leaderImageUrl } from './leaderBios';

const esc = (t: string): string =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

/** Knopf für einen Speicherstand: Wappen und Herrscherbild des eigenen Volks (fehlen bei älteren Ständen), Name, Runde, Zeitpunkt, Karte. */
export function saveButton(s: SaveMeta): string {
  const emblem = s.people !== undefined
    ? `<img class="save-emblem" alt="" src="${emblemUrl(s.people, slotColor(s.color ?? s.people), 64)}">`
    : '<span class="save-emblem"></span>';
  const people = s.people !== undefined ? PERSONAS[s.people] : undefined;
  const ruler = people?.leaders[s.ruler ?? 0] ?? people?.leaders[0];
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const face = url ? `<img class="save-leader" alt="" src="${url}" title="${esc(ruler!.name)}">` : '';
  return `<button type="button" class="save-entry" data-slot="${esc(s.slot)}">${emblem}${face}
    <span><strong>${esc(s.label)}</strong> · Runde ${s.turn}
    <small>${fmt.format(s.savedAt)} · ${esc(s.mapLabel)}</small></span></button>`;
}
