# iv4ever – Aufgaben

Offene, konkrete Arbeitsschritte (je 1–2 h). Wird automatisch mit dem Second Brain synchronisiert
(`second-brain/Projekte/iv4ever.md`). Hintergrund und Grenzen stehen in `OPEN-ISSUES.md` (bis 02.12.2026 `OFFENE-PUNKTE.md`).
Diese Datei bleibt als einzige auf Deutsch (Abgleich mit dem Second Brain); das übrige Projekt ist seit 02.12.2026 englisch.

Format: `- [ ] Beschreibung`, optional `📅 YYYY-MM-DD`. Erledigt: `- [x] … ✅ YYYY-MM-DD`.
Text einer Aufgabe nach Möglichkeit nicht ändern – er dient dem Abgleich als Schlüssel.

## Offen

- [x] CI prüfen: Ist der Export/Import-Test seit dem Diagnose-Commit (`90ba250`) noch einmal fehlgeschlagen? Falls ja, die Ursache aus den Details beheben ✅ 2026-11-27
- [x] Übersetzung vorbereiten: Texte in `src/ui` erfassen und den i18n-Ansatz festlegen (Schlüssel/Dateien, Sprachwahl in ⚙) ✅ 2026-12-02
- [x] Rechtliche Prüfung: Einheiten-, Gebäude-, Wunder- und Technologienamen gegen die Liste „Rechtliches“ in der `CLAUDE.md` abgleichen ✅ 2026-11-27
- [x] Balancing: Warum schließen KIs untereinander kaum Bündnisse (Ø 0,5 je Partie)? Mit `npm run autoplay` prüfen und anpassen ✅ 2026-11-27
- [x] Doku: Abschnitt M10 in `docs/ROADMAP.md` korrigieren (die „Grenzen“ Wiedereinstieg und Online-Speichern sind inzwischen erledigt) ✅ 2026-11-27
- [x] Entscheiden: Beförderungssystem umbauen? (Ähnlichkeit zu einem bekannten Genre-Titel, siehe `OFFENE-PUNKTE.md` → Rechtliches) ✅ 2026-11-30
- [x] Regel entscheiden: Sollen Handelsrouten zwischen Völkern im Krieg ruhen? (Bisher bringen sie weiter Ertrag) ✅ 2026-11-27
- [ ] Flaky e2e: „Spielstand als Datei exportieren und wieder importieren“ schlug am 27.11. lokal einmal im Parallellauf fehl (56 Wiederholungen danach grün) – bei erneutem Auftreten die Diagnoseausgabe auswerten
- [ ] Veröffentlichung klären: Hosting für `dist/` und den Relay-Server (`docs/SERVER.md`), dazu die Domain
- [ ] Lizenz festlegen und `LICENSE` anlegen (Entscheidung des Projektinhabers, ganz zum Schluss)
- [ ] Spielserver im Docker-Container ausprobieren: `docker compose up -d --build`, Spiel anlegen, `docker compose restart`, weiterspielen
- [ ] Server-Spiel mit zwei Geräten über einige Tage spielen: Zugzeit 24 h, „Meine Spiele“, Sitz-Link auf dem zweiten Gerät
- [ ] Detailansicht im Server-Spiel prüfen: Rand des Erkundeten (keine Nähte), neu erkundete Felder erscheinen sauber
- [ ] Messen: Rundenauswertung und Sichten auf dem Server mit mehreren großen Spielen gleichzeitig (ggf. Worker-Threads je Spiel)
- [x] Balancing nach Arbeiter-Automatik: Projektsieg häufiger (6 Partien: 4 statt 2) – mit mehr Partien (`GAMES=12`, auch Archipel) prüfen und ggf. nachjustieren ✅ 2026-11-29
- [x] Startbildschirm und Spieleinrichtung: Volk wählen, Herrscher- und Volksname eintragen, Farbe wählen ✅ 2026-11-28
- [x] Völker: je zwei eigene Eigenschaften und eine Spezialeinheit (Vorschlag liegt vor, Freigabe abwarten), danach Balancing mit `npm run autoplay` ✅ 2026-11-28
- [x] Balancing Völker: mit mehr Partien (`GAMES=40`) prüfen – erste 12 Partien: Ägypter/Mongolen vorn (1,3× Ø Punkte), Perser/Japaner/Griechen hinten (0,7×); Kultursiege etwas häufiger (5 statt 3) ✅ 2026-11-29
- [x] Entscheiden: KI-Persönlichkeit von Chinesen und Griechen expansiver machen? (bei den Punkten dauerhaft hinten, siehe `BALANCING.md` Runde 5) ✅ 2026-11-29
- [ ] Ränge und Auszeichnungen im Spiel ausprobieren: Anzeige im Einheitenpanel, Stern auf der Karte, Wahl der Auszeichnung, Meldung beim Rangaufstieg
- [ ] Balancing Auszeichnungen: Gewaltmarsch zu häufig, Bollwerk nie (siehe `BALANCING.md` Runde 6) – Schwellen anpassen und mit `npm run autoplay` prüfen
- [x] Detailansicht „Satellit“ als Prototyp: umschaltbar unter ⚙ → Darstellung → Karte (Shader in `src/render/satellite.ts`) ✅ 2026-11-30
- [ ] Detailansicht im Spiel prüfen: Lesbarkeit von Gelände, Ressourcen und Einheiten, Bildrate auf einem langsamen Laptop
- [x] Wälder als Einzelbäume (Branch `forest-look`) im Spiel ansehen: Laub-/Nadelwald, Baumgrenze, Bildrate – entscheiden, ob mergen ✅ 2026-12-04
- [x] Detailansicht ausbauen: Hügel plastischer, Städte und Verbesserungen (Minen, Weiden) im Luftbild-Stil, Naht beim Umrunden der Welt im Rauschen beheben ✅ 2026-11-30
- [x] Bauliste: Einheiten mit fehlender Ressource ausgegraut anzeigen, mit Hinweis (Vorkommen, Verbesserung, Anbindung) ✅ 2026-11-30
- [x] Detailansicht: Häuser-Symbole der Städte über der Siedlungsfläche behalten oder durch ein dezenteres Stadtzeichen ersetzen? ✅ 2026-11-30
- [x] Detailansicht: Städte als Luftbild-Siedlung, Ausdehnung nach Größe, Aussehen je Zeitalter (Antike bis Robotikzeitalter) ✅ 2026-11-30
- [x] Entscheiden: eigene Technologie für das Robotikzeitalter? (beginnt bisher mit „Computer“) ✅ 2026-12-04
- [x] Gelände: Säulen und Seitenwände abgeschafft – Detailansicht als durchgehende Landschaft mit echten Bergen und Hügeln, einfache Ansicht flach mit größeren Berg- und Hügelsymbolen ✅ 2026-11-30
- [x] Detailansicht: weiche Küstenlinie aus dem Höhenfeld (Strand an flachen Ufern, Felsküste an Hügeln, Klippen an Bergen), Wassertiefe; Land gibt höchstens ein Viertel ans Meer ab ✅ 2026-12-01
- [x ] Entscheiden: Linksklick auf ein Feld mit eigenen Einheiten/eigener Stadt bei ausgewählter Einheit – ziehen oder auswählen? (Vorschlag: ziehen, wenn in dieser Runde erreichbar, mit Hinweis am Mauszeiger) ✅ 2026-12-02
- [x] Absturzprotokoll: Hänger und Fehler im Dev-Server nach `logs/ABSTURZ.md` schreiben (mit Spur und Spielstand) ✅ 2026-12-01
- [x] Hänger nach etwa 58 Runden: beim nächsten Auftreten `logs/ABSTURZ.md` auswerten und beheben ✅ 2026-12-01
  (Ursache laut Absturzlog vom zweiten Rechner: Kampfvorschau mit einer Einheit ohne Kampfkraft über einem Gegner → Stärkeverhältnis 0, Gegenschlag ∞ → Endlosschleife in `detLn`. Behoben in detmath/combat/main, Regressionstests)
