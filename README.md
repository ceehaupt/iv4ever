# iv4ever

Rundenbasiertes 4X-Strategiespiel im Browser – Hexfelder, 2.5D-Ansicht, WebGL.

## Start

```bash
nvm use            # Node 26
npm install
npm run dev        # http://localhost:5173
```

## Steuerung

| Eingabe | Wirkung |
|---|---|
| Ziehen, WASD, Pfeiltasten | Karte bewegen |
| Mausrad, Trackpad-Pinch, `+` / `−` | Zoomen |
| Klick | Einheit, Stadt bzw. Feld wählen (erneuter Klick wechselt im Stapel) |
| Klick auf Feld bei offener Stadt | Feld fest bewirtschaften / freigeben |
| Rechtsklick oder `M` + Klick | Ausgewählte Einheit zum Feld schicken bzw. Gegner angreifen (Vorschau zeigt Runden bzw. Siegchance) |
| `Leertaste` | Einheit überspringt diese Runde |
| `F` | Befestigen / Schlafen bzw. Aufwecken |
| `B` | Stadt gründen (Siedler) |
| `L` | Landeinheiten auf das ausgewählte Schiff laden |
| Rechtsklick mit Flugzeug | Feindliches Ziel im Einsatzradius: Luftangriff · eigene Stadt/Träger: verlegen |
| `Tab` | Nächste Einheit, die einen Befehl braucht |
| `T` | Technologien (Forschungsziel wählen) |
| `K` | Diplomatie, Handel und Siegfortschritt (vorher `D`, kollidierte mit der Kamera) |
| `P` | Leitbilder (Politik) |
| `F1` / `?` | Handbuch |
| `R` (Händler) | Handelsroute errichten |
| `Enter` | Runde beenden |
| `Entf` | Einheit auflösen |
| `H` | Zur ausgewählten Einheit |
| `G` / `Shift + R` | Gitter / Ressourcen ein/aus |
| `Strg/⌘ + S` | Schnellspeichern (Laden über „Laden ▾“) |
| `Esc` | Auswahl aufheben |
| `C` | Kartencursor: Pfeiltasten wandern über die Karte, jedes Feld wird angesagt (Screenreader); Enter wählt bzw. schickt die Einheit hin |
| `X` | Debug (nur Dev-Server, nicht online): Karte aufdecken |
| `Shift + P` | Debug (nur Dev-Server): Plünderer neben die ausgewählte Einheit setzen |
| Minimap klicken/ziehen | Springen |
| Touch: lange drücken | wie Rechtsklick (Einheit bewegen/angreifen) |

Alle Tasten lassen sich unter ⚙ → Tastenbelegung ändern; die Hilfezeile zeigt immer die aktuelle Belegung.

Gleicher Seed + gleiche Einstellungen = gleiche Karte. Die Welt ist ost-west umlaufend.
Einstellungen (⚙): Klang, Animationen, Kontrast, Schriftgröße, Farben für Farbsehschwäche, Tutorial.

## Mehrspieler

- **Hotseat**: „Neues Spiel …“ in der Kopfleiste öffnen, „Modus: Hotseat (2–4)“ wählen und „Spiel starten“. Zwischen den Zügen verdeckt ein Übergabebildschirm die Karte.
- **Online** (2–8 Menschen): Der Spielserver berechnet das Spiel und schickt jedem nur, was er sieht (kein Blick hinter den
  Nebel). Ein Server führt beliebig viele Spiele; er liefert auch die Seite aus (`npm run build && npm run server` bzw.
  `docker compose up -d --build`). Startbildschirm → „Online-Spiele“ → „Spiel erstellen“ (Karte und Volk wie unter „Neues Spiel“,
  dazu die Zugzeit), Mitspieler treten per Einladungslink bei und wählen in der Lobby Volk und Farbe.
  Die Runde endet, wenn alle Menschen „Runde beenden“ gedrückt haben (zurücknehmbar) oder die Zugzeit abläuft. Chat unten links.
- **Über Tage spielen:** Spiele bleiben auf dem Server gespeichert. „Online-Spiele“ → „Meine Spiele“ zeigt, wo man am Zug ist.
  Für ein anderes Gerät gibt es den persönlichen Sitz-Link.
- Details zu Server, Betrieb, Sicherheit und TLS: [`docs/SERVER.md`](docs/SERVER.md).

## Spielstände

Speicherstände liegen in der IndexedDB des Browsers (Schnellspeicherung + Autosave jede Runde). Über „Laden ▾“ lässt sich
das aktuelle Spiel als Datei sichern und eine Spielstanddatei laden – auch auf einem anderen Gerät.

## Tests

```bash
npm test           # Unit-Tests (Simulation, Spielserver, Doku aktuell)
npm run test:e2e   # Playwright: Oberfläche, Online-Spiel, Determinismus in Chromium/Firefox/WebKit
```

Einmalig vorher: `npx playwright install chromium firefox webkit`.

Automatische Testpartien fürs Balancing: `npm run autoplay` (Parameter und Auswertung in `docs/BALANCING.md`). Die GitHub Action führt alles bei jedem Push aus.

## Stand und Planung

Siehe [`docs/ROADMAP.md`](docs/ROADMAP.md), Spielregeln in [`docs/REGELN.md`](docs/REGELN.md).
