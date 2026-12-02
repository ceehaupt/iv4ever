import { emblemUrl } from '../render/emblems';
import { slotColor } from '../render/palette';
import type { SaveMeta } from '../sim/save';

const esc = (t: string): string =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

/** Knopf für einen Speicherstand: Wappen des eigenen Volks (fehlt bei älteren Ständen), Name, Runde, Zeitpunkt, Karte. */
export function saveButton(s: SaveMeta): string {
  const emblem = s.people !== undefined
    ? `<img class="save-emblem" alt="" src="${emblemUrl(s.people, slotColor(s.color ?? s.people), 64)}">`
    : '<span class="save-emblem"></span>';
  return `<button type="button" class="save-entry" data-slot="${esc(s.slot)}">${emblem}
    <span><strong>${esc(s.label)}</strong> · Runde ${s.turn}
    <small>${fmt.format(s.savedAt)} · ${esc(s.mapLabel)}</small></span></button>`;
}
