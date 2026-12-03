import { fmtDate, t } from '../i18n';
import { leaderName } from '../i18n/rules';
import { emblemUrl } from '../render/emblems';
import { slotColor } from '../render/palette';
import { PERSONAS } from '../sim/rules/leaders';
import type { SaveMeta } from '../sim/save';
import { gameIcon } from './gameChrome';
import { leaderImageUrl } from './leaderBios';
import './saveEntry.css';

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Label of a save game: the fixed slots in the current language, otherwise as saved. */
export function saveLabel(s: SaveMeta): string {
  if (s.slot === 'auto') return t('saves.autosave');
  if (s.slot === 'quick') return t('saves.quicksave');
  return s.label;
}

/**
 * Save game row: load button (emblem and leader portrait of the own civilization – missing in older saves –, name, turn,
 * time, map) and a delete button (`data-delete`).
 */
export function saveButton(s: SaveMeta): string {
  const emblem = s.people !== undefined
    ? `<img class="save-emblem" alt="" src="${emblemUrl(s.people, slotColor(s.color ?? s.people), 64)}">`
    : `<span class="save-emblem">${gameIcon('save')}</span>`;
  const people = s.people !== undefined ? PERSONAS[s.people] : undefined;
  const rulerIndex = people?.leaders[s.ruler ?? 0] ? (s.ruler ?? 0) : 0;
  const ruler = people?.leaders[rulerIndex];
  const url = ruler ? leaderImageUrl(ruler.name) : undefined;
  const face = url ? `<img class="save-leader" alt="" src="${url}" title="${esc(leaderName(s.people!, rulerIndex))}">` : '';
  const label = saveLabel(s);
  return `<div class="save-row"><button type="button" class="ui-button save-entry" data-slot="${esc(s.slot)}" aria-label="${esc(t('saves.loadAria', { label, turn: s.turn }))}">
    <span class="save-identity${url ? ' has-portrait' : ''}" aria-hidden="true">${face}${emblem}</span>
    <span class="save-copy"><span class="save-heading"><strong>${esc(label)}</strong><span class="save-turn">${esc(t('saves.turn', { turn: s.turn }))}</span></span>
    <small class="save-meta"><span>${esc(fmtDate(s.savedAt))}</span><span>${esc(s.mapLabel)}</span></small></span>
    <span class="save-load-action" aria-hidden="true">${gameIcon('load')}</span></button>
    <button type="button" class="ui-button ui-button-icon danger save-delete" data-delete="${esc(s.slot)}" data-label="${esc(label)}"
      aria-label="${esc(t('saves.deleteAria', { label, turn: s.turn }))}" title="${esc(t('saves.deleteTitle'))}">${gameIcon('trash')}</button></div>`;
}
