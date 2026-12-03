// Tile description as text – for the map cursor (screen readers) and everyone using the map without sight.
import type { GameView } from '../protocol';
import { t } from '../i18n';
import { displayName } from '../i18n/render';
import * as N from '../i18n/rules';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS } from '../sim/rules/improvements';
import { RESOURCES } from '../sim/rules/resources';

export function describeTile(map: GameMap, view: GameView, i: number, knows: Knows): string {
  const c = i % map.width;
  const r = (i / map.width) | 0;
  const pos = t('describe.tile', { c, r });
  const fog = view.fog[i];
  if (fog === 0) return t('describe.unexplored', { pos });
  const parts: string[] = [N.tileName(map.terrain[i], map.relief[i], map.feature[i])];
  const city = view.cities.find((x) => x.tile === i);
  const owner = view.tileOwner[i];
  const name = (pid: number) => {
    const p = view.players.find((x) => x.id === pid);
    return p ? displayName(p) : t('describe.foreign');
  };
  if (city) {
    parts.unshift(t('describe.city', { name: city.name, size: city.size }) + (city.owner === view.human ? '' : t('describe.ownedBy', { owner: name(city.owner) }))
      + (city.religion ? t('describe.religion', { name: city.religion }) : ''));
  } else if (owner >= 0) parts.push(owner === view.human ? t('describe.ownTerritory') : t('describe.territoryOf', { owner: name(owner) }));
  if (RESOURCES[map.resource[i]]) parts.push(`${N.resourceName(map.resource[i])}${resourceActive(map, i, knows) ? '' : ` ${t('describe.noEffect')}`}`);
  if (IMPROVEMENTS[view.layers.improvement[i]]) parts.push(N.improvementName(view.layers.improvement[i]));
  if (view.layers.road[i]) parts.push(t('describe.road'));
  if (touchesRiver(map, i)) parts.push(t('describe.river'));
  if (view.layers.pollution[i]) parts.push(t('describe.polluted'));
  const y = tileYields(map, i, knows);
  parts.push(t('describe.yields', { food: y.food, prod: y.prod, trade: y.trade }));
  if (fog === 2) {
    const units = view.units.filter((u) => u.tile === i && !u.carriedBy);
    if (units.length) {
      const list = units.map((u) => `${u.owner === view.human ? '' : `${name(u.owner)}: `}${N.unitName(u.type)}${u.hp < 100 ? ` (${t('describe.hp', { hp: u.hp })})` : ''}`);
      parts.push(t('describe.units', { list: list.join(', ') }));
    }
  } else parts.push(t('describe.fog'));
  return `${parts.join('. ')}. ${pos}.`;
}
