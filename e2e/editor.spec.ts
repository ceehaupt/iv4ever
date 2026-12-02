import { expect, test } from '@playwright/test';
import { generateWorld } from '../src/sim/mapgen';
import { encodeScenario } from '../src/sim/scenario';

test('map editor: paint, check, play right away', async ({ page }) => {
  await page.goto('/editor.html');
  // First visit: random map with start tiles → playable.
  await expect(page.locator('#ed-status')).toContainText('Playable', { timeout: 30_000 });
  // Empty map: not playable, Play disabled.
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
  await page.click('#ed-tools [data-brush="2"]');
  await page.click('#ed-tools button:has-text("Grassland")');
  const box = (await page.locator('#game').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#ed-status')).not.toContainText('land 0%');
  // Undo.
  await page.keyboard.press('Control+z');
  await expect(page.locator('#ed-status')).toContainText('land 0%');
  // Back to the random map and play.
  await page.click('#ed-random');
  await page.getByRole('button', { name: 'Replace map', exact: true }).click();
  await expect(page.locator('#ed-status')).toContainText('Playable');
  await page.fill('#ed-name', 'Test scenario');
  await page.click('#ed-play');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#toast')).toContainText('Test scenario', { timeout: 30_000 });
  await expect(page.locator('#turn')).toHaveText('Turn 1');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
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
