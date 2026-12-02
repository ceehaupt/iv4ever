/**
 * Farewell of a defeated leader: when a civilization is eliminated, its leader speaks one last time – out of respect
 * for the fallen. The tone follows the leader's personality (proud warrior, scholar, builder, conqueror of land or
 * dignified); the variant is picked from the name so the same leader always says the same.
 */
import type { Personality } from '../sim/rules/leaders';

export type Tone = 'defiant' | 'scholar' | 'builder' | 'expansive' | 'dignified';

/** Who ended the civilization, from the defeated leader's point of view. */
export interface Conqueror {
  /** Name of the conquering civilization (e.g. "Romans"); missing when the civilization died out otherwise. */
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

const OPENING: Record<Tone, readonly string[]> = {
  defiant: [
    'We fought to the last spear, and we do not regret a single battle.',
    'No one can say we yielded. We fell with our swords in hand.',
  ],
  scholar: [
    'Our libraries fall silent, but what we learned will outlive our walls.',
    'We sought knowledge more than glory. Perhaps that was our undoing – and our pride.',
  ],
  builder: [
    'Our stones remain. Others will live in the cities we raised.',
    'We built for centuries. Look after what you found in our streets.',
  ],
  expansive: [
    'Once our banners flew from coast to coast. Today the land belongs to others.',
    'We reached for every horizon. The last one was too far.',
  ],
  dignified: [
    'Our time has come to an end. We leave with our heads held high.',
    'Every people has its day. Ours is over.',
  ],
};

function closing(c: Conqueror): string {
  if (c.raiders) return 'That raiders should end us is a bitter fate. Remember us better than they will.';
  if (c.you) return 'You have won. Rule our people justly – they deserve it.';
  if (c.people) return `The ${c.people} have won. May history judge them as fairly as it will judge us.`;
  return 'No enemy ended us – fortune simply turned away. Remember our name.';
}

/** Small, stable hash so the same leader always picks the same variant (no Math.random). */
function pick<T>(list: readonly T[], key: string): T {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

/** The leader's farewell words (two sentences: personality, then a word to the conqueror). */
export function farewellSpeech(leader: string, personality: Personality | undefined, conqueror: Conqueror): string {
  return `${pick(OPENING[farewellTone(personality)], leader)} ${closing(conqueror)}`;
}
