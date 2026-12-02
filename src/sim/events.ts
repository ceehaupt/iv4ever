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
    if (p.barbarian || !p.alive) continue;
    const cities = state.cities.filter((c) => c.owner === p.id);
    if (!cities.length || state.rng.next() >= CHANCE) continue;
    const c = cities[state.rng.int(cities.length)];
    const ev = (text: string, tile = c.tile) => events.push({ player: p.id, text, tile });
    switch (state.rng.int(6)) {
      case 0:
        c.foodStored += 15;
        ev(`Good harvest in ${c.name}: +15 food`);
        break;
      case 1:
        p.gold += 40;
        ev(`A gold vein was discovered near ${c.name}: +40 gold`);
        break;
      case 2:
        if (c.size > 2 && !c.buildings.includes(BuildingId.Aqueduct) && !c.buildings.includes(BuildingId.Hospital)) {
          c.size--;
          ev(`Plague in ${c.name}: −1 population (an Aqueduct or Hospital protects)`);
        } else ev(`A plague passes ${c.name} by`);
        break;
      case 3: {
        const tech = currentResearchOf(p);
        if (tech >= 0) {
          const gain = Math.floor(techCost(tech) * 0.3);
          p.research += gain;
          ev(`An inventor from ${c.name} advances research: +${gain} research`, -1);
        } else {
          p.gold += 20;
          ev(`Scholars donate their fortune: +20 gold`);
        }
        break;
      }
      case 4: {
        const forest = c.worked.find((t) => state.map.feature[t] === Feature.Forest && !state.map.improvement[t]);
        if (forest !== undefined) {
          state.map.feature[forest] = Feature.None;
          ev(`Forest fire near ${c.name}: the forest is lost`, forest);
        } else ev(`A storm sweeps over ${c.name}`);
        break;
      }
      default:
        c.size++;
        ev(`Refugees seek shelter in ${c.name}: +1 population`);
    }
  }
}
