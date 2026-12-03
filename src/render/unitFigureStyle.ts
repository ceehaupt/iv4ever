import type { CityView, PlayerView, ResearchView } from '../protocol';
import { ERAS } from '../sim/rules/eras';
import { peopleOf, PERSONAS } from '../sim/rules/leaders';
import { TECHS } from '../sim/rules/techs';
import { UNIT_TYPES } from '../sim/rules/units';

export type HeadKind =
  | 'bare' | 'band' | 'scout' | 'hood' | 'monk' | 'leather' | 'fur' | 'round' | 'nasal' | 'crest' | 'galea' | 'tiara'
  | 'morion' | 'kettle' | 'feather' | 'bork' | 'shako' | 'steel' | 'kabuto' | 'jaguar' | 'straw' | 'brim' | 'cap'
  | 'greathelm' | 'plume' | 'kepi' | 'turban' | 'conical' | 'padded' | 'braid' | 'bicorne' | 'pickelhaube'
  | 'adrian' | 'brodie' | 'fieldcap' | 'ballistic' | 'hardhat';
export type Body = 'tunic' | 'chain' | 'plate' | 'lamellar' | 'coat' | 'robe' | 'gambeson' | 'bare' | 'field';
export type ShieldKind = 'round' | 'aspis' | 'scutum' | 'heater' | 'wicker' | 'hide';
export type Textile = 'border' | 'checks' | 'steps' | 'bands' | 'knots';
export interface Outfit { head: HeadKind; body: Body; cloth: string; legs?: string }
export interface UnitCulture {
  ancient: Outfit;
  medieval: Outfit;
  powder: Outfit;
  industrial: Outfit;
  helmet: HeadKind;
  field: string;
  shield: ShieldKind;
  textile: Textile;
  trim: string;
}
const outfit = (head: HeadKind, body: Body, cloth = 'c', legs = 'h'): Outfit => ({ head, body, cloth, legs });
const culture = (ancient: Outfit, medieval: Outfit, powder: Outfit, industrial: Outfit,
  helmet: HeadKind, field: string, shield: ShieldKind, textile: Textile, trim = 'Y'): UnitCulture =>
  ({ ancient, medieval, powder, industrial, helmet, field, shield, textile, trim });

/** Original art direction, not uniform replicas. Modern continuations of ancient polities are speculative.
 * Keep faction identity in construction, textiles and equipment; player colors remain independent of nationality.
 * Historical reference notes: docs/UNIT-FIGURES.md. */
export const UNIT_CULTURES: Readonly<Record<string, UnitCulture>> = {
  Romans: culture(outfit('galea', 'chain'), outfit('nasal', 'chain', 'r'), outfit('morion', 'coat', 'r'), outfit('kepi', 'coat', 'u'), 'steel', 'g', 'scutum', 'border'),
  Greeks: culture(outfit('crest', 'tunic'), outfit('conical', 'lamellar', 'u'), outfit('turban', 'coat', 'u'), outfit('kepi', 'coat', 'u'), 'steel', 'q', 'aspis', 'bands'),
  Egyptians: culture(outfit('band', 'tunic', 'c', 's'), outfit('turban', 'chain', 'c'), outfit('turban', 'coat', 'c'), outfit('fieldcap', 'coat', 'q'), 'steel', 'q', 'wicker', 'bands', 'a'),
  Persians: culture(outfit('tiara', 'tunic', 'o'), outfit('conical', 'lamellar', 'u'), outfit('turban', 'coat', 'u'), outfit('fur', 'coat', 'r'), 'steel', 'q', 'wicker', 'border'),
  Aztecs: culture(outfit('band', 'gambeson', 'c', 's'), outfit('padded', 'gambeson', 'c', 's'), outfit('brim', 'coat', 'c'), outfit('brim', 'coat', 'q'), 'steel', 'g', 'round', 'steps', 'a'),
  Indians: culture(outfit('turban', 'tunic', 'c'), outfit('turban', 'chain', 'o'), outfit('turban', 'coat', 'c'), outfit('turban', 'coat', 'q'), 'turban', 'q', 'round', 'border'),
  Ottomans: culture(outfit('conical', 'lamellar', 'r'), outfit('turban', 'chain', 'r'), outfit('turban', 'coat', 'r'), outfit('fieldcap', 'coat', 'u'), 'steel', 'q', 'round', 'bands'),
  Inca: culture(outfit('band', 'tunic', 'c', 's'), outfit('padded', 'gambeson', 'c', 's'), outfit('brim', 'coat', 'r'), outfit('kepi', 'coat', 'u'), 'steel', 'g', 'round', 'checks', 'r'),
  Japanese: culture(outfit('braid', 'lamellar', 'u'), outfit('kabuto', 'lamellar', 'u'), outfit('conical', 'lamellar', 'u'), outfit('fieldcap', 'coat', 'u'), 'steel', 'g', 'round', 'bands', 'c'),
  Mongols: culture(outfit('fur', 'tunic', 'o'), outfit('conical', 'lamellar', 'o'), outfit('fur', 'coat', 'o'), outfit('conical', 'coat', 'u'), 'steel', 'g', 'round', 'knots', 'c'),
  Chinese: culture(outfit('braid', 'lamellar', 'r'), outfit('conical', 'lamellar', 'r'), outfit('conical', 'gambeson', 'u'), outfit('fieldcap', 'coat', 'u'), 'steel', 'g', 'round', 'steps'),
  Norsemen: culture(outfit('nasal', 'tunic', 'o'), outfit('nasal', 'chain', 'o'), outfit('morion', 'coat', 'u'), outfit('kepi', 'coat', 'u'), 'steel', 'd', 'round', 'knots', 'm'),
  French: culture(outfit('round', 'tunic', 'u'), outfit('greathelm', 'plate', 'u'), outfit('feather', 'coat', 'u'), outfit('kepi', 'coat', 'u', 'r'), 'adrian', 'd', 'heater', 'border', 'c'),
  Germans: culture(outfit('band', 'tunic', 'o'), outfit('kettle', 'plate', 'c'), outfit('morion', 'gambeson', 'r'), outfit('pickelhaube', 'coat', 'u'), 'steel', 'd', 'heater', 'bands', 'm'),
  English: culture(outfit('nasal', 'tunic', 'c'), outfit('kettle', 'chain', 'r'), outfit('feather', 'coat', 'r'), outfit('shako', 'coat', 'r'), 'brodie', 'q', 'heater', 'border', 'c'),
  Spanish: culture(outfit('round', 'tunic', 'c'), outfit('nasal', 'chain', 'r'), outfit('morion', 'plate', 'c'), outfit('shako', 'coat', 'u'), 'steel', 'q', 'heater', 'bands', 'r'),
  Portuguese: culture(outfit('round', 'tunic', 'c'), outfit('kettle', 'chain', 'c'), outfit('morion', 'coat', 'c'), outfit('shako', 'coat', 'u'), 'brodie', 'g', 'heater', 'border', 'r'),
  Zulu: culture(outfit('band', 'bare', 'c', 's'), outfit('band', 'bare', 'c', 's'), outfit('band', 'tunic', 'c', 's'), outfit('band', 'tunic', 'o', 's'), 'brodie', 'q', 'hide', 'steps', 'c'),
};

