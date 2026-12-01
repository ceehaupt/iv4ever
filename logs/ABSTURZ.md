# Absturzprotokoll

Vom Dev-Server geschrieben (vite.config.ts → diagPlugin). Neueste Einträge unten.

---

## 1.12.2026, 12:31:59 – Hauptthread reagiert nicht (seit 8 s)

Art: Hänger

**Spielstand:** `logs/absturz-2026-12-01T11-31-59.iv4save` (im Spiel über „Laden → Datei importieren“)

**Was passiert ist:** Der Hauptthread hat seit 8 s kein Lebenszeichen gesendet – der Browser meldet dann „Seite reagiert nicht“.

**Vermutlich hängt er hier:** „Kampfvorschau“ (begonnen, nicht beendet).

### Spiel

- Runde 33, Karte 140×88 (continents), Seed 27185
- Spieler: Japaner · 10 Völker am Leben
- Einheiten: 86 (eigene 8) · Städte: 24 (eigene 1)

### Darstellung (letztes Lebenszeichen)

- Kartenansicht: detailed, Zoom 2.07, 50 Bilder/s
- Grafik: ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version) · Zeichenfläche 3024×1724 px (Pixeldichte 2)
- Speicher (JS-Heap): 71 MB
- Offene Fenster: keine
- Ausgewählte Einheit: keine

### Letzte Schritte des Hauptthreads (neueste unten)

- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen (längstens 0 ms)
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen (längstens 0 ms)
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation (längstens 0 ms)
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen (längstens 0 ms)
- vor 7.3 s: ▶ Kampfvorschau (längstens 0 ms)
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Maus bewegen
- vor 7.3 s: ▶ Kampfvorschau
- vor 7.3 s: ▶ Einheiten-Animation
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.2 s: ▶ Maus bewegen **◀ begonnen, nicht beendet**
- vor 7.2 s: ▶ Kampfvorschau **◀ begonnen, nicht beendet**

### Letzte Schritte des Workers (neueste unten)

- vor 194.4 s: ▶ Worker: command explore (längstens 3 ms)
- vor 190.9 s: ▶ Worker: endTurn ×3 (längstens 32 ms)
- vor 183.0 s: ▶ Worker: command research (längstens 1 ms)
- vor 181.3 s: ▶ Worker: endTurn (längstens 21 ms)
- vor 154.5 s: ▶ Worker: command move (längstens 1 ms)
- vor 110.7 s: ▶ Worker: endTurn (längstens 37 ms)
- vor 107.4 s: ▶ Worker: command build (längstens 2 ms)
- vor 101.4 s: ▶ Worker: endTurn ×3 (längstens 33 ms)
- vor 96.2 s: ▶ Worker: command explore (längstens 2 ms)
- vor 87.5 s: ▶ Worker: command research (längstens 2 ms)
- vor 84.7 s: ▶ Worker: endTurn ×2 (längstens 36 ms)
- vor 63.7 s: ▶ Worker: command move (längstens 4 ms)
- vor 47.4 s: ▶ Worker: command build (längstens 2 ms)
- vor 43.4 s: ▶ Worker: endTurn ×2 (längstens 28 ms)
- vor 40.0 s: ▶ Worker: command found (längstens 7 ms)
- vor 37.8 s: ▶ Worker: command build (längstens 2 ms)
- vor 36.2 s: ▶ Worker: endTurn (längstens 28 ms)
- vor 22.0 s: ▶ Worker: command move (längstens 3 ms)
- vor 15.4 s: ▶ Worker: command build (längstens 3 ms)
- vor 8.4 s: ▶ Worker: endTurn ×4 (längstens 31 ms)


---

## 1.12.2026, 12:32:38 – Hauptthread reagiert nicht (seit 8 s)

Art: Hänger

**Spielstand:** `logs/absturz-2026-12-01T11-32-38.iv4save` (im Spiel über „Laden → Datei importieren“)

**Was passiert ist:** Der Hauptthread hat seit 8 s kein Lebenszeichen gesendet – der Browser meldet dann „Seite reagiert nicht“.

**Vermutlich hängt er hier:** „Kampfvorschau“ (begonnen, nicht beendet).

### Spiel

- Runde 33, Karte 140×88 (continents), Seed 27185
- Spieler: Japaner · 10 Völker am Leben
- Einheiten: 86 (eigene 8) · Städte: 24 (eigene 1)

### Darstellung (letztes Lebenszeichen)

- Kartenansicht: detailed, Zoom 1.00, 2 Bilder/s
- Grafik: ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version) · Zeichenfläche 3024×1724 px (Pixeldichte 2)
- Speicher (JS-Heap): 44 MB
- Offene Fenster: keine
- Ausgewählte Einheit: 79

