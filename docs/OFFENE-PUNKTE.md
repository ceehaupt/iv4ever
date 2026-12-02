# iv4ever – Offene Punkte und Grenzen

Stand: 29.11.2026, nach M10 und dem Ausbau danach (Völker, Startbildschirm, Arbeiter-Automatik, siehe `docs/ROADMAP.md`).
176 Tests grün (1 übersprungen), Build fehlerfrei. Erststart ≈ 170 KB gzip JavaScript (Haupt-Bundle samt vorgeladenem
Canvas-Renderer und HUD); der WebGPU-Renderer wird nur bei Bedarf nachgeladen.

Kennzeichnung: **[Erledigt]** = umgesetzt · **[Fehler]** = Verhalten ist falsch bzw. blockiert das Spiel · **[Grenze]** = bewusst nicht umgesetzt ·
**[Lücke]** = fehlt noch, wäre sinnvoll · **[Doku]** = Dokumentation veraltet.

## Online-Mehrspieler

- **[Erledigt] Spielserver statt Lockstep (M11):** Der Server berechnet das Spiel, jeder Browser bekommt nur seine Sicht –
  Nebel auslesen ist nicht mehr möglich (bisherige [Grenze]). Ein Server führt viele Spiele, persistent über Neustarts.
- **[Erledigt] Spiele über Tage:** Abwesende behalten ihren Platz, „Meine Spiele“, Zugzeiten bis 3 Tage, Sitz-Link für andere Geräte.
- **[Erledigt] Versionsprüfung** (Protokoll + Paketversion + Git-Stand); alte Tabs werden zum Neuladen aufgefordert.
- **[Erledigt] Server abgesichert:** Prüfung aller Befehle (Fuzz-Test), Größen- und Ratenlimits, Limits für neue Spiele je IP,
  Sitzschlüssel nur als Hash gespeichert; TLS über Reverse-Proxy (`docs/SERVER.md`).
- **[Erledigt]** Bis zu 8 Menschen online (je nach Kartengröße), Chat im Spiel, Lobby mit Volk und Farbe je Sitz.
- **[Grenze] Keine Konten:** Wer Browserdaten löscht und den Sitz-Link nicht aufbewahrt hat, kommt nicht mehr an seinen Platz
  (der Ersteller kann ihn der KI übergeben).
- **[Grenze] Restinformationen:** Fortlaufende Einheiten-/Stadtnummern verraten ungefähre Gesamtzahlen; Farben unbekannter
  Völker, der Zeitpunkt fremder Züge und die Fracht fremder Schiffe in Sicht sind erkennbar.
- **[Grenze]** Keine Benachrichtigung außerhalb der Seite (E-Mail/Push), wenn man am Zug ist.
- **[Grenze]** Einen lokalen Spielstand online fortsetzen geht nicht mehr (früher lud der Gastgeber ihn im neuen Raum).

## Computerspieler (KI)

- **[Erledigt] Seefahrt der KI** (`src/sim/aiNaval.ts`): Siedler ohne Platz an Land fahren mit Begleitschutz auf andere Inseln, kriegerische KIs landen Truppen bei Gegnern in Übersee, Kriegsschiffe versenken feindliche Schiffe und werden bei Bedrohung gebaut. Getestet in `aiNaval.test.ts`.
- **[Erledigt] Handelsrouten der KI:** Sie baut Händler, solange Routenplätze frei sind, und wählt die lohnendste erreichbare Stadt (Entfernung, Ausland).
- **[Erledigt]** Projektsieg: Forschungs-KIs steuern die Raumfahrt an und bauen die Teile in der produktivsten Stadt; Völker kurz vor einem Sieg werden gemeinsam bekämpft.
- **[Erledigt]** Schwierigkeitsgrad wirkt auch auf das Verhalten (Siegchance, Armeegröße, Kriegsbeginn; `AI_TACTICS`).
- **[Erledigt]** Koordinierte Feldzüge: Sammeln in der Stadt nahe dem Ziel, geschlossener Vormarsch, Fern- und Belagerungseinheiten zuerst.
- **[Erledigt]** Leistungsbudget gemessen und per Test abgesichert (`perf.test.ts`): Riesig, 8 Völker, 220 Runden – Karte 38 ms, KI-Runde Ø 20 ms, max. 83 ms.

## Spielinhalt und Balancing