export interface FigureStyle { people?: string; era?: number }
export const DEFAULT_FIGURE_STYLE: Readonly<FigureStyle> = {};
const types = new Map(UNIT_TYPES.map((u) => [u.key, u]));

/** Technology period of the actual equipment. Old spearmen keep their equipment when their owner modernizes.
 * Civilians, infantry, motor vehicles and aircraft can evolve without changing their gameplay role. */
export function figureStyle(key: string, style: FigureStyle = DEFAULT_FIGURE_STYLE): Required<FigureStyle> {
  const u = types.get(key);
  const tier = u?.tech == null ? 1 : TECHS[u.tech].tier;
  let era = 0;
  for (let e = 0; e < ERAS.length; e++) if (tier >= ERAS[e].minTier) era = e;
  if (/^(settler|worker|scout|merchant|missionary|work_boat|infantry|tank|flak|fighter|bomber|destroyer|carrier|transport)$/.test(key)) {
    era = Math.max(era, Number.isFinite(style.era) ? Math.min(5, Math.max(0, Math.floor(style.era!))) : 0);
  }
  return { people: style.people && Object.hasOwn(UNIT_CULTURES, style.people) ? style.people : '', era };
}

export function outfitFor(c: UnitCulture, era: number): Outfit {
  return era === 0 ? c.ancient : era === 1 ? c.medieval : era === 2 ? c.powder : era === 3 ? c.industrial
    : outfit(era >= 5 ? 'ballistic' : c.helmet, 'field', c.field, c.field);
}

/** Only information already in the viewer's snapshot: own research and explored city appearances.
 * Never request hidden foreign technologies merely to choose a costume. */
export function visibleFigureStyles(players: readonly PlayerView[], cities: readonly CityView[], human: number,
  research: ResearchView): Map<number, FigureStyle> {
  const eras = new Map<number, number>();
  for (const c of cities) eras.set(c.owner, Math.max(eras.get(c.owner) ?? 0, c.era));
  let ownEra = 0;
  for (const id of research.known) {
    const tier = TECHS[id]?.tier ?? 0;
    for (let e = 0; e < ERAS.length; e++) if (tier >= ERAS[e].minTier) ownEra = Math.max(ownEra, e);
  }
  eras.set(human, ownEra);
  return new Map(players.map((p) => [p.id, { people: p.unknown ? undefined : peopleOf(p)?.people, era: eras.get(p.id) ?? 0 }]));
}

/** Used by art tools to ensure every playable civilization has an explicit visual direction. */
export const FIGURE_PEOPLES = PERSONAS.map((p) => p.people);
