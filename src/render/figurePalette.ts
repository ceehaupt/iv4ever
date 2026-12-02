/** Colors of the 3D figures: letter → color. `t`/`T` (player color) are only a gray value for the mask here. */
export const FIGURE_PALETTE: Readonly<Record<string, string>> = {
  k: '#141820', // outline, eyes
  s: '#e3b086', // skin
  S: '#b07650', // skin shadow
  h: '#3b2a1f', // hair, dark leather
  m: '#dfe4ec', // metal light
  M: '#9aa4b2', // metal medium
  n: '#5c6470', // metal dark, iron
  w: '#b07c43', // wood
  W: '#6e4826', // wood dark
  l: '#8e5d33', // leather
  c: '#ece5cf', // cloth light, sailcloth
  C: '#b9ab86', // cloth shadow
  g: '#6f7f45', // olive
  G: '#46542a', // olive dark
  y: '#e9c04c', // gold, bronze
  Y: '#a9822a', // bronze dark
  b: '#9a6235', // horse brown
  B: '#5e3a1d', // horse dark, boots
  e: '#9a9aa2', // elephant
  E: '#6d6d75', // elephant dark
  f: '#f0a038', // fire, embers
  x: '#fbfbf7', // white
  t: '#ffffff', // player color light (mask)
  T: '#8f8f8f', // player color dark (mask)
};

/** Brightness of the player color mask without light/shadow. */
export const TEAM_SHADE: Readonly<Record<string, number>> = { t: 0.84, T: 0.58 };
