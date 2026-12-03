import type { PlayerArg } from '../types';

/**
 * Shared texts: player names, languages, generic words. English is the source; every key needs a German
 * translation in ../de/common.ts (type check) – see docs/I18N.md.
 */
export const common = {
  'meta.gameTitle': 'IV4ever — Turn-based 4X strategy',
  'meta.gameDescription': 'Build a civilization, explore a hex world, and shape history through research, trade and diplomacy. Play solo, hotseat or online in your browser.',
  'meta.editorTitle': 'IV4ever — Map editor',
  'meta.editorDescription': 'Create custom hex maps and scenarios for IV4ever. Shape terrain, place cities and units, then play your world.',
  'meta.previewAlt': 'The IV4ever wordmark beside an illustrated hex map with coasts, mountains and cities.',
  'meta.previewModes': 'Single player · Hotseat · Online',
  'player.raiders': 'Raiders',
  'player.unknown': 'Unknown civilization',
  'player.userPeople': (p: { user: string; people: string }) => `${p.user} (${p.people})`,
  'player.numbered': (p: { n: number; people: string }) => `Player ${p.n} (${p.people})`,
  'player.aiTakeover': (p: { name: string }) => `${p.name} (AI)`,
  /** A player at the start of a sentence: "You" or the name. */
  'player.subject': (p: { p: PlayerArg }) => (p.p.you ? 'You' : p.p.name),
  /** A player inside a sentence: "you" or the name. */
  'player.object': (p: { p: PlayerArg }) => (p.p.you ? 'you' : p.p.name),

  'settings.language': 'Language',
  'settings.languageDetail': 'Texts of menus, messages and the handbook. Names of cities stay as they are.',
  'settings.languageReload': 'Change language?',
  'settings.languageReloadText': 'The page reloads in the new language. Your local game is saved first and opens again.',
  'settings.languageReloadOk': 'Change language',
  'settings.languageReloadCancel': 'Keep language',

  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.ok': 'OK',
};
