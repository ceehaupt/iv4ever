/**
 * Civilization traits – our own values. Every civilization has two of them (rules/leaders.ts).
 * Effects are bundled by traitFx() and queried at a few places in the simulation.
 */
export type TraitKey = 'scholarly' | 'builder' | 'trader' | 'seafaring' | 'expansive' | 'martial' | 'defensive' | 'agrarian' | 'devout';

export interface Trait {
  key: TraitKey;
  name: string;
  icon: string;
  description: string;
}

export const TRAITS: Record<TraitKey, Trait> = {
  scholarly: { key: 'scholarly', name: 'Scholarly', icon: '📜', description: '+15% research.' },
  builder: { key: 'builder', name: 'Builder', icon: '🏛️', description: 'World wonders cost 20% less.' },
  trader: { key: 'trader', name: 'Trader', icon: '💰', description: '+1 trade in every city, trade routes +50%.' },
  seafaring: { key: 'seafaring', name: 'Seafaring', icon: '⚓', description: 'Ships and harbors cost 30% less, new ships are battle-hardened.' },
  expansive: { key: 'expansive', name: 'Expansive', icon: '⛺', description: 'Settlers cost 20% less.' },
  martial: { key: 'martial', name: 'Martial', icon: '⚔️', description: 'New land units are battle-hardened (start one rank higher, e.g. as Veteran).' },
  defensive: { key: 'defensive', name: 'Defensive', icon: '🛡️', description: 'Cities +25% defense, palisades and castles cost half.' },
  agrarian: { key: 'agrarian', name: 'Agrarian', icon: '🌾', description: 'Workers work 25% faster.' },
  devout: { key: 'devout', name: 'Devout', icon: '🙏', description: '+50% faith, doctrine changes without upheaval.' },
};

/** Bundled effects of a civilization's traits. */
export interface TraitFx {
  researchPct: number;
  /** Cost discount in % (world wonders, ships/harbor, settlers, palisade/castle). */
  wonderDiscount: number;
  navalDiscount: number;
  settlerDiscount: number;
  wallsDiscount: number;
  cityTrade: number;
  routePct: number;
  /** New ships or land units start one rank higher (see rules/veterancy.ts). */
  veteranNaval: boolean;
  veteranLand: boolean;
  cityDefensePct: number;
  workPct: number;
  faithPct: number;
  noUpheaval: boolean;
}

export const NO_TRAITS: TraitFx = {
  researchPct: 0, wonderDiscount: 0, navalDiscount: 0, settlerDiscount: 0, wallsDiscount: 0, cityTrade: 0, routePct: 0,
  veteranNaval: false, veteranLand: false, cityDefensePct: 0, workPct: 0, faithPct: 0, noUpheaval: false,
};

export function traitFx(keys: readonly TraitKey[] | undefined): TraitFx {
  if (!keys?.length) return NO_TRAITS;
  const f = { ...NO_TRAITS };
  for (const k of keys) {
    switch (k) {
      case 'scholarly': f.researchPct += 15; break;
      case 'builder': f.wonderDiscount += 20; break;
      case 'trader': f.cityTrade += 1; f.routePct += 50; break;
      case 'seafaring': f.navalDiscount += 30; f.veteranNaval = true; break;
      case 'expansive': f.settlerDiscount += 20; break;
      case 'martial': f.veteranLand = true; break;
      case 'defensive': f.cityDefensePct += 25; f.wallsDiscount += 50; break;
      case 'agrarian': f.workPct += 25; break;
      case 'devout': f.faithPct += 50; f.noUpheaval = true; break;
    }
  }
  return f;
}
