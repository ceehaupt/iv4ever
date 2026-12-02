// Tile description as text – for the map cursor (screen readers) and everyone using the map without sight.
import type { GameView } from '../protocol';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS } from '../sim/rules/improvements';
import { RESOURCES } from '../sim/rules/resources';
import { tileName } from '../sim/rules/terrain';
import { UNIT_TYPES } from '../sim/rules/units';

export function describeTile(map: GameMap, view: GameView, i: number, knows: Knows): string {
  const c = i % map.width;
  const r = (i / map.width) | 0;
  const pos = `Tile ${c}, ${r}`;
  const fog = view.fog[i];
  if (fog === 0) return `Unexplored. ${pos}.`;
  const parts: string[] = [tileName(map.terrain[i], map.relief[i], map.feature[i])];
  const city = view.cities.find((x) => x.tile === i);
  const owner = view.tileOwner[i];
  const name = (pid: number) => (pid === view.human ? 'you' : view.players.find((p) => p.id === pid)?.name ?? 'foreign');
  if (city) parts.unshift(`City ${city.name}, size ${city.size}${city.owner === view.human ? '' : `, owned by ${name(city.owner)}`}${city.religion ? `, religion ${city.religion}` : ''}`);
  else if (owner >= 0) parts.push(owner === view.human ? 'own territory' : `territory of ${name(owner)}`);
  const res = RESOURCES[map.resource[i]];
  if (res) parts.push(`${res.name}${resourceActive(map, i, knows) ? '' : ' (no effect yet)'}`);
  const imp = IMPROVEMENTS[view.layers.improvement[i]];
  if (imp) parts.push(imp.name);
  if (view.layers.road[i]) parts.push('road');
  if (touchesRiver(map, i)) parts.push('river');
  if (view.layers.pollution[i]) parts.push('polluted');
  const y = tileYields(map, i, knows);
  parts.push(`food ${y.food}, production ${y.prod}, trade ${y.trade}`);
  if (fog === 2) {
    const units = view.units.filter((u) => u.tile === i && !u.carriedBy);
    if (units.length) {
      const list = units.map((u) => `${u.owner === view.human ? '' : `${name(u.owner)}: `}${UNIT_TYPES[u.type].name}${u.hp < 100 ? ` (${u.hp} HP)` : ''}`);
      parts.push(`units: ${list.join(', ')}`);
    }
  } else parts.push('in the fog');
  return `${parts.join('. ')}. ${pos}.`;
}