### Letzte Schritte des Hauptthreads (neueste unten)

- vor 9.9 s: ▶ Kartenansicht umschalten
- vor 9.9 s: ▶ Bild zeichnen (längstens 2 ms)
- vor 9.9 s: ▶ Nach dem Bild (Minikarte, Anzeige) (längstens 0 ms)
- vor 9.9 s: ▶ Nachricht saves (längstens 0 ms)
- vor 8.6 s: Auftrag load
- vor 8.5 s: ▶ Nachricht mapReady (längstens 6 ms)
- vor 8.5 s: ▶ Karte aufbauen (längstens 6 ms)
- vor 8.5 s: ▶ Bild zeichnen (längstens 13 ms)
- vor 8.5 s: ▶ Nach dem Bild (Minikarte, Anzeige) (längstens 0 ms)
- vor 8.5 s: ▶ Nachricht view (load) (längstens 71 ms)
- vor 8.5 s: ▶ Karte: Nebel aktualisieren (längstens 40 ms)
- vor 8.5 s: ▶ Karte: Felder neu zeichnen (längstens 8 ms)
- vor 8.5 s: ▶ Städte und Grenzen zeichnen (längstens 21 ms)
- vor 8.5 s: ▶ Einheiten zeichnen (längstens 0 ms)
- vor 8.5 s: ▶ Nachricht notice
- vor 8.4 s: ▶ Bild zeichnen (längstens 21 ms)
- vor 8.4 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.8 s: ▶ Maus bewegen **◀ begonnen, nicht beendet**
- vor 7.8 s: ▶ Maus über Feld (Wegvorschau) (längstens 1 ms)
- vor 7.8 s: ▶ Kampfvorschau **◀ begonnen, nicht beendet**

### Letzte Schritte des Workers (neueste unten)

- vor 9.9 s: ▶ Worker: listSaves (längstens 12 ms)
- vor 8.6 s: ▶ Worker: load (längstens 15 ms)


---

## 1.12.2026, 12:59:32 – Hauptthread reagiert nicht (seit 8 s)

Art: Hänger

**Spielstand:** `logs/absturz-2026-12-01T11-59-32.iv4save` (im Spiel über „Laden → Datei importieren“)

**Was passiert ist:** Der Hauptthread hat seit 8 s kein Lebenszeichen gesendet – der Browser meldet dann „Seite reagiert nicht“.

**Vermutlich hängt er hier:** „Kampfvorschau“ (begonnen, nicht beendet).

### Spiel

- Runde 38, Karte 140×88 (continents), Seed 197086
- Spieler: Japaner · 10 Völker am Leben
- Einheiten: 92 (eigene 9) · Städte: 28 (eigene 2)

### Darstellung (letztes Lebenszeichen)

- Kartenansicht: detailed, Zoom 1.00, 7 Bilder/s
- Grafik: ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version) · Zeichenfläche 3024×1724 px (Pixeldichte 2)
- Speicher (JS-Heap): 73 MB
- Offene Fenster: keine
- Ausgewählte Einheit: 59

### Letzte Schritte des Hauptthreads (neueste unten)

- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Maus bewegen (längstens 0 ms)
- vor 8.3 s: ▶ Maus über Feld (Wegvorschau) (längstens 0 ms)
- vor 8.3 s: ▶ Kampfvorschau
- vor 8.3 s: ▶ Bild zeichnen (längstens 1 ms)
- vor 8.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 8.3 s: ▶ Maus bewegen (längstens 0 ms)
- vor 8.3 s: ▶ Kampfvorschau (längstens 0 ms)
- vor 8.2 s: ▶ Maus bewegen (längstens 0 ms)
- vor 8.2 s: ▶ Kampfvorschau (längstens 0 ms)
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen (längstens 0 ms)
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen (längstens 0 ms)
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen
- vor 8.2 s: ▶ Kampfvorschau
- vor 8.2 s: ▶ Maus bewegen **◀ begonnen, nicht beendet**
- vor 8.2 s: ▶ Maus über Feld (Wegvorschau) (längstens 0 ms)
- vor 8.2 s: ▶ Kampfvorschau **◀ begonnen, nicht beendet**

### Letzte Schritte des Workers (neueste unten)

