import { type Msg, msg } from '../i18n/msg';
import type { TurnEvent } from './city';
import type { GameState } from './game';
import { BuildingId } from './rules/buildings';
import { Feature } from './rules/terrain';
import { currentResearchOf } from './researchUtil';
import { techCost } from './rules/techs';

/**
 * Random events (our own selection): every civilization with cities has a 4% chance per turn of an event.
 * Everything goes through the game RNG and is therefore deterministic.
 */
const CHANCE = 0.04;

export function randomEvents(state: GameState, events: TurnEvent[]): void {
  if (state.turn < 10) return;
  for (const p of state.players) {
    if (p.barbarian || p.cityState || !p.alive) continue;
    const cities = state.cities.filter((c) => c.owner === p.id);
    if (!cities.length || state.rng.next() >= CHANCE) continue;
    const c = cities[state.rng.int(cities.length)];
    const ev = (m: Msg, tile = c.tile) => events.push({ player: p.id, msg: m, tile });
    const city = c.name;
    switch (state.rng.int(6)) {
      case 0:
        c.foodStored += 15;
        ev(msg('event.harvest', { city }));
        break;
      case 1:
        p.gold += 40;
        ev(msg('event.goldVein', { city }));
        break;
      case 2:
        if (c.size > 2 && !c.buildings.includes(BuildingId.Aqueduct) && !c.buildings.includes(BuildingId.Hospital)) {
          c.size--;
          ev(msg('event.plague', { city }));
        } else ev(msg('event.plagueSpared', { city }));
        break;
      case 3: {
        const tech = currentResearchOf(p);
        if (tech >= 0) {
          const gain = Math.floor(techCost(tech) * 0.3);
          p.research += gain;
          ev(msg('event.inventor', { city, research: gain }), -1);
        } else {
          p.gold += 20;
          ev(msg('event.scholars'));
        }
        break;
      }
      case 4: {
        const forest = c.worked.find((t) => state.map.feature[t] === Feature.Forest && !state.map.improvement[t]);
        if (forest !== undefined) {
          state.map.feature[forest] = Feature.None;
          ev(msg('event.forestFire', { city }), forest);
        } else ev(msg('event.storm', { city }));
        break;
      }
      default:
        c.size++;
        ev(msg('event.refugees', { city }));
    }
  }
}
