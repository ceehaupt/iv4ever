/**
 * Technology tree – our own structure and costs.
 * Unlocks are stored on the unlocked object (building, improvement, unit) in its `tech` field;
 * this file holds only prerequisites, costs and special effects.
 */
export const TechId = {
  Agriculture: 0,
  Hunting: 1,
  Mysticism: 2,
  Mining: 3,
  Fishing: 4,
  AnimalHusbandry: 5,
  Pottery: 6,
  BronzeWorking: 7,
  Wheel: 8,
  Writing: 9,
  Sailing: 10,
  Irrigation: 11,
  Calendar: 12,
  Woodworking: 13,
  Currency: 14,
  Masonry: 15,
  Seafaring: 16,
  IronWorking: 17,
  Mathematics: 18,
  Astronomy: 19,
  Philosophy: 20,
  Drama: 21,
  Law: 22,
  Engineering: 23,
  Architecture: 24,
  Scholarship: 25,
  Theology: 26,
  Fortification: 27,
  Feudalism: 28,
  Banking: 29,
  // --- Early modern and modern era (M8) ---
  Printing: 30,
  Gunpowder: 31,
  Navigation: 32,
  Economics: 33,
  Constitution: 34,
  Physics: 35,
  Metallurgy: 36,
  MilitaryTradition: 37,
  Education: 38,
  SteamPower: 39,
  Chemistry: 40,
  Railroad: 41,
  Industrialization: 42,
  Electricity: 43,
  Rifling: 44,
  Medicine: 45,
  Combustion: 46,
  Ideologies: 47,
  Radio: 48,
  Motorization: 49,
  Rocketry: 50,
  Computers: 51,
  Spaceflight: 52,
  Globalization: 53,
  Aviation: 54,
  Ecology: 55,
} as const;

export interface TechType {
  key: string;
  name: string;
  /** Tier 1–15 (column in the tree, determines the cost). */
  tier: number;
  prereqs: readonly number[];
  /** Special effects not covered by the `tech` fields of other tables. */
  effect?: string;
}

const T = TechId;