- **[Erledigt] Balancing:** automatische Testpartien (`npm run autoplay`), erste Runde ausgewertet und angepasst (Kultursieg 2400, Projekt teurer, Händlerregel) – siehe `docs/BALANCING.md`.
- **[Erledigt]** Luftfahrt: Jagdflugzeug, Bomber, Flugabwehr, Flugzeugträger (Einsätze, Abfangen, Verlegen; KI nutzt sie).
- **[Grenze]** Keine Atom- oder Spionageeinheiten.
- **[Erledigt]** Religion: Glaube, Gründung mit Lehre, Ausbreitung durch Druck, Missionare, Staatsreligion in der Diplomatie.
- **[Grenze]** Kein Stadtstaaten-System, kein Weltkongress bzw. keine diplomatische Abstimmung.
- **[Erledigt]** Bündnisse (Verteidigung, gemeinsame Sicht) und Forderungen/Tribut. KIs schlossen untereinander kaum Bündnisse (Ø 0,5 je Partie), weil das Gedächtnis zwischen KIs nur negativ wurde und nie verblasste; seit 27.11.2026 verblasst es (−1 je 10 Runden) und KIs öffnen Grenzen ab Haltung +2 → Ø 1,8 Bündnisse / 2,0 offene Grenzen am Ende (8 Partien, standard).
- **[Erledigt]** Umwelt: Verschmutzung durch Industrie und Großstädte, Säubern, Recyclinghof (Ökologie), Klimawandel.
- **[Erledigt]** Karteneditor mit Szenario-Dateien (Gelände, Ressourcen, Flüsse, Startfelder; Rückgängig; direkt spielen).
- **[Erledigt]** 12 historische Völker mit je zwei Eigenschaften, Spezialeinheit und Städtenamen; Startbildschirm mit Spieleinrichtung (Volk, Namen, Farbe).
- **[Erledigt]** Arbeiter-Automatik (Umschalt+A, dieselbe Logik nutzt die KI) und Erkunden (E) für alle Einheiten.
- **[Erledigt]** Krieg zerstört Handelsrouten zwischen den Kriegsparteien (Regelentscheidung 27.11.2026).
- **[Erledigt 29.11.2026] Balancing Völker:** 120 Partien ausgewertet, Gelehrt/Siedlervolk/Terrassenbauer/Armbrustschütze angepasst
  (`docs/BALANCING.md`, Runde 5). Spanne ≈ 0,7–1,35 × Ø Punkte, überwiegend Startplatz und KI-Persönlichkeit.
  Griechen expansiver (0,75); Chinesen bleiben bei den Punkten hinten, gewinnen aber überdurchschnittlich oft (Großprojekt).
- **[Erledigt 29.11.2026] Übersee-Siedlung:** Die KI vergleicht Bauplätze daheim mit denen in Übersee und fährt hinüber, wenn daheim
  nur noch Lücken bleiben → Archipel Ø 1,8 Städte in Übersee (vorher 0,3). Auf Kontinenten bleibt es selten, weil dort meist Land frei ist.
- **[Grenze]** In reinen KI-Partien gibt es keinen Eroberungs- oder Vorherrschaftssieg (es siegen Kultur und Projekt).
- **[Grenze]** Szenarien legen nur Karte und Startfelder fest (keine vorgegebenen Städte, Einheiten, Technologien oder Ereignisse) und sind online nicht verfügbar. Der Editor braucht eine Maus (Malen per Tastatur fehlt).

## Präsentation und Bedienung

- **[Grenze]** Grafik ist bewusst prozedural (Canvas-Pfade, keine Bilddateien/Modelle), Gelände ohne Animation. Einheiten wahlweise als Plakette oder als eigene Pixelfigur (⚙ → Darstellung; Raster im Code, `src/render/pixelSprites.ts`), Figuren noch ohne Lauf-/Kampfanimation.
- **[Erledigt]** Tastenbelegung frei änderbar (⚙ → Tastenbelegung), auch für die Kamera; Konflikt D (Diplomatie/Kamera) gelöst: Diplomatie jetzt `K`.
- **[Lücke]** Keine Übersetzung – UI nur Deutsch. Bestandsaufnahme und Optionen in `docs/I18N.md`; Entscheidung über den Ansatz steht aus.
- **[Erledigt]** Einstellung „Runde automatisch beenden“; automatische Züge werden nacheinander gezeigt.
- **[Erledigt]** Touch: langes Drücken wirkt wie Rechtsklick; dazu der Bewegen-Knopf im Einheitenpanel.
- **[Erledigt]** Kartencursor (`C`): Pfeiltasten wandern über die Karte, Screenreader sagen jedes Feld an (Gelände, Stadt, Besitzer, Ressource, Einheiten, Erträge); Enter wählt bzw. schickt Einheiten.
- **[Erledigt]** Debug-Taste `X` nur noch auf dem Dev-Server und nie online.

## Technik und Tests

