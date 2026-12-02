import { emblemUrl } from '../render/emblems';
import { slotColor } from '../render/palette';
import type { SaveMeta } from '../sim/save';

const esc = (t: string): string =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fmt = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** Button for a save game: emblem of the own civilization (missing in older saves), name, turn, time, map. */
export function saveButton(s: SaveMeta): string {
  const emblem = s.people !== undefined
    ? `<img class="save-emblem" alt="" src="${emblemUrl(s.people, slotColor(s.color ?? s.people), 64)}">`
    : '<span class="save-emblem"></span>';
  return `<button type="button" class="save-entry" data-slot="${esc(s.slot)}">${emblem}
    <span><strong>${esc(s.label)}</strong> · Turn ${s.turn}
    <small>${fmt.format(s.savedAt)} · ${esc(s.mapLabel)}</small></span></button>`;
}
