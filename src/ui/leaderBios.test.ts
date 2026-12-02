import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../sim/rules/leaders';
import { leaderBio } from './leaderBios';

describe('Herrscher-Kurztexte (Wikipedia)', () => {
  it('jeder Herrscher hat einen Eintrag – sonst `npm run leaders` (holt nur Fehlendes)', () => {
    const missing = PERSONAS.flatMap((p) => p.leaders.map((l) => l.name)).filter((n) => !leaderBio(n)?.text);
    expect(missing).toEqual([]);
  });

  it('Bilder nur mit freier Lizenz und vorhandener Datei; Texte mit Quelle und CC BY-SA', () => {
    for (const p of PERSONAS) {
      for (const l of p.leaders) {
        const b = leaderBio(l.name);
        if (!b) continue;
        expect(b.url, l.name).toMatch(/^https:\/\/en\.wikipedia\.org\//);
        expect(b.textLicense.name).toBe('CC BY-SA 4.0');
        if (b.image) {
          expect(b.image.license, l.name).toMatch(/public domain|^pd|cc0|^cc by/i);
          expect(b.image.license, l.name).not.toMatch(/\bn[cd]\b/i);
          expect(existsSync(`public/${b.image.file}`), b.image.file).toBe(true);
        } else expect(b.imageSkipped, l.name).toBeTruthy();
      }
    }
  });
});
