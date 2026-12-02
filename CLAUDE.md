# iv4ever

Rundenbasiertes 4X-Strategiespiel im Browser (Hexfelder, 2.5D) gegen KI, im Hotseat oder online über den Spielserver.
Plan und Meilensteine: `docs/ROADMAP.md`, offene Punkte: `docs/OFFENE-PUNKTE.md`, konkrete nächste Schritte: `docs/AUFGABEN.md` (Checkboxen, wird mit dem Second Brain synchronisiert), Spielregeln: `docs/REGELN.md` (bei Regeländerungen mitpflegen).
`docs/REGELN-DATEN.md` wird aus den Regeltabellen erzeugt (`npm run docs`); ein Test schlägt fehl, wenn sie veraltet ist.
UI-Sprache Deutsch, Code-Bezeichner Englisch, Kommentare Deutsch.

## Rechtliches (verbindlich)

Genre-Mechaniken sind erlaubt, ein Nachbau eines bestehenden Spiels nicht. Daher **nicht** übernehmen:
Spielnamen, Herrscher/Persönlichkeiten, Technologiebaum-Struktur und Zahlenwerte im Detail, Zitate,
Enzyklopädie-Texte, Grafiken, UI-Layout/-Look, Musik, Sounds, Szenarien. Historische Begriffe
(Bronzeverarbeitung, Speerkämpfer, Pyramiden …) sind frei. Balancing und Inhalte entwerfen wir selbst.

## Architektur

- `src/sim/` – Spiellogik, rein und deterministisch, kein DOM/Pixi, kein `Math.random()` (nur `Rng`). Läuft im Worker und auf dem Spielserver (Node).
  Auch plattformgleich (Absturzberichte/Testpartien nachstellbar): kein `Math.pow/exp/log/hypot/sin/cos` in der Simulation – `sim/detmath.ts` bzw. `Math.sqrt` verwenden.
- `src/sim/ai.ts` – KI; `diplomacy.ts`, `victory.ts`, `events.ts`, `naval.ts`; `rules/doctrines.ts`, `rules/leaders.ts`.
- `src/host/` – gemeinsam für Worker und Server: `view.ts` (Sicht je Spieler: Nebel, Erinnerung, Ereignisfilter), `session.ts` (Rundenablauf mehrerer Menschen).
- `server/` – Spielserver (Node, `npm run server`, Docker): rechnet Online-Spiele selbst, viele Spiele, Speicherung in `DATA_DIR`;
  `room.ts` (ein Spiel), `registry.ts` (alle Spiele), `store.ts` (Ablage), `validate.ts` (jede Eingabe prüfen!). Doku: `docs/SERVER.md`.
