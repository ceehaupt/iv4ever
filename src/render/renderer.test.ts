import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMap } from '../sim/map';
import { centerX } from './projection';
import { GameRenderer } from './renderer';

/** Exercise camera behavior without starting a WebGL renderer or a frame loop. */
function camera(wrapX = false) {
  const renderer = Object.assign(Object.create(GameRenderer.prototype), {
    app: { screen: { width: 800, height: 600 } },
    camera: { x: 0, y: 0, zoom: 1 },
    map: createMap(20, 10, 1, wrapX),
    scrollSpeed: 'normal',
    glide: null,
  }) as GameRenderer;
  const frame = (time: number) => (renderer as unknown as { applyGlide(now: number): void }).applyGlide(time);
  vi.spyOn(performance, 'now').mockReturnValue(0);
  return { renderer, frame };
}

afterEach(() => vi.restoreAllMocks());

describe('smooth camera movement', () => {
  it('moves over several frames and stops exactly at the target', () => {
    const { renderer, frame } = camera();
    renderer.scrollToTile(10);
    expect(renderer.camera.x).toBe(0);
    frame(100);
    expect(renderer.camera.x).toBeGreaterThan(0);
    expect(renderer.camera.x).toBeLessThan(centerX(10, 0));
    frame(1000);
    expect(renderer.camera.x).toBeCloseTo(centerX(10, 0));
    frame(2000);
    expect(renderer.camera.x).toBeCloseTo(centerX(10, 0));
  });

  it('takes the short route across the wrapped map edge', () => {
    const { renderer, frame } = camera(true);
    renderer.centerOnTile(19);
    const start = renderer.camera.x;
    renderer.scrollToTile(1);
    frame(1000);
    expect(renderer.camera.x - start).toBeCloseTo(2 * centerX(1, 0));
  });

  it('uses the faster animation speed and jumps when animations are off', () => {
    const normal = camera();
    normal.renderer.scrollToTile(10);
    normal.frame(100);
    const fast = camera();
    fast.renderer.scrollSpeed = 'fast';
    fast.renderer.scrollToTile(10);
    fast.frame(100);
    expect(fast.renderer.camera.x).toBeGreaterThan(normal.renderer.camera.x);
    fast.renderer.scrollSpeed = 'off';
    fast.renderer.scrollToTile(2);
    expect(fast.renderer.camera.x).toBeCloseTo(centerX(2, 0));
    fast.frame(1000);
    expect(fast.renderer.camera.x).toBeCloseTo(centerX(2, 0));
  });

  it('cancels the previous glide when a direct camera jump occurs', () => {
    const { renderer, frame } = camera();
    renderer.scrollToTile(10);
    renderer.centerOnTile(3);
    frame(1000);
    expect(renderer.camera.x).toBeCloseTo(centerX(3, 0));
  });

  it('cancels the previous glide when the next target is already centered', () => {
    const { renderer, frame } = camera();
    renderer.scrollToTile(10);
    renderer.scrollToTile(0);
    frame(1000);
    expect(renderer.camera.x).toBe(0);
    expect(renderer.camera.y).toBe(0);
  });
});
