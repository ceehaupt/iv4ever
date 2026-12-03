import { expect, test } from '@playwright/test';

test('workers stop individually on arrival while longer or queued moves continue, in every wrap copy', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const results = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed, tokenPos } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    const results = [];
    for (const sequential of [false, true]) {
      setAnimationSpeed('normal');
      const layer = new UnitLayer(createUnitAtlas());
      const map = createMap(8, 8, 1);
      layer.setMap(map, [0, 500]); layer.setStyle('detailed');
      const worker = unitView('worker', { id: 1, owner: 0, tile: 10 });
      const other = unitView('worker', { id: 2, owner: 0, tile: 20 });
      const short = { unit: 1, steps: [9, 10] }, long = { unit: 2, steps: [17, 18, 19, 20] };
      const oneStep = layer.setUnits([worker], 0, [short], 0);
      const duration = layer.setUnits([worker, other], 0, [short, long], 0, sequential);
      layer.setSelected(1);
      layer.tick(10_000); layer.tick(10_000 + oneStep + 1);
      const othersContinue = layer.animating;
      const point = tokenPos(map, worker.tile);
      const feet = () => layer.root.children.map((copy: any) => {
        const token = copy.children.find((t: any) => Math.abs(t.x - point.x) < 0.001 && Math.abs(t.y - point.y) < 0.001);
        if (!token) throw new Error('Arrived worker missing');
        const mesh = token.children[1], bone = mesh.geometry.getBuffer('aBone').data[0];
        return Array.from(mesh.shader.resources.figureUniforms.uniforms.uBones.slice(bone * 16, bone * 16 + 16)).join(',');
      });
      const arrived = feet(); layer.tick(10_000 + oneStep + 400); const standing = feet();
      layer.tick(10_000 + duration + 1);
      results.push({ sequential, othersContinue, arrived, standing, finished: !layer.animating });
      layer.destroy();
    }
    return results;
  });
  for (const result of results) {
    expect(result.othersContinue).toBe(true);
    expect(result.arrived).toHaveLength(2);
    expect(result.arrived).toEqual(result.standing);
    expect(result.arrived.every((bone: string) => bone === '1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1')).toBe(true);
    expect(result.finished).toBe(true);
  }
});

test('walking across either world seam follows the adjacent hex and stops at the canonical destination', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed, tokenPos } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    setAnimationSpeed('normal');
    const map = createMap(8, 8, 1, true), layer = new UnitLayer(createUnitAtlas());
    layer.setMap(map, [0]); layer.setStyle('detailed');
    const results = [];
    for (const [from, to] of [[15, 8], [8, 15]]) {
      const duration = layer.setUnits([unitView('worker', { id: 1, tile: to })], 0, [{ unit: 1, steps: [from, to] }], 0);
      layer.tick(0); const start = layer.root.children[0].children[0].x;
      layer.tick(duration / 2); const middle = layer.root.children[0].children[0].x;
      layer.tick(duration + 1); const end = layer.root.children[0].children[0].x;
      results.push({ halfStep: Math.abs(middle - start), end, target: tokenPos(map, to).x, finished: !layer.animating });
    }
    layer.destroy(); return results;
  });
  for (const route of result) {
    expect(route.halfStep).toBeGreaterThan(10);
    expect(route.halfStep).toBeLessThan(35);
    expect(route.end).toBeCloseTo(route.target);
    expect(route.finished).toBe(true);
  }
});

