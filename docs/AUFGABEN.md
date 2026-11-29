# iv4ever – Aufgaben

Offene, konkrete Arbeitsschritte (je 1–2 h). Wird automatisch mit dem Second Brain synchronisiert
(`second-brain/Projekte/iv4ever.md`). Hintergrund und Grenzen stehen in `OFFENE-PUNKTE.md`.

Format: `- [ ] Beschreibung`, optional `📅 YYYY-MM-DD`. Erledigt: `- [x] … ✅ YYYY-MM-DD`.
Text einer Aufgabe nach Möglichkeit nicht ändern – er dient dem Abgleich als Schlüssel.

## Offen

- [x] CI prüfen: Ist der Export/Import-Test seit dem Diagnose-Commit (`90ba250`) noch einmal fehlgeschlagen? Falls ja, die Ursache aus den Details beheben ✅ 2026-11-27
- [ ] Übersetzung vorbereiten: Texte in `src/ui` erfassen und den i18n-Ansatz festlegen (Schlüssel/Dateien, Sprachwahl in ⚙)
- [x] Rechtliche Prüfung: Einheiten-, Gebäude-, Wunder- und Technologienamen gegen die Liste „Rechtliches“ in der `CLAUDE.md` abgleichen ✅ 2026-11-27
- [x] Balancing: Warum schließen KIs untereinander kaum Bündnisse (Ø 0,5 je Partie)? Mit `npm run autoplay` prüfen und anpassen ✅ 2026-11-27
- [x] Doku: Abschnitt M10 in `docs/ROADMAP.md` korrigieren (die „Grenzen“ Wiedereinstieg und Online-Speichern sind inzwischen erledigt) ✅ 2026-11-27
- [ ] Entscheiden: Beförderungssystem umbauen? (Ähnlichkeit zu einem bekannten Genre-Titel, siehe `OFFENE-PUNKTE.md` → Rechtliches)
- [x] Regel entscheiden: Sollen Handelsrouten zwischen Völkern im Krieg ruhen? (Bisher bringen sie weiter Ertrag) ✅ 2026-11-27
- [ ] Flaky e2e: „Spielstand als Datei exportieren und wieder importieren“ schlug am 27.11. lokal einmal im Parallellauf fehl (56 Wiederholungen danach grün) – bei erneutem Auftreten die Diagnoseausgabe auswerten
- [ ] Veröffentlichung klären: Hosting für `dist/` und den Relay-Server (`docs/SERVER.md`), dazu die Domain
- [ ] Lizenz festlegen und `LICENSE` anlegen (Entscheidung des Projektinhabers, ganz zum Schluss)
- [x] Balancing nach Arbeiter-Automatik: Projektsieg häufiger (6 Partien: 4 statt 2) – mit mehr Partien (`GAMES=12`, auch Archipel) prüfen und ggf. nachjustieren ✅ 2026-11-29
- [x] Startbildschirm und Spieleinrichtung: Volk wählen, Herrscher- und Volksname eintragen, Farbe wählen ✅ 2026-11-28
- [x] Völker: je zwei eigene Eigenschaften und eine Spezialeinheit (Vorschlag liegt vor, Freigabe abwarten), danach Balancing mit `npm run autoplay` ✅ 2026-11-28
- [x] Balancing Völker: mit mehr Partien (`GAMES=40`) prüfen – erste 12 Partien: Ägypter/Mongolen vorn (1,3× Ø Punkte), Perser/Japaner/Griechen hinten (0,7×); Kultursiege etwas häufiger (5 statt 3) ✅ 2026-11-29
- [x] Entscheiden: KI-Persönlichkeit von Chinesen und Griechen expansiver machen? (bei den Punkten dauerhaft hinten, siehe `BALANCING.md` Runde 5) ✅ 2026-11-29
