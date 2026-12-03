import { lang, tUnchecked } from './index';

/**
 * Static markup (index.html, editor.html): elements name their text by key, replaced at startup.
 *   data-i18n="key"             → text content
 *   data-i18n-html="key"        → inner HTML (only for texts from the language files that contain markup, e.g. <kbd>)
 *   data-i18n-title="key"       → title
 *   data-i18n-aria-label="key"  → aria-label
 *   data-i18n-placeholder="key" → placeholder
 *   data-i18n-content="key"     → metadata content
 * The English text stays in the markup as a fallback (and for readers of the HTML).
 */
const ATTRS = ['title', 'aria-label', 'placeholder', 'content'] as const;

export function translateDom(root: ParentNode = document): void {
  if (root === document) document.documentElement.lang = lang();
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = tUnchecked(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-html]')) el.innerHTML = tUnchecked(el.dataset.i18nHtml!);
  for (const attr of ATTRS) {
    const data = `data-i18n-${attr}`;
    for (const el of root.querySelectorAll<HTMLElement>(`[${data}]`)) el.setAttribute(attr, tUnchecked(el.getAttribute(data)!));
  }
  if (root === document) {
    const german = lang() === 'de';
    document.querySelector('meta[property="og:locale"]')?.setAttribute('content', german ? 'de_DE' : 'en_US');
    document.querySelector('meta[property="og:locale:alternate"]')?.setAttribute('content', german ? 'en_US' : 'de_DE');
  }
}
