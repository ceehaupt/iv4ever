# Spielserver für Online-Spiele

Der Spielserver (`server/`, gebaut nach `dist-server/server.mjs`) führt beliebig viele Online-Spiele gleichzeitig. Er
**berechnet das Spiel selbst** (dieselbe Simulation wie im Browser, `src/sim/`) und schickt jedem Spieler nur, was dieser
sehen darf: erkundete Felder (im Nebel so, wie sie zuletzt gesehen wurden), eigene Städte im Detail, fremde Einheiten nur in
Sicht. Der Weltseed bleibt auf dem Server. Einzelspiel und Hotseat laufen weiter lokal im Browser (auch offline).

Derselbe Server liefert auch den Browser-Teil (`dist/`) aus – ein Port für Seite und WebSocket (`/ws`).

## Starten

```bash
npm run build && npm run server       # http://localhost:8787 (Seite + /ws), Spiele unter ./data
npm run dev                           # Entwicklung: Vite leitet /ws an den Spielserver weiter (npm run server daneben)
docker compose up -d --build          # Betrieb: Port 8080, Spiele im Volume iv4ever-data
```

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | 8787 (Docker: 8080) | Port für HTTP und WebSocket |
| `DATA_DIR` | `./data` (Docker: `/data`) | Ablage der Spiele (`games/<Code>/`) und Absturzberichte (`crash/`) |
| `STATIC_DIR` | `./dist` | Gebauter Browser-Teil |
| `TRUST_PROXY` | aus | `1` hinter einem Reverse Proxy: Absender-IP aus `X-Forwarded-For` (für das Limit neuer Spiele) |
| `MAX_GAMES` | 2000 | Spiele insgesamt (auch ruhende) |
| `MAX_LOADED` | 200 | gleichzeitig im Speicher gehaltene Spiele |
| `MAX_GAMES_PER_IP_HOUR` | 20 | neue Spiele je IP und Stunde |
| `IDLE_UNLOAD_MS` | 600000 | ruhende Spiele (niemand verbunden) nach dieser Zeit aus dem Speicher nehmen |

`GET /healthz` antwortet `ok` (Docker-Healthcheck), `GET /api/info` liefert Version und Protokoll.

## Ablauf eines Spiels

- **Erstellen:** „Online-Spiele“ (Startbildschirm) bzw. „Neues Spiel“ → Modus „Online“. Karte, Volk und Farbe kommen aus dem
  Dialog „Neues Spiel“, dazu die Zugzeit. Der Server vergibt einen 8-stelligen Code und würfelt den Weltseed.
- **Beitreten:** per Einladungslink (`…/#join=CODE`) oder Code. In der Lobby wählt jeder Volk und Farbe; der Ersteller startet.
  Freie Völker übernimmt die KI.
- **Spielen:** Alle ziehen gleichzeitig; sind alle lebenden Menschen fertig, wertet der Server die Runde aus (KI, Wirtschaft …).
  „Runde beenden“ lässt sich zurücknehmen, solange andere noch ziehen.
- **Über Tage spielen:** Wer geht, verliert nichts – der Platz bleibt menschlich, das Spiel wartet. „Meine Spiele“ zeigt, wo man
  am Zug ist. Zugzeiten: aus, 1–10 Minuten (am Stück) oder 1 Stunde bis 3 Tage. Läuft die Zeit ab, beendet der Server die Runde
  für alle, die noch ziehen (Marschbefehle und Automatik laufen weiter).
- **KI-Übernahme** nur auf Wunsch: „Aufgeben“ (endgültig) oder der Ersteller übergibt den Platz eines Abwesenden
  („KI übernimmt“) – kehrt dieser zurück, spielt er wieder selbst.
- **Chat** im Spiel (die letzten 100 Zeilen bleiben gespeichert).

## Identität

Es gibt keine Konten. Wer beitritt, bekommt einen geheimen Sitzschlüssel, den der Browser speichert (localStorage
`iv4ever-games`); der Server kennt nur dessen sha256. Für ein anderes Gerät oder nach gelöschten Browserdaten gibt es den
persönlichen **Sitz-Link** (`…/#seat=CODE:Platz:Schlüssel`, „Meine Spiele“ → „Link“) – nicht weitergeben.

## Speichern und Betrieb

- Je Spiel `games/<Code>/meta.json` (Sitze, Sitzung, Chat, Übersicht) und `state.iv4save.gz` (Spielstand, Format wie der
  Datei-Export), dazu `state.prev.iv4save.gz` (Stand der vorigen Runde als Rückfall). Geschrieben wird atomar.
- Gespeichert wird nach jeder Runde sofort, nach Befehlen gebündelt (spätestens nach 15 Sekunden) und beim Herunterfahren
  (`SIGTERM`, z. B. `docker stop`). Datensicherung = den Ordner `DATA_DIR` kopieren.
- Neue Spielversionen lesen alte Spielstände (`SAVE_VERSION`-Migration). Browser mit alter Version werden zum Neuladen
  aufgefordert (Protokoll und Version müssen passen).
- Aufräumen: nie gestartete Lobbys nach 14 Tagen, beendete Spiele nach 90 Tagen, Spiele ohne Aktivität nach 180 Tagen.
- Unerwarteter Fehler in der Simulation: Das Spiel wird auf den letzten gespeicherten Stand zurückgesetzt, ein Bericht mit
  Spielstand landet in `crash/`.

## Sicherheit

- Jede Nachricht wird geprüft (`server/validate.ts`): Befehle nur in gültiger Form, nur für den eigenen Platz; Kartengrößen nur
  aus der Liste; Namen ohne HTML-Sonderzeichen. Ungültige Befehle erreichen die Simulation nicht (Fuzz-Test).
- Grenzen: 1 MB je Nachricht, 20 Nachrichten/s je Verbindung (Spitzen bis 40), Chat 5 Zeilen je 10 s, neue Spiele je IP.
- Nebel: Der Browser bekommt nur Erkundetes und Sichtbares. Bekannte Restinformationen: fortlaufende Einheiten-/Stadtnummern
  (verraten ungefähre Gesamtzahlen), Farben unbekannter Völker, wann Mitspieler ziehen.

## Verschlüsselung (https/wss) mit einem Reverse Proxy

Der Server spricht selbst nur HTTP/`ws://`. Im Internet einen Reverse Proxy mit TLS davorschalten und `TRUST_PROXY=1` setzen,
z. B. Caddy (holt Zertifikate automatisch, leitet WebSockets von selbst weiter):

```caddyfile
spiel.example.org {
	reverse_proxy localhost:8080
}
```

Mit nginx: `proxy_pass http://localhost:8080;` plus `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;`,
`proxy_set_header Connection "upgrade";` und `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`
(`proxy_read_timeout` großzügig, z. B. `1h`).