test('live GPU figures visibly step and tint clothing while preserving equipment and skin', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const livePath = '/src/render/liveUnitFigures.ts', figuresPath = '/src/render/unitFigures.ts';
    const source = await (await fetch(livePath)).text();
    const pixiPath = source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const { Application } = await import(pixiPath);
    const { LiveUnitFigures } = await import(livePath);
    const { unitFigure } = await import(figuresPath);
    const app = new Application();
    await app.init({ width: 320, height: 220, resolution: 1, antialias: false, background: 0x0a1020, preference: 'webgl', autoStart: false });
    document.body.append(app.canvas);
    const models = new LiveUnitFigures();
    const red = models.create(unitFigure('worker', { people: 'Romans' }), 0xe8453c, 1);
    const blue = models.create(unitFigure('worker', { people: 'Romans' }), 0x4482ee, 1);
    for (const [i, figure] of [red, blue].entries()) {
      figure.mesh.position.set(80 + i * 160, 200); figure.mesh.scale.set(4);
      app.stage.addChild(figure.mesh);
      figure.pose('move', 0.125, 1);
    }
    const gl = app.renderer.gl as WebGL2RenderingContext;
    const read = () => {
      app.renderer.render(app.stage);
      const data = new Uint8Array(320 * 220 * 4);
      gl.readPixels(0, 0, 320, 220, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const a = read();
    let tinted = 0, neutral = 0;
    for (let y = 0; y < 220; y++) for (let x = 0; x < 160; x++) {
      const l = (y * 320 + x) * 4, r = l + 160 * 4;
      if (a[l] > a[l + 2] * 1.4 && a[r + 2] > a[r] * 1.4) tinted++;
      if (a[l] === a[r] && a[l + 1] === a[r + 1] && a[l + 2] === a[r + 2] && a[l] > 45) neutral++;
    }
    red.pose('move', 0.625, 1); blue.pose('move', 0.625, 1);
    const b = read();
    let steppingPixels = 0;
    // Feet and calves, with both actors standing at identical world coordinates in each render.
    for (let y = 10; y < 50; y++) for (let x = 40; x < 120; x++) {
      const at = (y * 320 + x) * 4;
      if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) > 25) steppingPixels++;
    }
    const sharedGeometry = red.mesh.geometry === blue.mesh.geometry;
    const error = gl.getError();
    app.destroy(true, { children: true }); models.destroy();
    return { tinted, neutral, steppingPixels, sharedGeometry, error };
  });
  expect(result.tinted).toBeGreaterThan(300);
  expect(result.tinted / (result.tinted + result.neutral)).toBeGreaterThan(0.15);
  expect(result.neutral).toBeGreaterThan(300);
  expect(result.steppingPixels).toBeGreaterThan(40);
  expect(result.sharedGeometry).toBe(true);
  expect(result.error).toBe(0);
});

test('the game paints continuous live walking, and portraits follow all three appearance settings', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /shader|webgl|gl_invalid|framebuffer/i.test(m.text())) errors.push(m.text()); });
  // Capture the real renderer instance even when Vite adds HMR query strings to imports.
  await page.route(/\/src\/render\/renderer\.ts(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + `
const initForFigureTest = GameRenderer.prototype.init;
GameRenderer.prototype.init = async function (...args) {
  await initForFigureTest.apply(this, args);
  window.figureRenderer = this;
  window.figurePaints = [];
  const onFrameForFigureTest = this.events.onFrame;
  this.events.onFrame = () => {
    onFrameForFigureTest();
    const a = this.units.animations[0];
    if (!a) return;
    const token = a.tokens.find(t => t.visible), mesh = token?.children[1];
    if (!mesh?.shader?.resources.figureUniforms) return;
    window.figurePaints.push({time: performance.now(), x: token.x,
      bones: Array.from(mesh.shader.resources.figureUniforms.uniforms.uBones).join(',')});
  };
};
` });
  });
  await page.addInitScript(() => {
    localStorage.setItem('iv4ever.settings', JSON.stringify({ graphics: 'simple', unitStyle: 'detailed', animations: 'normal', tutorial: false, titleGlobeOff: true }));
    Math.random = () => 0.123456;
  });
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press('Tab');
    if (/Scout|Bandeirante/.test(await page.locator('#unitpanel').innerText())) break;
  }
  await page.keyboard.press('h');
  const box = (await page.locator('#game').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  for (const [dx, dy] of [[55, 0], [-55, 0], [27, 30], [-27, 30], [27, -30], [-27, -30]]) {
    await page.mouse.click(cx + dx, cy + dy, { button: 'right' });
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => (window as any).figurePaints.length > 0)) break;
  }
  const paints = await page.evaluate(() => (window as any).figurePaints as { time: number; x: number; bones: string }[]);
  // Verify visibly distinct painted poses, without imposing a headless GPU frame-rate requirement.
  expect(paints.length).toBeGreaterThanOrEqual(4);
  expect(new Set(paints.map((p) => p.bones)).size).toBeGreaterThanOrEqual(4);
  expect(new Set(paints.map((p) => p.x)).size).toBeGreaterThanOrEqual(4);
  expect(paints.at(-1)!.time - paints[0].time).toBeGreaterThan(500);
  // Existing settings flow applies immediately to the already-selected unit portrait.
  await page.keyboard.press('Tab');
  await expect(page.locator('#unitpanel')).toBeVisible();
  const detailedPortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  await page.locator('#settingsbtn').click();
  await page.locator('#settings-tab-display').click();
  const select = page.locator('#settings-unitStyle');
  await select.selectOption('lowpoly');
  const classicPortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  expect(classicPortrait).not.toBe(detailedPortrait);
  await select.selectOption('badge');
  const badgePortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  expect(badgePortrait).not.toBe(classicPortrait);
  await select.selectOption('detailed');
  await expect(page.locator('#unitpanel .unit-portrait > img').first()).toHaveAttribute('src', detailedPortrait!);
  expect(errors).toEqual([]);
});

