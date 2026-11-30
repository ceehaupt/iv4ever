/**
 * Volkseigenschaften – eigene Werte. Jedes Volk hat zwei davon (rules/leaders.ts).
 * Wirkungen werden über traitFx() gebündelt und an wenigen Stellen der Simulation abgefragt.
 */
export type TraitKey = 'scholarly' | 'builder' | 'trader' | 'seafaring' | 'expansive' | 'martial' | 'defensive' | 'agrarian' | 'devout';

export interface Trait {
  key: TraitKey;
  name: string;
  icon: string;
  description: string;
}

export const TRAITS: Record<TraitKey, Trait> = {
  scholarly: { key: 'scholarly', name: 'Gelehrt', icon: '📜', description: '+15 % Forschung.' },
  builder: { key: 'builder', name: 'Baumeister', icon: '🏛️', description: 'Weltwunder kosten 20 % weniger.' },
  trader: { key: 'trader', name: 'Händler', icon: '💰', description: '+1 Handel in jeder Stadt, Handelsrouten +50 %.' },
  seafaring: { key: 'seafaring', name: 'Seefahrer', icon: '⚓', description: 'Schiffe und Häfen kosten 30 % weniger, neue Schiffe sind kampferfahren.' },
  expansive: { key: 'expansive', name: 'Siedlervolk', icon: '⛺', description: 'Siedler kosten 20 % weniger.' },
  martial: { key: 'martial', name: 'Kriegerisch', icon: '⚔️', description: 'Neue Landeinheiten sind kampferfahren (starten eine Stufe höher, z. B. als Veteran).' },
  defensive: { key: 'defensive', name: 'Wehrhaft', icon: '🛡️', description: 'Städte +25 % Verteidigung, Palisaden und Burgen kosten die Hälfte.' },
  agrarian: { key: 'agrarian', name: 'Ackerbauern', icon: '🌾', description: 'Arbeiter arbeiten 25 % schneller.' },
  devout: { key: 'devout', name: 'Fromm', icon: '🙏', description: '+50 % Glaube, Leitbildwechsel ohne Umbruch.' },
};

/** Gebündelte Wirkungen der Eigenschaften eines Volks. */
export interface TraitFx {
  researchPct: number;
  /** Kostenabschlag in % (Weltwunder, Schiffe/Hafen, Siedler, Palisade/Burg). */
  wonderDiscount: number;
  navalDiscount: number;
  settlerDiscount: number;
  wallsDiscount: number;
  cityTrade: number;
  routePct: number;
  /** Neue Schiffe bzw. Landeinheiten starten eine Stufe höher (Rang, siehe rules/veterancy.ts). */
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
