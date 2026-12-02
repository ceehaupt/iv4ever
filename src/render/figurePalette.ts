/** Farben der 3D-Figuren: Buchstabe → Farbe. `t`/`T` (Spielerfarbe) stehen hier nur als Grauwert für die Maske. */
export const FIGURE_PALETTE: Readonly<Record<string, string>> = {
  k: '#141820', // Kontur, Augen
  s: '#e3b086', // Haut
  S: '#b07650', // Haut Schatten
  h: '#3b2a1f', // Haar, dunkles Leder
  m: '#dfe4ec', // Metall hell
  M: '#9aa4b2', // Metall mittel
  n: '#5c6470', // Metall dunkel, Eisen
  w: '#b07c43', // Holz
  W: '#6e4826', // Holz dunkel
  l: '#8e5d33', // Leder
  c: '#ece5cf', // Stoff hell, Segeltuch
  C: '#b9ab86', // Stoff Schatten
  g: '#6f7f45', // Oliv
  G: '#46542a', // Oliv dunkel
  y: '#e9c04c', // Gold, Bronze
  Y: '#a9822a', // Bronze dunkel
  b: '#9a6235', // Pferd braun
  B: '#5e3a1d', // Pferd dunkel, Stiefel
  e: '#9a9aa2', // Elefant
  E: '#6d6d75', // Elefant dunkel
  f: '#f0a038', // Feuer, Glut
  x: '#fbfbf7', // Weiß
  t: '#ffffff', // Spielerfarbe hell (Maske)
  T: '#8f8f8f', // Spielerfarbe dunkel (Maske)
};

/** Helligkeit der Spielerfarben-Maske ohne Licht/Schatten. */
export const TEAM_SHADE: Readonly<Record<string, number>> = { t: 0.84, T: 0.58 };
