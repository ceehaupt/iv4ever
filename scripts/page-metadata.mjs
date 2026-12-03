import { common } from '../src/i18n/en/common.ts';

/** Normalize the configured deployment origin without inheriting seat links or preview query strings. */
export function publicSiteUrl(value) {
  if (!value?.trim()) return undefined;
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('VITE_SITE_URL must be an HTTP(S) origin without credentials, a path, query or fragment.');
  }
  return url.origin;
}

/** Tags are emitted during HTML transformation so crawlers need no JavaScript. */
export function pageMetadata(editor, siteUrl) {
  const origin = publicSiteUrl(siteUrl);
  const page = editor ? '/editor.html' : '/';
  const image = `${origin ?? ''}/social-preview.png`;
  const titleKey = editor ? 'meta.editorTitle' : 'meta.gameTitle';
  const descriptionKey = editor ? 'meta.editorDescription' : 'meta.gameDescription';
  const meta = (attrs) => ({ tag: 'meta', attrs, injectTo: 'head' });
  const content = (name, value) => meta({ name, content: value });
  const property = (name, value) => meta({ property: name, content: value });
  const localized = (name, key, og = false) =>
    meta({ [og ? 'property' : 'name']: name, content: common[key], 'data-i18n-content': key });
  const tags = [
    localized('description', descriptionKey),
    content('application-name', 'IV4ever'),
    content('theme-color', '#101c2a'),
    content('robots', 'index, follow, max-image-preview:large'),
    property('og:type', 'website'),
    property('og:site_name', 'IV4ever'),
    localized('og:title', titleKey, true),
    localized('og:description', descriptionKey, true),
    property('og:locale', 'en_US'),
    property('og:locale:alternate', 'de_DE'),
    property('og:image', image),
    property('og:image:type', 'image/png'),
    property('og:image:width', '1200'),
    property('og:image:height', '630'),
    localized('og:image:alt', 'meta.previewAlt', true),
    content('twitter:card', 'summary_large_image'),
    localized('twitter:title', titleKey),
    localized('twitter:description', descriptionKey),
    content('twitter:image', image),
    localized('twitter:image:alt', 'meta.previewAlt'),
  ];
  if (origin) tags.push(
    property('og:url', origin + page),
    { tag: 'link', attrs: { rel: 'canonical', href: origin + page }, injectTo: 'head' },
  );
  return tags;
}
