import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { foundCity } from '../src/sim/city';
import { createGame, HUMAN } from '../src/sim/game';
import { generateWorld } from '../src/sim/mapgen';
import { BuildingId } from '../src/sim/rules/buildings';
import { TechId } from '../src/sim/rules/techs';
import { UnitTypeId } from '../src/sim/rules/units';
import { toSaveData } from '../src/sim/save';
import { encodeSave } from '../src/sim/saveCodec';

/** A save game: capital with barracks, gunpowder known, the warrior standing in the capital, the scout gone. */
function upgradeSave(): string {
  const opts = { width: 64, height: 40, seed: 321, players: 3, script: 'continents' as const };
  const s = createGame(generateWorld(opts), opts);
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  s.units = s.units.filter((u) => u !== settler && !(u.owner === HUMAN && u.type === UnitTypeId.Scout));
  const city = foundCity(s, HUMAN, settler.tile);
  city.buildings.push(BuildingId.Barracks);
  s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!.tile = city.tile;
  s.players[HUMAN].techs[TechId.Gunpowder] = 1;
  s.players[HUMAN].research = TechId.Agriculture;
  s.players[HUMAN].gold = 200;
  const file = join(tmpdir(), `iv4ever-upgrade-${process.pid}.iv4save`);
  writeFileSync(file, encodeSave(toSaveData(s)));
  return file;
}

test('an outdated warrior in a city with barracks is upgraded for gold', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await page.click('#load');
  await page.setInputFiles('[data-file="import"]', upgradeSave());
  const replace = page.getByRole('button', { name: 'Replace game', exact: true });
  if (await replace.isVisible({ timeout: 2000 }).catch(() => false)) await replace.click();
  if (await page.locator('#saves').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  const panel = page.locator('#unitpanel');
  await expect(panel).toContainText('Warrior');
  const upgrade = panel.locator('[data-action="upgrade"]');
  await expect(upgrade).toContainText('Musketeer (96 gold)');
  if (process.env.SHOT) await panel.screenshot({ path: process.env.SHOT });
  await page.keyboard.press('u');
  await expect(panel).toContainText('Musketeer');
  await expect(panel.locator('[data-action="upgrade"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
