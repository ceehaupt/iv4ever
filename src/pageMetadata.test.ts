import { describe, expect, it } from 'vitest';
import { pageMetadata, publicSiteUrl } from '../scripts/page-metadata.mjs';

describe('sharing metadata', () => {
  it('uses the configured origin for game and editor canonical URLs and preview images', () => {
    for (const [editor, path] of [[false, '/'], [true, '/editor.html']] as const) {
      const tags = pageMetadata(editor, ' https://game.example.org/ ');
      expect(tags.find((tag) => tag.attrs?.rel === 'canonical')?.attrs?.href).toBe(`https://game.example.org${path}`);
      expect(tags.find((tag) => tag.attrs?.property === 'og:url')?.attrs?.content).toBe(`https://game.example.org${path}`);
      expect(tags.find((tag) => tag.attrs?.property === 'og:image')?.attrs?.content).toBe('https://game.example.org/social-preview.png');
      expect(tags.find((tag) => tag.attrs?.name === 'twitter:card')?.attrs?.content).toBe('summary_large_image');
      expect(tags.find((tag) => tag.attrs?.property === 'og:image:width')?.attrs?.content).toBe('1200');
      expect(tags.find((tag) => tag.attrs?.property === 'og:image:height')?.attrs?.content).toBe('630');
      expect(tags.find((tag) => tag.attrs?.name === 'description')?.attrs?.content).toContain(editor ? 'custom hex maps' : 'Build a civilization');
      expect(tags.find((tag) => tag.attrs?.property === 'og:image:alt')?.attrs?.['data-i18n-content']).toBe('meta.previewAlt');
    }
  });

  it('keeps local builds usable without inventing a public canonical URL', () => {
    const tags = pageMetadata(false);
    expect(tags.some((tag) => tag.attrs?.rel === 'canonical' || tag.attrs?.property === 'og:url')).toBe(false);
    expect(tags.find((tag) => tag.attrs?.property === 'og:image')?.attrs?.content).toBe('/social-preview.png');
    expect(publicSiteUrl('')).toBeUndefined();
    expect(publicSiteUrl('http://localhost:5199/')).toBe('http://localhost:5199');
  });

  it('rejects credentials, private seat fragments, query strings and non-web URLs', () => {
    for (const value of ['https://user:password@example.org', 'https://example.org/#seat=secret',
      'https://example.org/?game=private', 'https://example.org/path', 'javascript:alert(1)', 'file:///tmp/site', 'not a URL']) {
      expect(() => publicSiteUrl(value)).toThrow();
    }
  });
});
