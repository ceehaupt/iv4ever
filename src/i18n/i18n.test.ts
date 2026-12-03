/// <reference types="node" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TENETS } from '../sim/religion';
import { PROCESSES } from '../sim/rules/processes';
import { BUILDINGS } from '../sim/rules/buildings';
import { DOCTRINES } from '../sim/rules/doctrines';
import { ERAS } from '../sim/rules/eras';
import { IMPROVEMENTS } from '../sim/rules/improvements';
import { PERSONAS } from '../sim/rules/leaders';
import { RESOURCES } from '../sim/rules/resources';
import { TECHS } from '../sim/rules/techs';
import { FEATURE, RELIEF, TERRAIN } from '../sim/rules/terrain';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { de } from './de';
import { rules as deRules } from './de/rules';
import { en } from './en';
import { leaderKey, peopleKey } from './rules';

/**
 * Keeps the languages in sync (docs/I18N.md):
 * - German has exactly the English keys, with the same kind of entry (text / function);
 * - German covers every rule entry (units, technologies …) and nothing stale;
 * - snapshot of the English source texts: when an English text changes, this test fails and names the keys –
 *   update the German translation, then `npm run i18n` records the new English state.
 */
const SNAPSHOT = new URL('./en.snapshot.json', import.meta.url);

/** English source texts: language files (functions by their source) and rule texts. */
function englishSources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(en)) out[k] = typeof v === 'function' ? v.toString() : v;
  const put = (k: string, v: string | undefined) => {
    if (v) out[`rules.${k}`] = v;
  };
  UNIT_TYPES.forEach((u) => put(`units.${u.key}`, u.name));
  BUILDINGS.forEach((b) => {
    put(`buildings.${b.key}.name`, b.name);
    put(`buildings.${b.key}.description`, b.description);
  });
  TECHS.forEach((x) => {
    put(`techs.${x.key}.name`, x.name);
    put(`techs.${x.key}.effect`, x.effect);
    put(`techs.${x.key}.description`, x.description);
  });
  IMPROVEMENTS.forEach((i) => i && put(`improvements.${i.key}`, i.name));
  TERRAIN.forEach((x) => put(`terrain.${x.key}`, x.name));
  RELIEF.forEach((x) => put(`relief.${x.key}`, x.name));
  FEATURE.forEach((x) => put(`features.${x.key}`, x.name));
  RESOURCES.forEach((r) => r && put(`resources.${r.key}`, r.name));
  DOCTRINES.forEach((d) => {
    put(`doctrines.${d.key}.name`, d.name);
    put(`doctrines.${d.key}.description`, d.description);
  });
  ERAS.forEach((e) => put(`eras.${e.key}`, e.name));
  Object.values(TRAITS).forEach((x) => {
    put(`traits.${x.key}.name`, x.name);
    put(`traits.${x.key}.description`, x.description);
  });
  RANKS.forEach((r, i) => put(`ranks.${i}`, r.name));
  AWARDS.forEach((a) => {
    put(`awards.${a.key}.name`, a.name);
    put(`awards.${a.key}.deed`, a.deed);
    put(`awards.${a.key}.description`, a.description);
  });
  PERSONAS.forEach((p, slot) => {
    put(`peoples.${peopleKey(slot)}`, p.people);
    p.leaders.forEach((l, r) => put(`peoples.${peopleKey(slot)}.leaders.${leaderKey(slot, r)}`, l.name));
  });
  TENETS.forEach((x) => {
    put(`tenets.${x.key}.name`, x.name);
    put(`tenets.${x.key}.description`, x.description);
  });
  PROCESSES.forEach((x) => {
    put(`processes.${x.key}.name`, x.name);
    put(`processes.${x.key}.description`, x.description);
  });
  return out;
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