export const TECHS: readonly TechType[] = [
  { key: 'agriculture', name: 'Agriculture', tier: 1, prereqs: [] },
  { key: 'hunting', name: 'Hunting', tier: 1, prereqs: [] },
  { key: 'mysticism', name: 'Mysticism', tier: 1, prereqs: [] },
  { key: 'mining', name: 'Mining', tier: 1, prereqs: [] },
  { key: 'fishing', name: 'Fishing', tier: 1, prereqs: [], effect: 'Work boats build fishing boats on fish and pearls' },
  { key: 'husbandry', name: 'Animal Husbandry', tier: 2, prereqs: [T.Hunting] },
  { key: 'pottery', name: 'Pottery', tier: 2, prereqs: [T.Agriculture] },
  { key: 'bronze', name: 'Bronze Working', tier: 2, prereqs: [T.Mining], effect: 'Workers can clear forest and jungle' },
  { key: 'wheel', name: 'The Wheel', tier: 2, prereqs: [T.Agriculture], effect: 'Workers build roads' },
  { key: 'writing', name: 'Writing', tier: 3, prereqs: [T.Pottery] },
  { key: 'sailing', name: 'Sailing', tier: 2, prereqs: [T.Fishing] },
  { key: 'irrigation', name: 'Irrigation', tier: 3, prereqs: [T.Pottery, T.Wheel], effect: 'Farms +1 🍞 next to rivers and lakes' },
  { key: 'calendar', name: 'Calendar', tier: 3, prereqs: [T.Mysticism, T.Agriculture] },
  { key: 'woodworking', name: 'Woodworking', tier: 3, prereqs: [T.BronzeWorking] },
  { key: 'currency', name: 'Currency', tier: 4, prereqs: [T.Writing, T.Wheel] },
  { key: 'masonry', name: 'Masonry', tier: 3, prereqs: [T.Mining, T.Mysticism] },
  { key: 'seafaring', name: 'Seafaring', tier: 4, prereqs: [T.Sailing, T.Calendar], effect: 'Coastal cities are connected by sea' },
  { key: 'iron', name: 'Iron Working', tier: 4, prereqs: [T.BronzeWorking] },
  { key: 'mathematics', name: 'Mathematics', tier: 4, prereqs: [T.Writing, T.Masonry] },
  { key: 'astronomy', name: 'Astronomy', tier: 5, prereqs: [T.Calendar, T.Mathematics] },
  { key: 'philosophy', name: 'Philosophy', tier: 4, prereqs: [T.Writing, T.Mysticism] },
  { key: 'drama', name: 'Drama', tier: 5, prereqs: [T.Mysticism, T.Currency] },
  { key: 'law', name: 'Law', tier: 5, prereqs: [T.Currency] },
  { key: 'engineering', name: 'Engineering', tier: 5, prereqs: [T.Mathematics, T.Wheel], effect: 'Roads cost only ¼ movement' },
  { key: 'architecture', name: 'Architecture', tier: 5, prereqs: [T.Mathematics] },
  { key: 'scholarship', name: 'Scholarship', tier: 6, prereqs: [T.Philosophy, T.Astronomy] },
  { key: 'theology', name: 'Theology', tier: 6, prereqs: [T.Philosophy, T.Drama] },
  { key: 'fortification', name: 'Fortification', tier: 6, prereqs: [T.IronWorking, T.Engineering] },
  { key: 'feudalism', name: 'Feudalism', tier: 7, prereqs: [T.Law, T.Fortification], effect: '+1 free unit per city' },
  { key: 'banking', name: 'Banking', tier: 7, prereqs: [T.Law, T.Scholarship] },
  { key: 'printing', name: 'Printing', tier: 7, prereqs: [T.Scholarship, T.Theology] },
  { key: 'gunpowder', name: 'Gunpowder', tier: 7, prereqs: [T.Fortification] },
  { key: 'navigation', name: 'Navigation', tier: 6, prereqs: [T.Seafaring, T.Astronomy], effect: 'All ships may enter the ocean' },
  { key: 'economics', name: 'Economics', tier: 8, prereqs: [T.Banking, T.Printing] },
  { key: 'constitution', name: 'Constitution', tier: 8, prereqs: [T.Law, T.Printing] },
  { key: 'physics', name: 'Physics', tier: 8, prereqs: [T.Printing] },
  { key: 'metallurgy', name: 'Metallurgy', tier: 8, prereqs: [T.Gunpowder] },
  { key: 'military_tradition', name: 'Military Tradition', tier: 8, prereqs: [T.Gunpowder, T.Feudalism] },
  { key: 'education', name: 'Education', tier: 9, prereqs: [T.Constitution, T.Physics] },
  { key: 'steam', name: 'Steam Power', tier: 9, prereqs: [T.Physics, T.Metallurgy] },
  { key: 'chemistry', name: 'Chemistry', tier: 9, prereqs: [T.Metallurgy, T.Physics] },
  { key: 'railroad', name: 'Railroad', tier: 10, prereqs: [T.SteamPower], effect: 'Roads cost only ⅙ movement' },
  { key: 'industrialization', name: 'Industrialization', tier: 10, prereqs: [T.SteamPower, T.Economics] },
  { key: 'electricity', name: 'Electricity', tier: 11, prereqs: [T.Industrialization, T.Chemistry] },
  { key: 'rifling', name: 'Rifling', tier: 10, prereqs: [T.Chemistry, T.MilitaryTradition] },
  { key: 'medicine', name: 'Medicine', tier: 10, prereqs: [T.Chemistry, T.Education] },
  { key: 'combustion', name: 'Combustion', tier: 12, prereqs: [T.Electricity, T.Railroad] },
  { key: 'ideologies', name: 'Ideologies', tier: 11, prereqs: [T.Industrialization, T.Constitution] },
  { key: 'radio', name: 'Radio', tier: 12, prereqs: [T.Electricity] },
  { key: 'motorization', name: 'Motorization', tier: 13, prereqs: [T.Combustion, T.Rifling] },
  { key: 'rocketry', name: 'Rocketry', tier: 13, prereqs: [T.Combustion, T.Radio] },
  { key: 'computers', name: 'Computers', tier: 14, prereqs: [T.Rocketry] },
  { key: 'spaceflight', name: 'Spaceflight', tier: 15, prereqs: [T.Computers] },
  { key: 'globalization', name: 'Globalization', tier: 15, prereqs: [T.Computers, T.Ideologies], effect: '+1 trade per trade route' },
  // Appended later (indices are stored in save games).
  { key: 'aviation', name: 'Aviation', tier: 13, prereqs: [T.Combustion, T.Radio] },
  { key: 'ecology', name: 'Ecology', tier: 12, prereqs: [T.Electricity, T.Medicine], effect: 'Workers clean up in 2 instead of 4 turns' },
];

const TIER_COST = [0, 24, 42, 70, 110, 165, 240, 330, 430, 540, 660, 800, 950, 1120, 1300, 1500];

export function techCost(id: number): number {
  return TIER_COST[TECHS[id].tier];
}

/** Known technologies as a flag array (index = tech ID). */
export type TechSet = Uint8Array;

export function canResearch(known: TechSet, id: number): boolean {
  return !known[id] && TECHS[id].prereqs.every((p) => known[p]);
}

/**
 * Next step towards the goal: the researchable prerequisite with the lowest tier
 * (lowest ID on a tie). -1 if the goal is already known.
 */
export function nextStepTowards(known: TechSet, goal: number): number {
  if (known[goal]) return -1;
  const needed = new Set<number>();
  const visit = (id: number) => {
    if (known[id] || needed.has(id)) return;
    needed.add(id);
    for (const p of TECHS[id].prereqs) visit(p);
  };
  visit(goal);
  let best = -1;
  for (const id of needed) {
    if (!canResearch(known, id)) continue;
    if (best < 0 || TECHS[id].tier < TECHS[best].tier || (TECHS[id].tier === TECHS[best].tier && id < best)) best = id;
  }
  return best;
}

/** Total cost of all technologies still missing up to the goal. */
export function costTowards(known: TechSet, goal: number): number {
  const needed = new Set<number>();
  const visit = (id: number) => {
    if (known[id] || needed.has(id)) return;
    needed.add(id);
    for (const p of TECHS[id].prereqs) visit(p);
  };
  visit(goal);
  let sum = 0;
  for (const id of needed) sum += techCost(id);
  return sum;
}