- **[Erledigt] Oberflächentests:** Playwright-Tests für Spielstart, Stadtgründung, Rundenwechsel, Speichern/Laden, Handbuch und ein Online-Spiel mit zwei Browsern (inkl. Abgang). Relay-Server mit echten WebSocket-Clients getestet (`src/net/relay.test.ts`).
- **[Erledigt]** Determinismus über Browser: dieselbe 80-Runden-KI-Partie liefert in Node, Chromium, Firefox und WebKit identische Prüfsummen (`e2e/determinism.spec.ts`).
- **[Erledigt]** CI per GitHub Action: Unit-Tests, Build und alle Playwright-Tests bei jedem Push.
- **[Erledigt]** Speicherstände als Datei exportieren und importieren (auch für andere Geräte).
- **[Erledigt 29.11.2026]** `fromSaveData` berechnet die Sicht selbst neu (vorher nur der Worker) – geladene Stände laufen jetzt auch in Tests identisch weiter.
- **[Grenze]** Speicher-Migration nur vorwärts; ein Spielstand aus einer neueren Version wird jetzt mit klarer Meldung abgelehnt.

## Dokumentation

- **[Erledigt]** `docs/REGELN.md` auf aktuellem Stand (Völker, Arbeiter-Automatik, Erkunden, Handelsrouten im Krieg); Tabellen stehen in `docs/REGELN-DATEN.md`, erzeugt aus dem Code (`npm run docs`, per Test abgesichert).
- **[Erledigt]** `CLAUDE.md` beschreibt Mehrspieler und die erzeugte Datendoku.

## Rechtliches

- **[Erledigt 27.11.2026]** Namensabgleich gegen die Regeln in `CLAUDE.md` (Abschnitt „Rechtliches“, keine Rechtsberatung):
  - Einheiten, Gebäude, Technologien, Ressourcen, Verbesserungen: allgemeine historische bzw. beschreibende Begriffe – unkritisch.
  - Weltwunder (Ewige Flamme, Terrassengärten, Himmelswarte, Großes Amphitheater, Hafen der Händler, Wall der Ahnen,
    Akademie der Weisen, Weltausstellung, Leuchtfeuer des Wissens) und Großprojekt-Teile: eigene Namen, keine
    Personennamen, keine Übernahme bekannter Wunderlisten.
  - Leitbilder, Religionen: frei erfunden.
  - **[28.11.2026, Wunsch des Projektinhabers]** Völker sind jetzt historisch (Römer, Griechen …) mit historischen Herrschern
    und Städtenamen. Historische Namen sind frei; bewusst nicht die naheliegendsten Herrscher gewählt, die man aus
    bekannten Genre-Titeln kennt (z. B. Itzcóatl statt Moctezuma). Eigenschaften, Spezialeinheiten und ihre Werte sind
    eigene Entwürfe – bei der Liste der Völker und Spezialeinheiten bleiben Ähnlichkeiten, weil die Geschichte sie vorgibt.
  - **[01.12.2026, Wunsch des Projektinhabers]** Dazu Franzosen (Heinrich IV.), Deutsche (Otto I.), Engländer (Alfred der Große),
    Spanier (Karl V.), Portugiesen (Manuel I.). Bewusst nicht die aus bekannten Genre-Titeln vertrauten Herrscher (Napoleon,
    Jeanne d'Arc, Bismarck, Friedrich, Barbarossa, Elisabeth, Victoria, Isabella, Philipp II., João III.) und nicht deren
    Spezialeinheiten (Musketier, Landsknecht, Langbogen, Rotrock, Konquistador, Tercio, Nau). Eigene Spezialeinheiten:
    Gendarm, Arkebusier, Ostindienfahrer, Almogávar, Bandeirante.
  - Technologiebaum: eigene Struktur und eigene Kostenformel; Ähnlichkeiten nur dort, wo die Geschichte sie vorgibt
    (Bronze → Eisen, Schießpulver → Musketen).
  - **[30.11.2026, entschieden: Variante C]** Der frühere Beförderungsbaum (Kampferprobt I–III, Sturmtrupp, Stadtwache …)
    ähnelte in der Zusammenstellung dem eines bekannten Genre-Titels. Ersetzt durch ein eigenes System: automatische Ränge
    (Veteran/Elite/Legende) und Auszeichnungen, die durch Taten verdient werden statt aus einem Baum gewählt
    (`docs/REGELN.md` → Erfahrung, Ränge und Auszeichnungen). Vor einer Veröffentlichung ggf. trotzdem juristisch prüfen lassen.
- **[Offen]** Lizenz für das Projekt ist noch nicht festgelegt (keine `LICENSE`-Datei).
