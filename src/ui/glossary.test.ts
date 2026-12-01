import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../sim/rules/buildings';
import { TECHS } from '../sim/rules/techs';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { linkify, tipEntry, tipHtml } from './glossary';

describe('Glossar für verschachtelte Tooltips', () => {
  it('liefert Einträge für alle Regeltabellen', () => {
    const ids = [
      ...Object.keys(TRAITS).map((k) => `trait:${k}`),
      ...UNIT_TYPES.map((_, i) => `unit:${i}`),
      ...BUILDINGS.map((b) => `building:${b.key}`),
      ...TECHS.map((_, i) => `tech:${i}`),
      ...RANKS.slice(1).map((_, i) => `rank:${i + 1}`),
      ...AWARDS.map((a) => `award:${a.key}`),
    ];
    expect(ids.filter((id) => !tipEntry(id))).toEqual([]);
  });

  it('verlinkt Begriffe im Text, längere zuerst und ohne sich selbst', () => {
    const html = linkify('Neue Landeinheiten sind kampferfahren (z. B. als Veteran), Handelsrouten +50 %.');
    expect(html).toContain('data-tip="concept:experienced"');
    expect(html).toContain('data-tip="rank:1"');
    expect(html).toContain('>Handelsrouten</span>');
    expect(linkify('Veteran', 'rank:1')).toBe('Veteran');
  });

  it('Eigenschaft „Kriegerisch“ führt verschachtelt über „kampferfahren“ zu „Veteran“', () => {
    expect(tipHtml('trait:martial')).toContain('data-tip="concept:experienced"');
    expect(tipHtml('concept:experienced')).toContain('data-tip="rank:1"');
    expect(tipHtml('rank:1')).toContain('data-tip="concept:award"');
  });

  it('maskiert HTML im Text', () => {
    expect(linkify('<b>')).toBe('&#60;b&#62;');
  });
});