- [x] Völker: Franzosen, Deutsche, Engländer, Spanier, Portugiesen mit Eigenschaften, Spezialeinheit und Städten; 18 Spielerfarben; Balancing ✅ 2026-12-01
- [x] Erkunden: Ziel nach Zugkosten (nicht Feldzahl) und nach jedem Schritt neu prüfen ✅ 2026-12-01
- [ ] Flaky e2e: „Klick auf ein erreichbares Feld bewegt die ausgewählte Einheit“ schlug am 01.12. einmal im Gesamtlauf fehl (danach 3× grün)
- [x] Wache halten (Shift+F): wie Befestigen, wacht bei neu gesichteten Gegnern auf ✅ 2026-12-01
- [x] Kartenerzeugung: Gebirgsketten durch Plattentektonik, Flüsse nur bergab ✅ 2026-12-01
- [x] Projekt komplett auf Englisch umstellen (UI, Spieldaten, Meldungen, Kommentare, Tests, Doku) ✅ 2026-12-02
- [x] Branch `english` im Spiel durchklicken und nach `main` mergen ✅ 2026-12-04
- [x] Arbeiter-Automatik: Straßen zuerst zu großen/strategisch wichtigen Städten, strategische Ressourcen vorrangig, jedes Straßenprojekt nur ein Arbeiter ✅ 2026-12-02
- [x] Entdecken: nur erreichbare Unbekannte als Ziel (Land/Wasser je Einheit), feindliches Gebiet ausgenommen ✅ 2026-12-02
- [ ] Arbeiter-Prioritäten in einem großen Reich im Spiel prüfen (ggf. `npm run autoplay` auf Balancing-Folgen)
- [x] Arbeiter-Automatik: Straßen auch zu Städten, die nur über Fluss/Küste im Handelsnetz hängen; Verbindungsstraßen deutlich höher bewertet als Farmen/Minen ✅ 2026-12-03
- [x] Einheiten/Gebäude mit Gold kaufen (ab Währung, 2 Gold je fehlendem Produktionspunkt, fertig zum nächsten Rundenwechsel; KI kauft mit) ✅ 2026-12-03
- [ ] Kaufen im Spiel ansehen: Preis/Balancing (KI kauft ca. 0,4× pro Runde und Zivilisation), ggf. Rabatt mit Händlerherrschaft
- [ ] Englische Namen (Einheiten, Gebäude, Technologien) vor einer Veröffentlichung nochmals gegen „Legal“ in der `CLAUDE.md` prüfen
- [x] Neues Spiel: Ressourcen-Menge als Auswahl (wenig/normal/viel), „Seed“ heißt jetzt „Map number“ mit 🎲-Knopf, leeres Feld = zufällige Karte ✅ 2026-12-02
- [x] Einheiten-Badges: Einheitenfeld zeigt dasselbe Badge wie die Karte; Symbol und Stadtgröße hell auf dunklen, dunkel auf hellen Spielerfarben (WCAG-Kontrast ≥ 4,5:1, Blau leicht aufgehellt) ✅ 2026-12-02
- [x] Abschiedsdialog: besiegter Herrscher verabschiedet sich, wenn sein Volk ausscheidet (Branch `leader-farewell`) ✅ 2026-12-02
- [x] Abschiedsdialog im Spiel ansehen und Branch `leader-farewell` nach `main` mergen ✅ 2026-12-04
- [x] Grafik-Qualitätsstufen für die Detailansicht (niedrig/mittel/hoch/automatisch) und schönere Karte auf „hoch“ (Licht, Wasser, Waldschatten), Branch `graphics-quality` ✅ 2026-12-02
- [x] Qualitätsstufen auf einem älteren Laptop prüfen: wählt „automatisch“ eine flüssige Stufe? Branch `graphics-quality` danach nach `main` mergen ✅ 2026-12-04
- [x] Steuerung: Linksklick wählt nur aus, Rechtsklick (oder M, langes Drücken) bewegt/greift an ✅ 2026-12-02
- [x] Ausgewählte Einheit liegt über dem Stadtnamen statt dahinter (Branch `selected-unit-on-top`) ✅ 2026-12-04
- [x] Stammesdörfer: einmalige Belohnung beim Betreten (Gold, Karte der Umgebung, Einheit, Technologie, Siedler) oder feindliche Plünderer; KI-Späher steuern sie an ✅ 2026-12-03
- [ ] Stammesdörfer im Spiel ansehen (Grafik in beiden Kartenansichten, Meldungen, Balancing der Gewichte)
- [x] Stadtstaaten (optional, Anzahl wählbar): Einfluss durch Goldgeschenke und Aufträge, Freund/Verbündeter mit Bonus je Art, Krieg und Eroberung, KI umwirbt sie ✅ 2026-12-03
- [ ] Stadtstaaten (Branch `city-states`) im Spiel ansehen: Platzierung, Diplomatie-Karten, Aufträge, Boni – danach nach `main` mergen
- [ ] Balancing Stadtstaaten: KI-Geschenke, Bonushöhe und Einflussverfall mit `CITYSTATES=6 npm run autoplay` prüfen
- [ ] Stadtstaaten in einem Online-Spiel prüfen (Auswahl in der Lobby, Geschenke, Krieg/Frieden)
- [x] Robotikzeitalter: Technologien Künstliche Intelligenz, Drohnen, Soziale Medien, Gentechnik, Autonome Waffen mit Rechenzentrum, Drohne, Medienzentrum, Genlabor und Kampfroboter (Branch `robotics-techs`) ✅ 2026-12-04
- [ ] Robotikzeitalter im Spiel ansehen (Drohne und Kampfroboter in beiden Figurenstilen, Technologiebaum, Bilder) und Branch `robotics-techs` nach `main` mergen
- [ ] Balancing Robotikzeitalter mit `npm run autoplay` prüfen: Drohnen-Einsatz der KI, Stärke des Kampfroboters, Wert von Rechenzentrum und Genlabor
- [ ] Qualitätsstufen auf einem älteren Laptop prüfen: wählt „automatisch“ eine flüssige Stufe?
- [x] Plündern: Kampfeinheiten zerstören auf fremdem Gebiet Erschließungen, danach Straßen (+20/+5 Gold, heilt, kostet den Restzug; im Frieden Kriegserklärung mit Rückfrage); KI und Barbaren plündern auch (Branch `pillage`) ✅ 2026-12-04
- [ ] Plündern im Spiel ansehen (Button/Shift+P, Kriegsabfrage, Meldungen, Kartenaktualisierung) und Branch `pillage` nach `main` mergen
- [ ] Balancing Plündern mit `npm run autoplay` prüfen: plündert die KI zu viel oder zu wenig?
- [x] Verhandlungstisch in der Diplomatie: Gold, Gold pro Runde (10/20/30 Runden), Technologien und Städte auf beiden Seiten; Friedensbedingungen, Forderungen und Ultimaten; Gegenvorschläge von KI und Spieler; Vertragsbruch bei Zahlungsausfall oder Kriegserklärung (Branch `negotiation`) ✅ 2026-12-04
- [x] Verhandlungstisch im Spiel ansehen (Gegenvorschlag der KI, Verhandeln aus der Meldung, Ultimatum, Städteübergabe) und Branch `negotiation` nach `main` mergen ✅ 2026-12-04
- [ ] Balancing Verhandlungen mit `npm run autoplay` prüfen: Friedenspreis, Städteforderungen, Tribut-Häufigkeit
- [ ] Verhandlungen in einem Online-Spiel zwischen zwei Menschen prüfen (Gegenvorschlag hin und zurück)
- [x] Veraltete Einheiten: nicht mehr baubar, sobald ein Nachfolger ihrer Linie baubar ist (Technologie + Ressource); Aufrüsten für 2 × Kostendifferenz in Gold in eigener Stadt mit Kaserne (Schiffe: Hafen), Taste U; KI baut Kasernen und rüstet auf (Branch `unit-upgrades`) ✅ 2026-12-04
- [ ] Aufrüsten im Spiel ansehen (Knopf/U, Bauliste ohne veraltete Einheiten, Umstellung der Bauschlange) und Branch `unit-upgrades` nach `main` mergen
- [ ] KI: veraltete Einheiten im Feld zum Aufrüsten in eine Stadt mit Kaserne schicken (bisher rüstet sie nur auf, was dort schon steht)
- [x] KI greift an: Besatzungen und Feldeinheiten schlagen bei guten Chancen gegen Gegner in Reichweite zu (auch Barbaren), friedliche Herrscher starten im Krieg eine Gegenoffensive (Branch `ai-military`) ✅ 2026-12-04
- [ ] KI-Angriffe im Spiel prüfen: Krieg gegen eine KI erklären – greift sie deine Einheiten und Städte an? Werden Barbaren rund um KI-Städte vertrieben?
