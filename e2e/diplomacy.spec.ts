import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { foundCity } from '../src/sim/city';
import { relation } from '../src/sim/diplomacy';
import { createGame, HUMAN } from '../src/sim/game';
import { generateWorld } from '../src/sim/mapgen';
import { TechId } from '../src/sim/rules/techs';
import { UnitTypeId } from '../src/sim/rules/units';
import { toSaveData } from '../src/sim/save';
import { encodeSave } from '../src/sim/saveCodec';

/** A save game in which the human already knows AI 1 (both have founded their capital). */
function knownNeighborSave(): string {
  const opts = { width: 64, height: 40, seed: 321, players: 3, script: 'continents' as const };
  const s = createGame(generateWorld(opts), opts);
  for (const pid of [HUMAN, 1]) {
    const settler = s.units.find((u) => u.owner === pid && u.type === UnitTypeId.Settler)!;
    s.units = s.units.filter((u) => u !== settler);
    foundCity(s, pid, settler.tile);
  }
  relation(s, HUMAN, 1).met = true;
  s.players[HUMAN].gold = 200;
  s.players[1].techs[TechId.Mining] = 1;
  s.players[HUMAN].techs[TechId.Mining] = 0;
  s.players[HUMAN].research = TechId.Agriculture;
  const file = join(tmpdir(), `iv4ever-diplomacy-${process.pid}.iv4save`);
  writeFileSync(file, encodeSave(toSaveData(s)));
  return file;
}

test('the negotiation table shows the answer: refused with a counter-proposal, then accepted', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await page.click('#load');
  await expect(page.locator('#saves')).toBeVisible();
  await page.setInputFiles('[data-file="import"]', knownNeighborSave());
  // A fresh game is replaced without asking.
  const replace = page.getByRole('button', { name: 'Replace game', exact: true });
  if (await replace.isVisible({ timeout: 2000 }).catch(() => false)) await replace.click();
  if (await page.locator('#saves').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('k');
  const panel = page.locator('#diplopanel');
  await expect(panel).toBeVisible();
  const table = panel.locator('[data-trade="1"]');
  await expect(table).toBeVisible({ timeout: 20_000 });
  // Asking for a technology without anything in return: refused – and the AI says what it would want.
  await table.locator('.get-tech').selectOption(String(TechId.Mining));
  await table.locator('[data-act="trade"]').click();
  const reply = panel.locator('[data-reply="1"]');
  await expect(reply).toContainText('Refused.');
  await expect(reply).toContainText('not enough');
  await expect(table.locator('.get-tech')).toHaveValue(String(TechId.Mining)); // kept to improve the offer
  await expect(reply.locator('[data-act="accept-counter"]')).toBeVisible();
  if (process.env.SHOT) await panel.locator('article.civ').first().screenshot({ path: process.env.SHOT });
  // The counter-proposal is the AI's answer, not a new offer: no "1 offer" in the HUD.
  await expect(page.locator('#diplobtn')).not.toContainText('offer');
  // Declining it ends the negotiation.
  await reply.locator('[data-act="decline-counter"]').click();
  await expect(reply).toContainText('Negotiation ended.');
  await expect(reply.locator('[data-act="accept-counter"]')).toHaveCount(0);
  // A gift is always welcome – a new negotiation can start right away.
  await table.locator('.get-tech').selectOption('');
  await table.locator('.give-gold').fill('20');
  await table.locator('[data-act="trade"]').click();
  await expect(reply).toContainText('Accepted.');
  await expect(table.locator('.give-gold')).toHaveValue('0'); // cleared after success
  // An impossible offer (more gold than one has) shows the reason in the same place.
  await table.locator('.give-gold').fill('5000');
  await table.locator('[data-act="trade"]').click();
  await expect(reply).toContainText('Refused.');
  expect(errors).toEqual([]);
});
