// Small test worlds for AI tests (not a test file, only imported by tests).
import { addUnit, applyCommand, createGame, type GameState, HUMAN, refreshVision } from './game';
import { cloneMap, createMap } from './map';
import { type GeneratedWorld, generateWorld } from './mapgen';
import { Terrain } from './rules/terrain';
import { UnitTypeId } from './rules/units';

const W = 16;
const H = 10;
export const T = (c: number, r: number) => r * W + c;

/**
 * The generated world is only scaffolding for createGame (islands() replaces its map), so it is built once:
 * world generation costs ~8 ms, and tests call islands() hundreds of times.
 */
let baseWorld: GeneratedWorld | undefined;

/**
 * Test world (wrapping east-west): small island (columns 1–3, rows 4–5) – room for only one city –,
 * surrounded by coastal water, large island to the right (columns 9–14). Everything explored.
 */
export function islands(): GameState {
  const opts = { width: 64, height: 40, seed: 77, players: 2 };
  baseWorld ??= generateWorld(opts);
  const s = createGame({ map: cloneMap(baseWorld.map), starts: [...baseWorld.starts] }, opts);
  const m = createMap(W, H, 1, true);
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const smallIsland = c >= 1 && c <= 3 && r >= 4 && r <= 5;
      m.terrain[T(c, r)] = smallIsland || (c >= 9 && c <= 14) ? Terrain.Grassland : Terrain.Coast;
    }
  }
  const n = W * H;
  const st = s as unknown as Record<string, unknown>;
  st.map = m;
  st.tileOwner = new Int16Array(n).fill(-1);
  st.tileCity = new Int32Array(n).fill(-1);
  for (const p of s.players) {
    p.explored = new Uint8Array(n).fill(1);
    p.visible = new Uint8Array(n);
  }
  s.units = [];
  s.cities = [];
  s.villages = []; // placed for the replaced map
  // The human has only a scout and a settler far away (without a city and settler they would be eliminated).
  addUnit(s, HUMAN, UnitTypeId.Scout, T(14, 9));
  addUnit(s, HUMAN, UnitTypeId.Settler, T(14, 9));
  return s;
}

export function aiCity(s: GameState, tile: number): void {
  const settler = addUnit(s, 1, UnitTypeId.Settler, tile);
  refreshVision(s, 1);
  applyCommand(s, 1, { type: 'found', unit: settler.id });
}

