import { expect, test } from '@playwright/test';
import { simRun } from './simrun';

// Online lockstep requires every browser to compute exactly the same.
// Reference: the same game in Node; every browser engine (project) must produce the same checksums.
test('the same game yields the same checksums in every browser engine', async ({ page }) => {
  test.setTimeout(120_000);
  const expected = simRun();
  await page.goto('/e2e/determinism.html');
  const hashes = await page.waitForFunction(() => (window as unknown as { __hashes?: string[] }).__hashes, null, { timeout: 100_000 });
  expect(await hashes.jsonValue()).toEqual(expected);
});
