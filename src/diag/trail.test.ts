import { describe, expect, it } from 'vitest';
import { Trail } from './trail';

describe('crash log trail', () => {
  it('merges identical steps and marks the open step', () => {
    const t = new Trail(10);
    for (let k = 0; k < 3; k++) {
      t.add({ at: k, name: 'Draw frame', phase: 'begin' });
      t.add({ at: k, name: 'Draw frame', phase: 'end', ms: 5 + k });
    }
    t.add({ at: 10, name: 'Click on tile', phase: 'begin' });
    expect(t.openStep()).toBe('Click on tile');
    const md = t.markdown(1000);
    expect(md).toContain('Draw frame ×3 (longest 7 ms)');
    expect(md).toContain('Click on tile **◀ begun, not finished**');
    t.add({ at: 11, name: 'Click on tile', phase: 'end', ms: 1 });
    expect(t.openStep()).toBeNull();
  });

  it('keeps only the latest entries', () => {
    const t = new Trail(3);
    for (let k = 0; k < 5; k++) t.add({ at: k, name: `Step ${k}`, phase: 'note' });
    const md = t.markdown(10);
    expect(md).not.toContain('Step 1');
    expect(md).toContain('Step 4');
  });
});
