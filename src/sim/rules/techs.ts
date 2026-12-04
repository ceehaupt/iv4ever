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
  // --- Robotics age ---
  ArtificialIntelligence: 56,
  Drones: 57,
  SocialMedia: 58,
  GeneticEngineering: 59,
  AutonomousWeapons: 60,
} as const;

export interface TechType {
  key: string;
  name: string;
  /** Tier 1–16 (column in the tree, determines the cost). */
  tier: number;
  prereqs: readonly number[];
  /** Special effects not covered by the `tech` fields of other tables. */
  effect?: string;
  /** Short descriptive text for the tree and handbook (our own words). */
  description: string;
}

const T = TechId;

export const TECHS: readonly TechType[] = [
  { key: 'agriculture', name: 'Agriculture', tier: 1, prereqs: [], description: 'Sowing seeds instead of gathering them: fields feed more people than the wild ever could, and villages stay in one place.' },
  { key: 'hunting', name: 'Hunting', tier: 1, prereqs: [], description: 'Spears, traps and patience. The hunt brings meat and hides, and teaches a people to read the land.' },
  { key: 'mysticism', name: 'Mysticism', tier: 1, prereqs: [], description: 'Stone circles, offerings and the rhythm of the stars: belief gives a community shared rituals and a sense of meaning.' },
  { key: 'mining', name: 'Mining', tier: 1, prereqs: [], description: 'Digging for flint, copper and stone. What lies beneath the hills becomes tools, walls and wealth.' },
  { key: 'fishing', name: 'Fishing', tier: 1, prereqs: [], effect: 'Work boats build fishing boats on fish and pearls', description: 'Nets, hooks and simple boats turn rivers and coasts into a reliable source of food.' },
  { key: 'husbandry', name: 'Animal Husbandry', tier: 2, prereqs: [T.Hunting], description: 'Taming sheep, cattle and horses: herds give milk, wool and strength, and later carry riders to war.' },
  { key: 'pottery', name: 'Pottery', tier: 2, prereqs: [T.Agriculture], description: 'Fired clay keeps grain dry and water cool. Stores mean a city can plan beyond the next harvest.' },
  { key: 'bronze', name: 'Bronze Working', tier: 2, prereqs: [T.Mining], effect: 'Workers can clear forest and jungle', description: 'Copper and tin, melted together, give harder blades and tools – and a reason to trade over long distances.' },
  { key: 'wheel', name: 'The Wheel', tier: 2, prereqs: [T.Agriculture], effect: 'Workers build roads', description: 'A simple disc on an axle: carts move heavy loads, potters spin their clay, and chariots race across the plains.' },
  { key: 'writing', name: 'Writing', tier: 3, prereqs: [T.Pottery], description: 'Signs pressed into clay record harvests, debts and laws. Knowledge now outlives the people who found it.' },
  { key: 'sailing', name: 'Sailing', tier: 2, prereqs: [T.Fishing], description: 'A sail catches the wind and carries boats along coasts and rivers, faster than any oar.' },
  { key: 'irrigation', name: 'Irrigation', tier: 3, prereqs: [T.Pottery, T.Wheel], effect: 'Farms +1 🍞 next to rivers and lakes', description: 'Canals, dams and water-lifts bring the river to the fields. Dry land turns green.' },
  { key: 'calendar', name: 'Calendar', tier: 3, prereqs: [T.Mysticism, T.Agriculture], description: 'Counting days, moons and seasons tells farmers when to sow and priests when to celebrate.' },
  { key: 'woodworking', name: 'Woodworking', tier: 3, prereqs: [T.BronzeWorking], description: 'Saws, chisels and joints turn timber into houses, furniture, ships and siege engines.' },
  { key: 'currency', name: 'Currency', tier: 4, prereqs: [T.Writing, T.Wheel], description: 'Stamped coins of known weight make trade simple: a fixed value that fits into any purse.' },
  { key: 'masonry', name: 'Masonry', tier: 3, prereqs: [T.Mining, T.Mysticism], description: 'Cut and stacked stone builds walls, temples and tombs that stand for thousands of years.' },
  { key: 'seafaring', name: 'Seafaring', tier: 4, prereqs: [T.Sailing, T.Calendar], effect: 'Coastal cities are connected by sea', description: 'Sturdy hulls and skilled crews leave the sight of land behind and connect distant shores.' },
  { key: 'iron', name: 'Iron Working', tier: 4, prereqs: [T.BronzeWorking], description: 'Hotter furnaces and the hammer of the smith make iron, cheaper and more plentiful than bronze.' },
  { key: 'mathematics', name: 'Mathematics', tier: 4, prereqs: [T.Writing, T.Masonry], description: 'Numbers, angles and proofs: surveyors measure fields, builders plan arches, engineers aim catapults.' },
  { key: 'astronomy', name: 'Astronomy', tier: 5, prereqs: [T.Calendar, T.Mathematics], description: 'Watching the sky with care reveals the paths of planets and guides both calendars and sailors.' },
  { key: 'philosophy', name: 'Philosophy', tier: 4, prereqs: [T.Writing, T.Mysticism], description: 'Asking why: thinkers debate truth, justice and the good life, and teach others to reason.' },
  { key: 'drama', name: 'Drama', tier: 5, prereqs: [T.Mysticism, T.Currency], description: 'Masks, choirs and a stage: theater lets a city laugh and weep together and tell its own stories.' },
  { key: 'law', name: 'Law', tier: 5, prereqs: [T.Currency], description: 'Written rules carved in stone apply to everyone. Disputes end in court instead of feuds.' },
  { key: 'engineering', name: 'Engineering', tier: 5, prereqs: [T.Mathematics, T.Wheel], effect: 'Roads cost only ¼ movement', description: 'Arches, pulleys and aqueducts: careful planning moves water, crosses valleys and lifts the heaviest stones.' },
  { key: 'architecture', name: 'Architecture', tier: 5, prereqs: [T.Mathematics], description: 'Columns, domes and proportion turn buildings into statements of power and beauty.' },
  { key: 'scholarship', name: 'Scholarship', tier: 6, prereqs: [T.Philosophy, T.Astronomy], description: 'Monasteries and schools copy, collect and comment on old texts, keeping knowledge alive.' },
  { key: 'theology', name: 'Theology', tier: 6, prereqs: [T.Philosophy, T.Drama], description: 'Faith becomes doctrine: scholars interpret holy texts, and churches organize across whole realms.' },
  { key: 'fortification', name: 'Fortification', tier: 6, prereqs: [T.IronWorking, T.Engineering], description: 'Towers, moats and thick curtain walls make a castle a fortress that only a long siege can break.' },
  { key: 'feudalism', name: 'Feudalism', tier: 7, prereqs: [T.Law, T.Fortification], effect: '+1 free unit per city', description: 'Land for loyalty: lords grant fiefs to vassals, who owe soldiers and service in return.' },
  { key: 'banking', name: 'Banking', tier: 7, prereqs: [T.Law, T.Scholarship], description: 'Deposits, loans and bills of exchange let money travel without being carried – and work while it waits.' },
  { key: 'printing', name: 'Printing', tier: 7, prereqs: [T.Scholarship, T.Theology], description: 'Movable type and the press copy a book in days instead of years. Ideas spread faster than ever.' },
  { key: 'gunpowder', name: 'Gunpowder', tier: 7, prereqs: [T.Fortification], description: 'Saltpeter, sulfur and charcoal: a powder that fires stones and bullets and ends the age of castles.' },
  { key: 'navigation', name: 'Navigation', tier: 6, prereqs: [T.Seafaring, T.Astronomy], effect: 'All ships may enter the ocean', description: 'Compass, astrolabe and charts let ships find their way across open oceans.' },
  { key: 'economics', name: 'Economics', tier: 8, prereqs: [T.Banking, T.Printing], description: 'Markets, prices and trade are studied as a system. Companies share risk, exchanges trade shares.' },
  { key: 'constitution', name: 'Constitution', tier: 8, prereqs: [T.Law, T.Printing], description: 'A written charter limits rulers and names the rights of citizens. Power is shared and checked.' },
  { key: 'physics', name: 'Physics', tier: 8, prereqs: [T.Printing], description: 'Motion, force and gravity follow laws that can be measured and calculated.' },
  { key: 'metallurgy', name: 'Metallurgy', tier: 8, prereqs: [T.Gunpowder], description: 'Blast furnaces and coke smelt iron in large amounts: stronger cannons, better tools, the first iron bridges.' },
  { key: 'military_tradition', name: 'Military Tradition', tier: 8, prereqs: [T.Gunpowder, T.Feudalism], description: 'Drill, uniforms and officer schools turn soldiers into disciplined armies that fight in line.' },
  { key: 'education', name: 'Education', tier: 9, prereqs: [T.Constitution, T.Physics], description: 'Schools for many, not only the few: reading, writing and arithmetic become the basis of every trade.' },
  { key: 'steam', name: 'Steam Power', tier: 9, prereqs: [T.Physics, T.Metallurgy], description: 'Boiling water drives pistons. Engines pump mines dry and power machines that never tire.' },
  { key: 'chemistry', name: 'Chemistry', tier: 9, prereqs: [T.Metallurgy, T.Physics], description: 'Measuring and weighing reveals the elements. Substances can be analyzed, combined and made anew.' },
  { key: 'railroad', name: 'Railroad', tier: 10, prereqs: [T.SteamPower], effect: 'Roads cost only ⅙ movement', description: 'Steam locomotives on iron rails carry people and goods across the land in hours instead of weeks.' },
  { key: 'industrialization', name: 'Industrialization', tier: 10, prereqs: [T.SteamPower, T.Economics], description: 'Factories, machines and coal: goods are made in masses, and cities grow around the smokestacks.' },
  { key: 'electricity', name: 'Electricity', tier: 11, prereqs: [T.Industrialization, T.Chemistry], description: 'Generators and wires bring power and light to every street and home.' },
  { key: 'rifling', name: 'Rifling', tier: 10, prereqs: [T.Chemistry, T.MilitaryTradition], description: 'Spiral grooves make the bullet spin: rifles hit far and true, and battlefields change for good.' },
  { key: 'medicine', name: 'Medicine', tier: 10, prereqs: [T.Chemistry, T.Education], description: 'Anesthesia, hygiene and the study of germs make surgery survivable and push back the great epidemics.' },
  { key: 'combustion', name: 'Combustion', tier: 12, prereqs: [T.Electricity, T.Railroad], description: 'Fuel burning inside the engine itself: small, strong motors that run on oil.' },
  { key: 'ideologies', name: 'Ideologies', tier: 11, prereqs: [T.Industrialization, T.Constitution], description: 'Mass movements promise a new order. Parties, newspapers and rallies compete for the minds of millions.' },
  { key: 'radio', name: 'Radio', tier: 12, prereqs: [T.Electricity], description: 'Voices and music travel through the air. News reaches a whole nation at the same moment.' },
  { key: 'motorization', name: 'Motorization', tier: 13, prereqs: [T.Combustion, T.Rifling], description: 'Cars, trucks and tanks: the engine replaces the horse on roads, farms and battlefields.' },
  { key: 'rocketry', name: 'Rocketry', tier: 13, prereqs: [T.Combustion, T.Radio], description: 'Liquid fuel and precise guidance send rockets higher and farther than any gun.' },
  { key: 'computers', name: 'Computers', tier: 14, prereqs: [T.Rocketry], description: 'Machines that calculate millions of steps per second store, sort and share all knowledge.' },
  { key: 'spaceflight', name: 'Spaceflight', tier: 15, prereqs: [T.Computers], description: 'Leaving the planet: satellites circle the Earth, and people set foot on another world.' },
  { key: 'globalization', name: 'Globalization', tier: 15, prereqs: [T.Computers, T.Ideologies], effect: '+1 trade per trade route', description: 'Container ships, networks and global markets bind every country into one economy.' },
  // Appended later (indices are stored in save games).
  { key: 'aviation', name: 'Aviation', tier: 13, prereqs: [T.Combustion, T.Radio], description: 'Wings and engines lift people into the sky. Distances shrink, and war gains a new dimension.' },
  { key: 'ecology', name: 'Ecology', tier: 12, prereqs: [T.Electricity, T.Medicine], effect: 'Workers clean up in 2 instead of 4 turns', description: 'Understanding how all life is connected: protecting forests, water and air becomes a task for everyone.' },
  // --- Robotics age ---
  { key: 'artificial_intelligence', name: 'Artificial Intelligence', tier: 15, prereqs: [T.Computers], description: 'Programs that learn from data recognize faces, translate languages and find patterns no human would see.' },
  { key: 'drones', name: 'Drones', tier: 15, prereqs: [T.Computers, T.Aviation], description: 'Small aircraft without a pilot, steered from far away: they watch, deliver – and strike.' },
  { key: 'social_media', name: 'Social Media', tier: 15, prereqs: [T.Computers, T.Ideologies], description: 'Everyone can publish to everyone. News, opinions and rumors race around the world in seconds.' },
  { key: 'genetic_engineering', name: 'Genetic Engineering', tier: 15, prereqs: [T.Computers, T.Medicine], description: 'Reading and rewriting the code of life: hardier crops, new medicines and cures for inherited diseases.' },
  { key: 'autonomous_weapons', name: 'Autonomous Weapons', tier: 16, prereqs: [T.ArtificialIntelligence, T.Drones], description: 'Machines that choose their own targets. Wars are fought faster than any human can decide.' },
];

const TIER_COST = [0, 24, 42, 70, 110, 165, 240, 330, 430, 540, 660, 800, 950, 1120, 1300, 1500, 1720];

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