test('faction figures bake all facings and layered movement frames, with reusable textures', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const atlasPath = '/src/render/figureAtlas.ts';
    const { FigureAtlas } = await import(atlasPath);
    const atlas = new FigureAtlas(4, () => {});
    const roman = atlas.get(4, { people: 'Romans' });
    const japanese = atlas.get(4, { people: 'Japanese' });
    const reusable = roman === atlas.get(4, { people: 'Romans', era: 5 });
    const movement = atlas.motion(4, { people: 'Romans' });
    const canvas = movement[0].base[0].source.resource as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const contents = movement.map((frame: any) => frame.base.map((texture: any) => {
      const { x, y, width, height } = texture.frame;
      const data = ctx.getImageData(x, y, width, height).data;
      let pixels = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 100) pixels++;
      return pixels;
    }));
    const hashes = movement.map((frame: any) => {
      const { x, y, width, height } = frame.base[1].frame;
      const bytes = ctx.getImageData(x, y, width, height).data;
      let hash = 0;
      for (const byte of bytes) hash = (Math.imul(hash, 31) + byte) | 0;
      return hash;
    });
    const maskRows = movement.map((frame: any) => frame.team[0].frame.y - frame.base[0].frame.y);
    const differentCultures = roman.base[0].source !== japanese.base[0].source;
    atlas.destroy();
    return { reusable, differentCultures, contents, distinctFrames: new Set(hashes).size,
      maskRows, destroyed: canvas.width === 0 || roman.base[0].destroyed };
  });
  expect(result.reusable).toBe(true);
  expect(result.differentCultures).toBe(true);
  expect(result.contents).toHaveLength(16);
  expect(result.contents.every((row: number[]) => row.length === 6 && row.every((n) => n > 100))).toBe(true);
  expect(result.distinctFrames).toBeGreaterThan(4);
  expect(new Set(result.maskRows).size).toBe(1);
  expect(result.maskRows[0]).toBeGreaterThan(0);
  expect(result.destroyed).toBe(true);
});

