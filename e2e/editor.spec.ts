import { expect, test } from '@playwright/test';
import { generateWorld } from '../src/sim/mapgen';
import { encodeScenario } from '../src/sim/scenario';

test('map editor: paint, check, play right away', async ({ page }) => {
  await page.goto('/editor.html');
  // First visit: random map with start tiles → playable.
  await expect(page.locator('#ed-status')).toContainText('Playable', { timeout: 30_000 });
  // Empty map: not playable, Play disabled.
  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await page.click('#ed-blank');
  await expect(page.getByRole('alertdialog')).toContainText('Replace the current map?');
  await expect(page.getByRole('button', { name: 'Keep map', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#actionmodal')).toHaveCount(0);
  await expect(page.locator('#ed-status')).toContainText('Playable');
  await page.click('#ed-blank');
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-status')).toContainText('land 0%');
  await expect(page.locator('#ed-status')).toContainText('Place at least 2 start tiles');
  await expect(page.locator('#ed-play')).toBeDisabled();
  // Paint grassland into the middle (brush radius 2).
  await page.getByRole('tab', { name: 'Paint', exact: true }).click();
  await page.click('#ed-tools [data-brush="2"]');
  await page.click('#ed-tools button:has-text("Grassland")');
  const box = (await page.locator('#game').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#ed-status')).not.toContainText('land 0%');
  // Undo.
  await page.keyboard.press('Control+z');
  await expect(page.locator('#ed-status')).toContainText('land 0%');
  // Back to the random map and play.
  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await page.click('#ed-random');
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-status')).toContainText('Playable');
  await page.getByRole('tab', { name: 'Scenario', exact: true }).click();
  await page.fill('#ed-name', 'Test scenario');
  await page.click('#ed-play');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#toast')).toContainText('Test scenario', { timeout: 30_000 });
  await expect(page.locator('#turn')).toHaveText('Turn 1');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
});

test('editor tabs, tool focus, scenario drafts and undo stay usable', async ({ page }) => {
  await page.goto('/editor.html');
  await expect(page.locator('#ed-play')).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('#ed-undo')).toBeDisabled();
  const paint = page.getByRole('tab', { name: 'Paint', exact: true });
  await paint.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Scenario', exact: true })).toBeFocused();
  await page.fill('#ed-name', 'The long river');
  await page.fill('#ed-desc', 'A world to share.');
  await page.fill('#ed-limit', '120');
  await expect(page.locator('#ed-status')).toContainText('The long river');
  await paint.click();
  const hills = page.getByRole('button', { name: 'Hills', exact: true });
  await hills.click();
  await expect(hills).toBeFocused();
  await expect(hills).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#ed-active-tool')).toContainText('Hills');
  await page.locator('#ed-resource').focus();
  await page.selectOption('#ed-resource', '1');
  await expect(page.locator('#ed-resource')).toBeFocused();
  await expect(hills).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#ed-active-tool')).toContainText('Wheat');
  await page.getByRole('button', { name: 'Draw river', exact: true }).click();
  await expect(page.locator('[data-brush="1"]')).toBeDisabled();
  await expect(page.locator('#ed-tool-hint')).toContainText('click the first tile');
  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await page.click('#ed-blank');
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-undo')).toBeEnabled();
  await page.click('#ed-undo');
  await expect(page.locator('#ed-status')).toContainText('The long river');
  await page.getByRole('tab', { name: 'Scenario', exact: true }).click();
  await expect(page.locator('#ed-name')).toHaveValue('The long river');
  await expect(page.locator('#ed-desc')).toHaveValue('A world to share.');
  await expect(page.locator('#ed-limit')).toHaveValue('120');
  await page.reload();
  await expect(page.locator('#ed-status')).toContainText('The long river', { timeout: 30_000 });
});

test('editor import cancellation and invalid files preserve the current map and undo history', async ({ page }) => {
  await page.goto('/editor.html');
  await expect(page.locator('#ed-play')).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await page.click('#ed-blank');
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-undo')).toBeEnabled();
  await page.locator('#ed-open').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('#toast')).toBeVisible();
  await expect(page.locator('#ed-undo')).toBeEnabled();
  const world = generateWorld({ width: 48, height: 30, seed: 42, players: 2 });
  const text = encodeScenario({ name: 'Imported world', description: '', map: world.map, starts: world.starts });
  const file = { name: 'world.json', mimeType: 'application/json', buffer: Buffer.from(text) };
  await page.locator('#ed-open').focus();
  await page.locator('#ed-open').setInputFiles(file);
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ed-open')).toBeFocused();
  await expect(page.locator('#ed-status')).toContainText('land 0%');
  await page.locator('#ed-open').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-status')).toContainText('Imported world');
  await expect(page.locator('#ed-play')).toBeEnabled();
  await page.click('#ed-undo');
  await expect(page.locator('#ed-status')).toContainText('land 0%');
});

test('German editor fits phones and tablets with larger text and high contrast', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('iv4ever.lang', 'de');
    localStorage.setItem('iv4ever.settings', JSON.stringify({ largeText: true, highContrast: true }));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/editor.html');
  await expect(page.locator('#ed-play')).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('body')).toHaveClass(/large-text/);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const id of ['ed-toolbar', 'ed-inspector', 'ed-map-info']) {
      await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 1 });
    }
    const toolbar = (await page.locator('#ed-toolbar').boundingBox())!;
    const inspector = (await page.locator('#ed-inspector').boundingBox())!;
    expect(inspector.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
    await page.getByRole('tab', { name: 'Szenario', exact: true }).click();
    await page.locator('#ed-name').fill('Eine sehr lange Szenariobezeichnung');
    await page.getByRole('tab', { name: 'Karte', exact: true }).click();
    await expect(page.locator('#ed-blank')).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = page.getByRole('button', { name: 'Editorwerkzeuge ausblenden' });
  await toggle.click();
  await expect(page.locator('#ed-inspector-body')).toBeHidden();
  await expect(page.locator('#ed-toggle')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ed-inspector-body')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Karte', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('start a scenario file via "Load"', async ({ page }) => {
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  const w = generateWorld({ width: 48, height: 30, seed: 42, players: 2 });
  const text = encodeScenario({ name: 'Duel at the River', description: '', map: w.map, starts: w.starts });
  await page.click('#load');
  await page.locator('[data-file="import"]').setInputFiles({ name: 'duel.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('#toast')).toContainText('Duel at the River', { timeout: 30_000 });
  await expect(page.locator('#turn')).toHaveText('Turn 1');
});
