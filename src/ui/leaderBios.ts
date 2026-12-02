/**
 * Kurztexte und Bilder der Herrscher aus der englischen Wikipedia / Wikimedia Commons (nur freie Lizenzen).
 * Daten: leaderBios.json, erzeugt von scripts/fetch-leaders.mjs (`npm run leaders`, holt nur Fehlendes);
 * Bilder in public/leaders, Nachweise in docs/QUELLEN.md.
 */
import data from './leaderBios.json';

export interface LeaderImage {
  /** Pfad unter public/ (z. B. "leaders/hadrian.jpg"). */
  file: string;
  title: string;
  /** Beschreibungsseite auf Commons (Urheber, Lizenz). */
  source: string;
  artist: string;
  license: string;
  licenseUrl: string;
}

export interface LeaderBio {
  article: string;
  url: string;
  /** Englischer Kurztext (höchstens zwei Sätze). */
  text: string;
  shortened: boolean;
  textLicense: { name: string; url: string };
  image?: LeaderImage;
  /** Grund, warum es kein Bild gibt (z. B. keine freie Lizenz). */
  imageSkipped?: string;
}

const BIOS = data as Record<string, LeaderBio>;

/** Eintrag zu einem Herrschernamen (wie in rules/leaders.ts), sonst undefined. */
export function leaderBio(name: string): LeaderBio | undefined {
  return BIOS[name];
}

/** URL des Herrscherbilds oder undefined. */
export function leaderImageUrl(name: string): string | undefined {
  const img = BIOS[name]?.image;
  return img ? `${import.meta.env.BASE_URL}${img.file}` : undefined;
}
