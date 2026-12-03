import { expect, test } from '@playwright/test';
import { simRun } from './simrun';

// The simulation computes the same everywhere (server in Node, single player in every browser) – important so that crash
// reports and test games can be reproduced. Reference: the same game in Node; every browser engine must produce the same checksums.
test('the same game yields the same checksums in every browser engine', async ({ page }) => {
  test.setTimeout(120_000);
  const expected = simRun();
  await page.goto('/e2e/determinism.html');
  const hashes = await page.waitForFunction(() => (window as unknown as { __hashes?: string[] }).__hashes, null, { timeout: 100_000 });
  expect(await hashes.jsonValue()).toEqual(expected);
});
