/// <reference types="node" />
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withLang } from '../../i18n';
import { catalog, catalogMarkdown, CATALOG_TABS } from './catalog';

// docs/RULES-DATA.md is generated from the rule tables. `npm run docs` rewrites it;
// this test fails if someone changes the rules without updating the file.
const FILE = new URL('../../../docs/RULES-DATA.md', import.meta.url);

describe('game data documentation', () => {
  it('docs/RULES-DATA.md is up to date', () => {
    const md = catalogMarkdown();
    if (process.env.UPDATE_DOCS) writeFileSync(FILE, md);
    expect(readFileSync(FILE, 'utf8')).toBe(md);
  });

  it('docs stay English even when the game runs in German', () => {
    expect(withLang('de', catalogMarkdown)).toBe(catalogMarkdown());
  });

  it('tables in German, columns by ID', () => {
    withLang('de', () => {
      const units = catalog('units');
      expect(units.title).toBe('Einheiten');
      expect(units.rows[0][0]).toContain('Siedler');
      expect(units.head[units.cols.indexOf('special')]).toBe('Besonderheit');
      expect(catalog('peoples').rows[0][0]).toBe('Römer');
    });
    for (const tab of CATALOG_TABS) {
      const x = catalog(tab);
      expect(x.cols.length).toBe(x.head.length);
    }
  });
});
