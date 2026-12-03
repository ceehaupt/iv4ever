import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../sim/rules/buildings';
import { TECHS } from '../sim/rules/techs';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { withLang } from '../i18n';
import { linkify, tipEntry, tipHtml } from './glossary';

describe('glossary for nested tooltips', () => {
  it('provides entries for all rule tables', () => {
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

  it('links terms in the text, longer ones first and not to itself', () => {
    const html = linkify('New land units are battle-hardened (e.g. as Veteran), trade routes +50%.');
    expect(html).toContain('data-tip="concept:experienced"');
    expect(html).toContain('data-tip="rank:1"');
    expect(html).toContain('>trade routes</span>');
    expect(linkify('Veteran', 'rank:1')).toBe('Veteran');
  });

  it('trait "Martial" leads nested via "battle-hardened" to "Veteran"', () => {
    expect(tipHtml('trait:martial')).toContain('data-tip="concept:experienced"');
    expect(tipHtml('concept:experienced')).toContain('data-tip="rank:1"');
    expect(tipHtml('rank:1')).toContain('data-tip="concept:award"');
  });

  it('escapes HTML in the text', () => {
    expect(linkify('<b>')).toBe('&#60;b&#62;');
  });

  it('links German terms and shows German entries', () => {
    withLang('de', () => {
      const html = linkify('Neue Landeinheiten sind kampferfahren, Handelsrouten +50 %, Palisaden kosten die Hälfte.');
      expect(html).toContain('data-tip="concept:experienced"');
      expect(html).toContain('>Handelsrouten</span>');
      expect(html).toContain('data-tip="building:palisade"');
      expect(tipEntry('unit:0')?.title).toBe('Siedler');
      expect(tipEntry('rank:1')?.kind).toBe('Rang');
    });
    // The English aliases are not mixed up with the German ones.
    expect(linkify('Handelsrouten')).toBe('Handelsrouten');
  });
});
