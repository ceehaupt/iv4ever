import { describe, expect, it } from 'vitest';
import { Trail } from './trail';

describe('Spur des Absturzprotokolls', () => {
  it('fasst gleiche Schritte zusammen und markiert den offenen Schritt', () => {
    const t = new Trail(10);
    for (let k = 0; k < 3; k++) {
      t.add({ at: k, name: 'Bild zeichnen', phase: 'begin' });
      t.add({ at: k, name: 'Bild zeichnen', phase: 'end', ms: 5 + k });
    }
    t.add({ at: 10, name: 'Klick auf Feld', phase: 'begin' });
    expect(t.openStep()).toBe('Klick auf Feld');
    const md = t.markdown(1000);
    expect(md).toContain('Bild zeichnen ×3 (längstens 7 ms)');
    expect(md).toContain('Klick auf Feld **◀ begonnen, nicht beendet**');
    t.add({ at: 11, name: 'Klick auf Feld', phase: 'end', ms: 1 });
    expect(t.openStep()).toBeNull();
  });

  it('hält nur die letzten Einträge', () => {
    const t = new Trail(3);
    for (let k = 0; k < 5; k++) t.add({ at: k, name: `Schritt ${k}`, phase: 'note' });
    const md = t.markdown(10);
    expect(md).not.toContain('Schritt 1');
    expect(md).toContain('Schritt 4');
  });
});