- `src/net/` – Browser-Seite: `backend.ts` (Gastgeber lokal/Server), `identity.ts` (Sitzschlüssel), `viewDelta.ts`, `wire.ts`.
- `src/sim/rules/` – Spieldaten (Gelände, Ressourcen, Einheiten, Gebäude, Technologien, Leitbilder …) als Tabellen; `catalog.ts` macht daraus die Tabellen für Handbuch und `REGELN-DATEN.md`.
- `src/sim/gen/` – Weltgenerierung: Plattentektonik (`tectonics.ts`, Gebirgsketten), Flüsse (nur bergab), Ressourcen, Startpositionen; Einstieg `src/sim/mapgen.ts`.
- Welt ist ost-west umlaufend: Nachbarn/Distanzen immer über `src/sim/hex.ts` (`tileAt`, `neighborOf`, `tileDistance`), nie selbst `c ± 1` rechnen.
- Flüsse liegen auf Kanten; Abfrage nur über `hasRiver`/`touchesRiver` (`src/sim/map.ts`).
- `src/sim/city.ts` – Städte: Gründung, Feldbesitz, Bewirtschaftung, Wachstum, Produktion, Stimmung/Versorgung.
- `src/sim/work.ts` – Arbeiteraufträge (Prüfung/Anwendung, auch von der UI genutzt); `rules/techs.ts`, `rules/improvements.ts`, `rules/buildings.ts` (Indizes nur hinten anhängen – stehen in Speicherständen).
- `src/sim/combat.ts` – Kampfformel (rein, auch für die Vorhersage in der UI); `war.ts` – Angriff, Eroberung, Heilung; `barbarians.ts` – Plünderer.
- `src/sim/game.ts` – Spielzustand, Befehle, Rundenwechsel, Wirtschaft, Forschung; `path.ts` (A*), `vision.ts` (Sichtlinie), `memory.ts` (zuletzt Gesehenes im Nebel), `save.ts` (versioniertes Speicherformat – bei Änderungen `SAVE_VERSION` erhöhen; der Server lädt alte Stände).
- `src/worker/` – Worker-Einstieg, hält den Spielzustand; `storage.ts` = IndexedDB.
- Der Hauptthread bekommt nur `GameView` (Sicht des Menschen, Nebel!) – nie den vollen Zustand, nur erkundete Kartenfelder, keinen Weltseed.
- `src/protocol.ts` – einzige Schnittstelle Worker/Server ↔ Hauptthread (FromWorker, ClientMsg/ServerMsg).
- Ereignistexte je Empfänger erzeugen („Du“ nur für den angesprochenen Menschen).
- `src/render/` – PixiJS-Renderer. Projektion/Konstanten in `projection.ts`; Zeichenreihenfolge zeilenweise hinten → vorn.
  Zwei Kartenansichten (⚙ → Darstellung): einfach (`mapView.ts`, Graphics, flache Ebene) und detailliert (`satellite.ts`, eigener
  WebGL-Shader, prozedural, keine Texturdateien) auf einem durchgehenden Höhenfeld (`heightfield.ts`). Höhen nie selbst rechnen:
  `liftOf`, `groundHeight`, `tileOutline`, `groundLine`, `pickTile` aus `projection.ts` gelten für beide Ansichten.
  In der Detailansicht wachsen Städte mit ihrer Größe und ändern ihr Aussehen mit dem Zeitalter des Besitzers (`rules/eras.ts`).
- `src/ui/` – DOM-UI (HUD, Minimap).
- `editor.html` + `src/editor/` – Karteneditor (eigene Seite, nutzt den Renderer); Szenario-Format in `src/sim/scenario.ts`.
- `.storybook/` + `src/stories/` – Storybook (`@storybook/html-vite`) zum Ausprobieren von UI-Bausteinen. DOM-Panels: Markup
  per `fromIndex('citypanel', …)` aus `index.html`, dann `stage()` (Panels holen ihr Element im Konstruktor per ID).
  Pixi: `pixiStage()` bettet den echten `GameRenderer` mit erzeugter Karte ein. Beispieldaten in `src/stories/fixtures.ts`.

## Absturzprotokoll

- Im Dev-Server (`npm run dev`) zeichnet das Spiel Hänger und Fehler auf: `src/diag/` (Spur im Hauptthread),
  `src/worker/watchdog.ts` (Wachhund im Worker), `vite.config.ts` → `diagPlugin` schreibt nach `logs/ABSTURZ.md`
  (nicht im Git), Spielstand je Bericht daneben als `logs/absturz-*.iv4save`.
- Auf „schau ins Absturzlog“: `logs/ABSTURZ.md` lesen (neueste Einträge unten). Der Schritt mit
  „◀ begonnen, nicht beendet“ ist meist die Ursache; den Spielstand laden, nachstellen, beheben, Test dazu.
- Neue aufwendige Arbeiten im Hauptthread mit `track('Name', () => …)` aus `src/diag/diag.ts` umklammern.

## Performance-Regeln

- Rendern nur, wenn `dirty`. Keine Pro-Frame-Allokationen in heißen Pfaden.
- Statische Geometrie einmal bauen (`GraphicsContext`), bei Umrundung als Instanzen teilen; Culling pro Kartenzeile und Instanz. Dynamisches (Einheiten, Markierungen) in eigenen Ebenen.
- Karte/Zustand als typisierte Arrays; Übertragung per Transferable.

## Befehle

Node über nvm (`.nvmrc` = 26):

```bash
npm run dev        # Dev-Server
npm run build      # Typecheck + Produktionsbuild
npm test           # Vitest (Simulation, Spielserver)
npm run server     # Spielserver bauen und starten (Port 8787, Seite aus dist/ + WebSocket /ws)
npm run docs       # docs/REGELN-DATEN.md neu erzeugen
npm run storybook  # Storybook auf http://localhost:6006 (UI-Bausteine einzeln ausprobieren)
```
