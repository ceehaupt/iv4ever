/// <reference types="node" />
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogMarkdown } from './catalog';

// docs/RULES-DATA.md is generated from the rule tables. `npm run docs` rewrites it;
// this test fails if someone changes the rules without updating the file.
const FILE = new URL('../../../docs/RULES-DATA.md', import.meta.url);

describe('game data documentation', () => {
  it('docs/RULES-DATA.md is up to date', () => {
    const md = catalogMarkdown();
    if (process.env.UPDATE_DOCS) writeFileSync(FILE, md);
    expect(readFileSync(FILE, 'utf8')).toBe(md);
  });
});
