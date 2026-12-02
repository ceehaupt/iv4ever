import { describe, expect, it } from 'vitest';
import { createGame, endTurn } from '../sim/game';
import { generateWorld } from '../sim/mapgen';
import { buildView, filterOutcome, maskedMap, publicOptions } from './view';
import { MAP_FIELDS } from '../sim/map';
import { neighborOf } from '../sim/hex';
import { relation } from '../sim/diplomacy';
import { MEMORY_FIELDS } from '../sim/memory';
import { fromSaveData, toSaveData } from '../sim/save';
import { decodeSave, encodeSave } from '../sim/saveCodec';

const opts = { width: 48, height: 30, seed: 4711, players: 4, humans: 2, mode: 'online' as const };
const ctx = { mode: 'online' as const, humans: [0, 1], waitingFor: [0, 1] };

function game() {
  const s = createGame(generateWorld(opts), opts);
  for (let t = 0; t < 8; t++) endTurn(s);
  return s;
}

describe('Sicht eines Spielers', () => {
  it('zeigt fremde Einheiten nur auf sichtbaren Feldern und Städte nur auf erkundeten', () => {
    const s = game();
    for (const viewer of [0, 1]) {
      const p = s.players[viewer];
      const v = buildView(s, viewer, ctx);
      expect(v.human).toBe(viewer);
      for (const u of v.units) if (u.owner !== viewer) expect(p.visible[u.tile]).toBe(1);
      for (const c of v.cities) if (c.owner !== viewer) expect(p.explored[c.tile]).toBe(1);
      expect(v.cities.filter((c) => c.own).every((c) => c.owner === viewer)).toBe(true);
      for (let i = 0; i < v.fog.length; i++) {
        if (v.fog[i]) continue;
        expect(v.tileOwner[i]).toBe(-1);
        expect(v.layers.improvement[i] | v.layers.road[i] | v.layers.pollution[i]).toBe(0);
      }
    }
  });

  it('die Rangliste nennt nur den Betrachter „Du“', () => {
    const s = game();
    const v = buildView(s, 1, ctx);
    const du = v.victory.ranking.filter((r) => r.name === 'Du');
    expect(du.map((r) => r.id)).toEqual([1]);
  });

  it('filtert Ereignisse und Bewegungen je Empfänger', () => {
    const s = game();
    const hidden = s.players[0].visible.indexOf(0);
    const out = filterOutcome(s, 0, {
      events: [{ player: 0, text: 'a', tile: -1 }, { player: 1, text: 'b', tile: -1 }],
      moves: [{ unit: 1, owner: 2, steps: [hidden] }],
    });
    expect(out.events.map((e) => e.text)).toEqual(['a']);
    expect(out.moves).toEqual([]);
  });

  it('Karte und Ebenen: unbekannte Felder sind leer, Flüsse nur an Kanten zu Erkundetem', () => {
    const s = game();
    const viewer = 1;
    const explored = s.players[viewer].explored;
    const m = maskedMap(s, viewer, 99);
    const v = buildView(s, viewer, ctx);
    expect(m.seed).toBe(99);
    let unknown = 0;
    for (let i = 0; i < explored.length; i++) {
      const mem = s.players[viewer].memory!;
      for (const f of MAP_FIELDS) {
        if (explored[i]) {
          // Sichtbar: aktueller Stand; im Nebel: zuletzt gesehener (Erinnerung).
          const fogged = !s.players[viewer].visible[i] && (MEMORY_FIELDS as readonly string[]).includes(f);
          const want = fogged ? mem[f as (typeof MEMORY_FIELDS)[number]][i] : s.map[f][i];
          expect(m[f][i]).toBe(want);
          expect(v.layers[f][i]).toBe(want);
        } else if (f !== 'river') {
          expect(m[f][i]).toBe(0);
          expect(v.layers[f][i]).toBe(0);
        }
      }
      if (explored[i]) continue;
      unknown++;
      for (let d = 0; d < 6; d++) {
        if (!(m.river[i] & (1 << d))) continue;
        const nb = neighborOf(s.map, i, d);
        expect(nb >= 0 && explored[nb]).toBeTruthy();
        expect(s.map.river[i] & (1 << d)).toBeTruthy();
      }
    }
    expect(unknown).toBeGreaterThan(0);
  });

  it('verrät weder Seed noch unbekannte Völker', () => {
    const s = game();
    const viewer = 0;
    const v = buildView(s, viewer, ctx);
    const unmet = s.players.filter((o) => o.id !== viewer && !o.barbarian && !relation(s, viewer, o.id).met);
    expect(unmet.length).toBeGreaterThan(0);
    const json = JSON.stringify({ ...v, fog: [], tileOwner: [], layers: {} });
    for (const o of unmet) {
      expect(json).not.toContain(o.name);
      expect(v.players[o.id].name).toBe('Unbekanntes Volk');
      expect(v.players[o.id].slot).toBeUndefined();
    }
    expect(publicOptions(s.options, true).seed).toBe(0);
    expect(publicOptions(s.options, false).seed).toBe(s.options.seed);
  });

  it('fremde Bewegungen zeigen nur die sichtbaren Schritte', () => {
    const s = game();
    const vis = s.players[0].visible;
    const shown = vis.indexOf(1);
    const hidden = vis.indexOf(0);
    const out = filterOutcome(s, 0, { moves: [{ unit: 1, owner: 2, steps: [hidden, shown] }, { unit: 2, owner: 0, steps: [hidden] }] });
    expect(out.moves).toEqual([{ unit: 1, owner: 2, steps: [shown] }, { unit: 2, owner: 0, steps: [hidden] }]);
  });

  it('Veränderungen im Nebel bleiben unsichtbar, bis das Feld wieder in Sicht ist', () => {
    const s = game();
    const viewer = 0;
    const p = s.players[viewer];
    // Eine fremde Stadt auf einem erkundeten, aber nicht sichtbaren Feld simulieren: Erinnerung mit kleiner Stadt.
    const city = s.cities.find((c) => c.owner !== viewer)!;
    const tile = p.explored.findIndex((e, i) => e === 1 && p.visible[i] === 0);
    expect(tile).toBeGreaterThanOrEqual(0);
    const realTile = city.tile;
    city.tile = tile;
    p.memory!.cities[tile] = { id: city.id, owner: city.owner, name: 'Altstadt', size: 1, capital: false, defense: 0, religion: null, holy: false, era: 0 };
    city.size = 9;
    s.map.road[tile] = 1;
    p.memory!.road[tile] = 0;
    let v = buildView(s, viewer, ctx);
    const seen = v.cities.find((c) => c.tile === tile)!;
    expect(seen.size).toBe(1);
    expect(seen.name).toBe('Altstadt');
    expect(v.layers.road[tile]).toBe(0);
    // Wieder in Sicht: aktueller Stand.
    p.visible[tile] = 1;
    v = buildView(s, viewer, ctx);
    expect(v.cities.find((c) => c.tile === tile)!.size).toBe(9);
    expect(v.layers.road[tile]).toBe(1);
    city.tile = realTile;
  });

  it('die Erinnerung übersteht Speichern und Laden', () => {
    const s = game();
    const loaded = fromSaveData(decodeSave(encodeSave(toSaveData(s))));
    const a = s.players[0].memory!;
    const b = loaded.players[0].memory!;
    expect(b).toBeDefined();
    expect([...b.road]).toEqual([...a.road]);
    expect(Object.keys(b.cities)).toEqual(Object.keys(a.cities));
    // Computerspieler führen keine Erinnerung.
    expect(loaded.players.filter((p) => !p.human).every((p) => !p.memory)).toBe(true);
  });
});