test('selected units breathe without blocking turns, attacks play once, and off stops every pose', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    setAnimationSpeed('normal');
    const layer = new UnitLayer(createUnitAtlas());
    layer.setMap(createMap(8, 8, 1), [0]);
    layer.setCultures(new Map([[0, { people: 'Romans', era: 0 }]]));
    layer.setStyle('detailed');
    const unit = unitView('spearman', { id: 1, owner: 0, tile: 9 });
    layer.setUnits([unit], 0, [], performance.now());
    layer.setSelected(1);
    (window as any).figureStudy = { layer, unit, setAnimationSpeed };
  });
  await expect.poll(() => page.evaluate(() => (window as any).figureStudy.layer.needsTick), { timeout: 15_000 }).toBe(true);
  const result = await page.evaluate(() => {
    const { layer, unit, setAnimationSpeed } = (window as any).figureStudy;
    const sprite = () => layer.root.children[0].children[0].children[1];
    layer.tick(0);
    const bones = () => Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    const first = bones();
    layer.tick(1200);
    const breathing = first !== bones();
    const doesNotBlock = !layer.animating;
    layer.noteCombat(9, 10);
    const setupStarted = performance.now();
    const duration = layer.setUnits([unit], 0, [], 100_000);
    const started = 100_000 + performance.now() - setupStarted;
    const attacking = layer.animating;
    layer.tick(started);
    layer.tick(started + duration * 0.6);
    const attackFrame = bones() !== first;
    layer.tick(started + duration + 100);
    const finished = !layer.animating;
    setAnimationSpeed('off');
    layer.tick(started + duration + 200);
    const allOff = !layer.needsTick;
    layer.noteCombat(9, 10);
    const offDuration = layer.setUnits([unit], 0, [], 200_000);
    layer.destroy();
    setAnimationSpeed('normal');
    return { breathing, doesNotBlock, attacking, attackFrame, finished, allOff, offDuration };
  });
  expect(result.breathing && result.doesNotBlock && result.attacking && result.finished && result.allOff).toBe(true);
  expect(result.attackFrame).toBe(true);
  expect(result.offDuration).toBe(0);
  expect(errors.filter((e) => /shader|webgl|gl_invalid|framebuffer/i.test(e))).toEqual([]);
});

test('live map movement changes bone transforms, respects fast/off, and can stop mid-move', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    const layer = new UnitLayer(createUnitAtlas());
    layer.setMap(createMap(8, 8, 1), [0]);
    layer.setCultures(new Map([[0, { people: 'Japanese', era: 1 }]]));
    layer.setStyle('detailed');
    const unit = unitView('spearman', { id: 1, owner: 0, tile: 11 });
    const moves = [{ unit: 1, steps: [9, 10, 11] }];
    const now = 100_000;
    setAnimationSpeed('normal');
    const setupStarted = performance.now();
    const normal = layer.setUnits([unit], 0, moves, now);
    const started = now + performance.now() - setupStarted;
    const sprite = () => layer.root.children[0].children[0].children[1];
    layer.tick(started);
    layer.tick(started + 70);
    const frameA = Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    layer.tick(started + 140);
    const frameB = Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    const stillMoving = layer.animating;
    setAnimationSpeed('off');
    layer.tick(started + 141);
    const stopped = !layer.animating;
    const off = layer.setUnits([unit], 0, moves, now);
    setAnimationSpeed('fast');
    const fast = layer.setUnits([unit], 0, moves, now);
    layer.tick(now);
    layer.tick(now + fast + 1000);
    const completed = !layer.animating;
    setAnimationSpeed('normal');
    layer.setStyle('lowpoly');
    const classic = layer.setUnits([unit], 0, moves, now);
    layer.setStyle('badge');
    layer.noteCombat(9, 10, 1);
    const badgeAttack = layer.setUnits([unit], 0, [], now);
    layer.destroy();
    setAnimationSpeed('normal');
    return { normal, fast, off, classic, badgeAttack, frameA, frameB, stillMoving, stopped, completed };
  });
  expect(result.normal).toBeGreaterThan(result.fast);
  expect(result.fast).toBeGreaterThan(0);
  expect(result.off).toBe(0);
  expect(result.classic).toBe(280);
  expect(result.badgeAttack).toBe(0);
  expect(result.frameA).not.toBe(result.frameB);
  expect(result.stillMoving && result.stopped && result.completed).toBe(true);
});