- vor 140.8 s: ▶ Worker: endTurn ×5 (längstens 41 ms)
- vor 136.9 s: ▶ Worker: command automate (längstens 1 ms)
- vor 131.3 s: ▶ Worker: command build (längstens 1 ms)
- vor 125.3 s: ▶ Worker: command research (längstens 2 ms)
- vor 120.3 s: ▶ Worker: endTurn ×2 (längstens 32 ms)
- vor 117.2 s: ▶ Worker: command found (längstens 4 ms)
- vor 108.7 s: ▶ Worker: command build (längstens 2 ms)
- vor 104.9 s: ▶ Worker: endTurn ×2 (längstens 35 ms)
- vor 100.3 s: ▶ Worker: command explore (längstens 3 ms)
- vor 88.8 s: ▶ Worker: command move (längstens 2 ms)
- vor 69.5 s: ▶ Worker: command research (längstens 2 ms)
- vor 56.7 s: ▶ Worker: command build (längstens 2 ms)
- vor 55.1 s: ▶ Worker: endTurn (längstens 21 ms)
- vor 45.0 s: ▶ Worker: command move (längstens 2 ms)
- vor 40.4 s: ▶ Worker: command build (längstens 2 ms)
- vor 38.9 s: ▶ Worker: endTurn (längstens 32 ms)
- vor 32.9 s: ▶ Worker: command move (längstens 3 ms)
- vor 19.5 s: ▶ Worker: command build (längstens 2 ms)
- vor 17.8 s: ▶ Worker: endTurn (längstens 31 ms)
- vor 9.0 s: ▶ Worker: command automate ×2 (längstens 5 ms)


---

## 1.12.2026, 13:18:15 – Hauptthread reagiert nicht (seit 8 s)

Art: Hänger

**Spielstand:** `logs/absturz-2026-12-01T12-18-15.iv4save` (im Spiel über „Laden → Datei importieren“)

**Was passiert ist:** Der Hauptthread hat seit 8 s kein Lebenszeichen gesendet – der Browser meldet dann „Seite reagiert nicht“.

**Vermutlich hängt er hier:** „Kampfvorschau“ (begonnen, nicht beendet).

### Spiel

- Runde 36, Karte 140×88 (continents), Seed 55559
- Spieler: Japaner · 10 Völker am Leben
- Einheiten: 82 (eigene 9) · Städte: 24 (eigene 2)

### Darstellung (letztes Lebenszeichen)

- Kartenansicht: detailed, Zoom 1.20, 42 Bilder/s
- Grafik: ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version) · Zeichenfläche 3024×1724 px (Pixeldichte 2)
- Speicher (JS-Heap): 79 MB
- Offene Fenster: keine
- Ausgewählte Einheit: 42

### Letzte Schritte des Hauptthreads (neueste unten)

- vor 7.4 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.4 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.4 s: ▶ Effekte
- vor 7.4 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.4 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.4 s: ▶ Effekte
- vor 7.4 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.4 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.4 s: ▶ Effekte
- vor 7.4 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.4 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 1 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 0 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte (längstens 0 ms)
- vor 7.3 s: ▶ Bild zeichnen (längstens 1 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.3 s: ▶ Effekte
- vor 7.3 s: ▶ Bild zeichnen (längstens 1 ms)
- vor 7.3 s: ▶ Nach dem Bild (Minikarte, Anzeige)
- vor 7.0 s: ▶ Maus bewegen **◀ begonnen, nicht beendet**
- vor 7.0 s: ▶ Kampfvorschau **◀ begonnen, nicht beendet**

### Letzte Schritte des Workers (neueste unten)

- vor 102.7 s: ▶ Worker: command move ×2 (längstens 3 ms)
- vor 95.7 s: ▶ Worker: command research (längstens 1 ms)
- vor 89.6 s: ▶ Worker: command build (längstens 2 ms)
- vor 86.6 s: ▶ Worker: endTurn (längstens 33 ms)
- vor 82.5 s: ▶ Worker: command found (längstens 6 ms)
- vor 74.0 s: ▶ Worker: command build (längstens 2 ms)
- vor 64.9 s: ▶ Worker: endTurn (längstens 35 ms)
- vor 61.4 s: ▶ Worker: command explore (längstens 3 ms)
- vor 47.3 s: ▶ Worker: command move (längstens 5 ms)
- vor 44.2 s: ▶ Worker: command toggleTile ×2 (längstens 3 ms)
- vor 42.6 s: ▶ Worker: command build (längstens 2 ms)
- vor 41.3 s: ▶ Worker: command toggleTile (längstens 2 ms)
- vor 39.2 s: ▶ Worker: endTurn (längstens 34 ms)
- vor 36.7 s: ▶ Worker: command move (längstens 2 ms)
- vor 35.9 s: ▶ Worker: endTurn (längstens 29 ms)
- vor 33.1 s: ▶ Worker: command move (längstens 5 ms)
- vor 29.7 s: ▶ Worker: command toggleTile (längstens 2 ms)
- vor 25.3 s: ▶ Worker: command move (längstens 2 ms)
- vor 15.4 s: ▶ Worker: endTurn (längstens 37 ms)
- vor 8.4 s: ▶ Worker: command attack (längstens 2 ms)