describe('translations', () => {
  it('no key is defined in two area files (a later file would silently override it)', async () => {
    const areas = await Promise.all(['common', 'ui', 'events', 'server', 'handbook', 'editor'].map(async (a) => Object.keys(Object.values(await import(`./en/${a}.ts`))[0] as object)));
    const seen = new Map<string, number>();
    for (const keys of areas) for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
    expect([...seen].filter(([, n]) => n > 1).map(([k]) => k)).toEqual([]);
  });

  it('German has exactly the English keys, with the same kind of entry', () => {
    const missing = Object.keys(en).filter((k) => !(k in de));
    const extra = Object.keys(de).filter((k) => !(k in en));
    const kind = Object.keys(en).filter((k) => k in de && typeof (en as Record<string, unknown>)[k] !== typeof (de as Record<string, unknown>)[k]);
    expect({ missing, extra, kind }).toEqual({ missing: [], extra: [], kind: [] });
  });

  it('German has no empty texts', () => {
    expect(Object.entries(de).filter(([, v]) => v === '').map(([k]) => k)).toEqual([]);
  });

  it('German covers every rule entry and nothing stale', () => {
    const problems: string[] = [];
    const check = (table: string, want: string[], have: Record<string, unknown>, filled: (v: unknown) => boolean) => {
      for (const k of want) if (!(k in have) || !filled(have[k])) problems.push(`${table}.${k} missing`);
      for (const k of Object.keys(have)) if (!want.includes(k)) problems.push(`${table}.${k} stale`);
    };
    const text = (v: unknown) => typeof v === 'string' && v !== '';
    const named = (v: unknown) => typeof v === 'object' && v !== null && text((v as { name?: unknown }).name);
    check('units', UNIT_TYPES.map((u) => u.key), deRules.units, text);
    check('buildings', BUILDINGS.map((b) => b.key), deRules.buildings, (v) => named(v) && text((v as { description: unknown }).description));
    check('techs', TECHS.map((x) => x.key), deRules.techs, (v) => named(v) && text((v as { description: unknown }).description));
    for (const x of TECHS) if (x.effect && !deRules.techs[x.key]?.effect) problems.push(`techs.${x.key}.effect missing`);
    check('improvements', IMPROVEMENTS.flatMap((i) => (i ? [i.key] : [])), deRules.improvements, text);
    check('terrain', TERRAIN.map((x) => x.key), deRules.terrain, text);
    check('relief', RELIEF.map((x) => x.key), deRules.relief, text);
    check('features', FEATURE.filter((x) => x.name).map((x) => x.key), deRules.features, text);
    check('resources', RESOURCES.flatMap((r) => (r ? [r.key] : [])), deRules.resources, text);
    check('doctrines', DOCTRINES.map((d) => d.key), deRules.doctrines, (v) => named(v) && text((v as { description: unknown }).description));
    check('eras', ERAS.map((e) => e.key), deRules.eras, text);
    check('traits', Object.keys(TRAITS), deRules.traits, (v) => named(v) && text((v as { description: unknown }).description));
    check('awards', AWARDS.map((a) => a.key), deRules.awards, (v) => named(v) && text((v as { deed: unknown }).deed) && text((v as { description: unknown }).description));
    check('tenets', TENETS.map((x) => x.key), deRules.tenets, (v) => named(v) && text((v as { description: unknown }).description));
    check('processes', PROCESSES.map((x) => x.key), deRules.processes, (v) => named(v) && text((v as { description: unknown }).description));
    if (deRules.ranks.length !== RANKS.length || deRules.ranks.some((r) => !r)) problems.push('ranks: one name per rank');
    check('peoples', PERSONAS.map((_, slot) => peopleKey(slot)), deRules.peoples, (v) => text((v as { people?: unknown }).people));
    PERSONAS.forEach((p, slot) => {
      const have = deRules.peoples[peopleKey(slot)]?.leaders ?? {};
      check(`peoples.${peopleKey(slot)}.leaders`, p.leaders.map((_, r) => leaderKey(slot, r)), have, text);
    });
    expect(problems).toEqual([]);
  });

  it('English texts match the snapshot the German translation was made for (npm run i18n)', () => {
    const now = Object.fromEntries(Object.entries(englishSources()).map(([k, v]) => [k, hash(v)]));
    if (process.env.UPDATE_I18N) writeFileSync(SNAPSHOT, `${JSON.stringify(now, null, 1)}\n`);
    const before: Record<string, string> = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, 'utf8')) : {};
    const changed = Object.keys(now).filter((k) => before[k] !== now[k]);
    const removed = Object.keys(before).filter((k) => !(k in now));
    // Changed English text: translate the change into German (de/*.ts or de/rules.ts), then run `npm run i18n`.
    expect({ changed, removed }).toEqual({ changed: [], removed: [] });
  });
});
