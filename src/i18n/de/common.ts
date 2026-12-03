import type { common as en } from '../en/common';
import type { Translation } from '../types';

export const common: Translation<typeof en> = {
  'player.raiders': 'Plünderer',
  'player.unknown': 'Unbekannte Zivilisation',
  'player.userPeople': (p) => `${p.user} (${p.people})`,
  'player.numbered': (p) => `Spieler ${p.n} (${p.people})`,
  'player.aiTakeover': (p) => `${p.name} (KI)`,
  'player.subject': (p) => (p.p.you ? 'Du' : p.p.name),
  'player.object': (p) => (p.p.you ? 'dich' : p.p.name),

  'settings.language': 'Sprache',
  'settings.languageDetail': 'Texte von Menüs, Meldungen und Handbuch. Städtenamen bleiben, wie sie sind.',
  'settings.languageReload': 'Sprache wechseln?',
  'settings.languageReloadText': 'Die Seite lädt in der neuen Sprache neu. Dein lokales Spiel wird vorher gespeichert und wieder geöffnet.',
  'settings.languageReloadOk': 'Sprache wechseln',
  'settings.languageReloadCancel': 'Sprache behalten',

  'common.cancel': 'Abbrechen',
  'common.close': 'Schließen',
  'common.ok': 'OK',
};
