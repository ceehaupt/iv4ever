import { t } from '../i18n';
import type { VictoryType } from '../sim/victory';

export const escapeUi = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const paths = {
  research: '<path d="M9 3h6m-5 0v7L4 19a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7 15h10"/>',
  diplomacy: '<path d="M3 4v17m18-17v17M3 5h7l2 3h9M3 13h7l2-3h9"/>',
  doctrines: '<path d="M7 3h12v17H7a3 3 0 0 1 0-6h12M7 3a3 3 0 0 0-3 3v11m6-10h6m-6 4h6"/>',
  city: '<path d="M3 21h18M5 21V10h5v11m4 0V4h5v17M7 6v1m9 1h1m-1 4h1m-1 4h1"/>',
  gold: '<circle cx="12" cy="12" r="9"/><path d="M14 8h-3a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-3m2-10v12"/>',
  trade: '<path d="M12 3v18M6 21h12M3 7l9-3 9 3M5 7l-3 7h6L5 7Zm14 0-3 7h6l-3-7Z"/>',
  shield: '<path d="M12 3 3 6v6c0 5 9 10 9 10s9-5 9-10V6l-9-3Z"/>',
  book: '<path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1m0-15c3-2 6-2 10-1v15c-4-1-7-1-10 1V5Z"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7m2-4v5l3 2"/>',
  settings: '<path d="M3 6h18M3 12h18M3 18h18"/><rect x="7" y="3" width="4" height="6" rx="1"/><rect x="15" y="9" width="4" height="6" rx="1"/><rect x="6" y="15" width="4" height="6" rx="1"/>',
  save: '<path d="M4 3h13l4 4v14H3V3h1Zm3 0v7h10V3M7 21v-7h10v7"/>',
  load: '<path d="M3 7V4h7l3 3h8v3M3 21l3-10h16l-3 10H3Z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  players: '<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 4a3 3 0 0 1 0 6m2 4a6 6 0 0 1 3 5v2"/>',
  chat: '<path d="M3 3h18v14H9l-6 4V3Zm4 5h10M7 12h7"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15 9-2 4-4 2 2-4 4-2Z"/>',
  trophy: '<path d="M7 3h10v7a5 5 0 0 1-10 0V3Zm0 2H3v3a5 5 0 0 0 5 5m9-8h4v3a5 5 0 0 1-5 5m-4 2v6m-5 0h10"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M10 3h4l1 4H9l1-4ZM6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
  undo: '<path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v3"/>',
  play: '<path d="m8 4 12 8-12 8V4Z"/>',
  collapse: '<path d="m6 15 6-6 6 6"/>',
} as const;

export type GameIcon = keyof typeof paths;
export const gameIcon = (name: GameIcon): string => `<svg class="game-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
export const gameClose = (label = t('ui.closeWindow')): string => `<button type="button" class="ui-close" data-close aria-label="${escapeUi(label)}" title="${escapeUi(t('ui.closeEsc'))}">${gameIcon('close')}</button>`;

/** Name of a victory type in the current language. */
export const victoryName = (type: VictoryType): string => t(`victory.name.${type}`);

export function gameHeader(title: string, subtitle: string, icon: GameIcon, closable = true): string {
  return `<header class="ui-header"><div class="ui-heading">${gameIcon(icon)}<div><h2>${escapeUi(title)}</h2><p>${escapeUi(subtitle)}</p></div></div>${closable ? gameClose(t('ui.closeNamed', { name: title })) : ''}</header>`;
}

/** Contain Tab navigation in a game window without changing the configured game shortcuts. */
export function bindWindowFocus(el: HTMLElement): void {
  el.addEventListener('keydown', (event) => {
    if (el.hidden) return;
    if (event.key !== 'Tab') return;
    event.stopPropagation();
    const items = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, summary, a[href], [tabindex="0"]')].filter((item) => item.getClientRects().length);
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
}

/** Live game updates preserve the reader's scroll position and focused control. */
export function replaceWindowContents(el: HTMLElement, html: string): void {
  const active = document.activeElement as HTMLElement | null;
  const wasFocused = active && el.contains(active);
  const attributes = wasFocused ? [...active.attributes].filter((attr) => attr.name.startsWith('data-')) : [];
  const selector = wasFocused && active.id ? `#${CSS.escape(active.id)}` : attributes.length
    ? `${active!.tagName}${attributes.map((attr) => `[${attr.name}="${CSS.escape(attr.value)}"]`).join('')}` : null;
  const scroll = ['.window-content', '.city-content', '.tech-scroll'].map((selector) => {
    const node = el.querySelector(selector);
    return { selector, top: node?.scrollTop ?? 0, left: node?.scrollLeft ?? 0 };
  });
  el.innerHTML = html;
  for (const { selector, top, left } of scroll) { const node = el.querySelector(selector); if (node) { node.scrollTop = top; node.scrollLeft = left; } }
  if (wasFocused) (selector ? el.querySelector<HTMLElement>(selector) : null)?.focus({ preventScroll: true });
}
