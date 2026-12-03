/**
 * Farewell of a defeated leader: when a civilization is eliminated, its leader speaks one last time – out of respect
 * for the fallen. The tone follows the leader's personality (proud warrior, scholar, builder, conqueror of land or
 * dignified); the variant is picked from the name so the same leader always says the same.
 */
import { t } from '../i18n';
import type { Personality } from '../sim/rules/leaders';

export type Tone = 'defiant' | 'scholar' | 'builder' | 'expansive' | 'dignified';

/** Who ended the civilization, from the defeated leader's point of view. */
export interface Conqueror {
  /** Name of the conquering civilization in the reader's language (e.g. "Romans"); missing when the civilization died out otherwise. */
  people?: string;
  /** The conqueror is the human reading the dialog. */
  you: boolean;
  /** The conqueror is a raider faction. */
  raiders?: boolean;
}

/** Strongest trait of the personality decides the tone (ties: order below). */
export function farewellTone(p: Personality | undefined): Tone {
  if (!p) return 'dignified';
  const ranked: [Tone, number][] = [
    ['defiant', p.aggression],
    ['scholar', p.science],
    ['builder', p.builder],
    ['expansive', p.expansion],
  ];
  const [tone, value] = ranked.reduce((a, b) => (b[1] > a[1] ? b : a));
  return value >= 0.7 ? tone : 'dignified';
}

/** Opening lines per tone (language files: farewell.<tone>.<n>). */
const OPENINGS = 2;

function closing(c: Conqueror): string {
  if (c.raiders) return t('farewell.raiders');
  if (c.you) return t('farewell.you');
  if (c.people) return t('farewell.people', { people: c.people });
  return t('farewell.fortune');
}

/** Small, stable hash so the same leader always picks the same variant (no Math.random). */
function pick(count: number, key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % count;
}

/**
 * The leader's farewell words (two sentences: personality, then a word to the conqueror). `leader` is the leader's
 * English name (rules/leaders.ts) – it picks the variant, so the choice is the same in every language.
 */
export function farewellSpeech(leader: string, personality: Personality | undefined, conqueror: Conqueror): string {
  const tone = farewellTone(personality);
  const opening = t(`farewell.${tone}.${pick(OPENINGS, leader) as 0 | 1}`);
  return `${opening} ${closing(conqueror)}`;
}
