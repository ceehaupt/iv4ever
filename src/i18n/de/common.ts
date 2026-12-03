import type { common as en } from '../en/common';
import type { Translation } from '../types';

export const common: Translation<typeof en> = {
  'meta.gameTitle': 'IV4ever — Rundenbasierte 4X-Strategie',
  'meta.gameDescription': 'Baue eine Zivilisation auf, erkunde eine Hex-Welt und gestalte Geschichte durch Forschung, Handel und Diplomatie. Spiele allein, im Hotseat oder online im Browser.',
  'meta.editorTitle': 'IV4ever — Karteneditor',
  'meta.editorDescription': 'Erstelle eigene Hex-Karten und Szenarien für IV4ever. Gestalte Gelände, platziere Städte und Einheiten und spiele anschließend deine Welt.',
  'meta.previewAlt': 'Der IV4ever-Schriftzug neben einer illustrierten Hex-Karte mit Küsten, Bergen und Städten.',
  'meta.previewModes': 'Einzelspieler · Hotseat · Online',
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
