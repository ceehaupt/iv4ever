/** Map sizes (new game, map editor) – the server only allows these. */
export interface MapSize {
  key: string;
  name: string;
  width: number;
  height: number;
  players: number;
}

export const MAP_SIZES: readonly MapSize[] = [
  { key: 'duel', name: 'Duel', width: 48, height: 30, players: 2 },
  { key: 'small', name: 'Small', width: 64, height: 40, players: 4 },
  { key: 'standard', name: 'Standard', width: 84, height: 52, players: 6 },
  { key: 'large', name: 'Large', width: 108, height: 68, players: 8 },
  { key: 'huge', name: 'Huge', width: 140, height: 88, players: 10 },
];
