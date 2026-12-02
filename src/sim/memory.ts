import type { GameState, Player } from './game';
import { BuildingId } from './rules/buildings';
import { eraOfTechs } from './rules/eras';
import { cityDefenseAt } from './war';

/**
 * Letzter gesehener Stand je Spieler: Was auf erkundeten, aber gerade nicht sichtbaren Feldern liegt, zeigt die Sicht
 * so, wie der Spieler es zuletzt gesehen hat (fremde Städte wachsen im Nebel nicht sichtbar, neue Straßen bleiben
 * unbekannt). Nur für Menschen – Computerspieler bekommen keine Sicht; die Simulation selbst liest das nie.
 */
export interface PlayerMemory {
  terrain: Uint8Array;
  feature: Uint8Array;
  improvement: Uint8Array;
  road: Uint8Array;
  pollution: Uint8Array;
  /** Feldbesitzer (-1 = niemand). */
  owner: Int16Array;
  /** Fremde Städte nach Feld. */
  cities: Record<number, SeenCity>;
  /** Plündererlager (Felder). */
  camps: number[];
}

/** Fremde Stadt, wie sie zuletzt gesehen wurde. */
export interface SeenCity {
  id: number;
  owner: number;
  name: string;
  size: number;
  capital: boolean;
  defense: number;
  religion: number | null;
  holy: boolean;
  era: number;
}

/** Felder, deren Stand die Erinnerung festhält (Rest der Karte ändert sich nie). */
export const MEMORY_FIELDS = ['terrain', 'feature', 'improvement', 'road', 'pollution'] as const;

function seeCity(state: GameState, c: GameState['cities'][number]): SeenCity {
  return {
    id: c.id, owner: c.owner, name: c.name, size: c.size, capital: c.buildings.includes(BuildingId.Palace),
    defense: cityDefenseAt(state, c.tile) ?? 0, religion: c.religion ?? null,
    holy: state.religions.some((r) => r.holyCity === c.id), era: eraOfTechs(state.players[c.owner].techs),
  };
}

/** Neue Erinnerung: alles Erkundete mit dem aktuellen Stand (neues Spiel, ältere Spielstände, Rückkehr von der KI). */
export function createMemory(state: GameState, p: Player): PlayerMemory {
  const n = state.map.width * state.map.height;
  const mem: PlayerMemory = {
    terrain: new Uint8Array(n), feature: new Uint8Array(n), improvement: new Uint8Array(n), road: new Uint8Array(n),
    pollution: new Uint8Array(n), owner: new Int16Array(n).fill(-1), cities: {}, camps: [],
  };
  rememberTiles(state, p, mem, p.explored);
  return mem;
}

/** Stand aller Felder mit mask[i] = 1 festhalten (Städte und Lager dort eingeschlossen). */
export function rememberTiles(state: GameState, p: Player, mem: PlayerMemory, mask: Uint8Array): void {
  const m = state.map;
  const owner = state.tileOwner;
  let any = false;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    any = true;
    mem.terrain[i] = m.terrain[i];
    mem.feature[i] = m.feature[i];
    mem.improvement[i] = m.improvement[i];
    mem.road[i] = m.road[i];
    mem.pollution[i] = m.pollution[i];
    mem.owner[i] = owner[i];
    // Verschwundenes (zerstörte Stadt, geräumtes Lager) sieht man, wenn das Feld wieder in Sicht ist.
    if (mem.cities[i]) delete mem.cities[i];
  }
  if (!any) return;
  for (const c of state.cities) if (c.owner !== p.id && mask[c.tile]) mem.cities[c.tile] = seeCity(state, c);
  const camps = mem.camps.filter((t) => !mask[t]);
  for (const c of state.camps) if (mask[c.tile]) camps.push(c.tile);
  mem.camps = camps;
}
