# Balancing

Werkzeug: automatische Testpartien ohne Menschen.

```bash
GAMES=12 TURNS=300 SIZE=standard SCRIPT=continents DIFFICULTY=normal SEED=1000 npm run autoplay
```

Ergebnis in `reports/` (nicht im Repository): eine CSV-Zeile je Partie und eine Zusammenfassung als Markdown
(Siegarten, Siegrunde, Städte, Forschungstempo, Kriege, eroberte Städte, Handelsrouten, Übersee-Städte, Rechenzeit).
Der Leistungstest `src/sim/perf.test.ts` läuft im normalen `npm test` mit.

## Runde 1 – 26.11.2026

Ausgangslage: Standardkarte, 6 Völker, Normal, 300 Runden; Kontinente (12 Partien) und Archipel (8 Partien).

| Befund | Wert vorher | Ursache |
|---|---|---|
| Kultursieg dominiert | 18 von 20 Partien, Ø Runde 205 | Schwelle 3 × 1500 Kultur wird zu früh erreicht |
| Kaum Handelsrouten | Ø 1,3 bzw. 0,9 je Partie (alle Völker) | Händler durften fremdes Gebiet im Frieden nicht betreten, fremde Städte blockierten jede Einheit – Routen ins Ausland waren praktisch unmöglich |
| Kein Eroberungs- oder Vorherrschaftssieg | 0 | siehe unten |

Änderungen:

1. **Händler** dürfen im Frieden fremdes Gebiet betreten und errichten Routen zu fremden Städten vom Nachbarfeld aus
   (Regeländerung, Fehlerbehebung). → Ø 8 Routen je Partie auf Kontinenten.
2. **Kultursieg** braucht drei Städte mit je **2400** statt 1500 Kultur (getestet: 2000 → Kultur weiter dominant, 2500 → Kultur fast nie).
3. **Großprojekt** teurer: Startrampe 700 (vorher 450), Sternenantrieb 900 (600), Habitatmodul 1100 (700) –
   sonst kippte das Spiel nach Schritt 2 in Richtung Projektsieg (11 von 12).

Ergebnis nach den Änderungen:

| Karte | Siegarten | Ø Siegrunde |
|---|---|---|
| Kontinente, Standard (12) | Kultur 4 · Projekt 8 | 244 |
| Archipel, Standard (8) | Kultur 6 · Projekt 2 | 248 |
| Pangäa, Klein (6) | Kultur 3 · Projekt 3 | 242 |

Kriege haben Folgen (Ø 13 eroberte Städte je Partie auf Kontinenten), Völker werden aber selten ganz vernichtet.
Eroberung und Vorherrschaft kommen in reinen KI-Partien nicht vor; das ist vertretbar, weil die KI keinen gezielten
Vernichtungskrieg führt. Gegen Menschen bleibt der Druck durch Feldzüge und die Reaktion auf drohende Siege.

Leistung (Riesig, 8 Völker, 220 Runden): Kartenerzeugung 38 ms, KI-Runde Ø 20 ms, schlechteste 83 ms
(Budget laut Roadmap: 200 ms bzw. 1 s).

## Runde 2 – 27.11.2026: Bündnisse

Befund: KIs schlossen untereinander kaum Bündnisse (Ø 0,5 je Partie), weil das Gedächtnis zwischen KIs nur negativ wurde und nie verblasste.

Änderungen: Gedächtnis verblasst um 1 je 10 Runden Richtung 0; KIs bieten einander offene Grenzen ab Haltung +2 an.

Ergebnis (8 Partien, Standard): Ø 1,8 Bündnisse und 2,0 offene Grenzen am Ende.

## Runde 3 – 28.11.2026: nach der Arbeiter-Automatik

6 Partien, Kontinente, Standard, 250 Runden. Die KI nutzt seitdem die Automatik der Arbeiter und wird dadurch produktiver.

| Kennzahl | Wert |
|---|---|
| Siegarten | Projekt 4 · Kultur 1 · offen 1 (vorher Projekt 2) |
| Ø Siegrunde | 239 |
| Erste Stufe 5 / 10 / 15 | Runde 77 / 165 / 215 |
| Ø Kriegserklärungen / eroberte Städte | 11,3 / 14,7 |

Noch nicht nachjustiert – Stichprobe zu klein (Aufgabe: 12 Partien, auch Archipel).

## Runde 4 – 28.11.2026: Völker

12 Partien, Kontinente, Standard, 250 Runden, erstmals mit den 12 historischen Völkern (je Volk 6 Partien).

| Kennzahl | Wert |
|---|---|
| Siegarten | Projekt 7 · Kultur 5 |
| Ø Siegrunde | 221 |
| Ø eroberte Städte / vernichtete Völker | 16,7 / 0,2 |
| Abstand Erster/Zweiter | 1,3 × |

Punkte je Volk (× Durchschnitt): Ägypter 1,37 · Mongolen 1,32 · Osmanen 1,14 · Inka 1,12 · Azteken 1,11 · Inder 1,00 ·
Chinesen 0,97 · Römer 0,95 · Nordmänner 0,87 · Griechen 0,77 · Japaner 0,69 · Perser 0,66.

Noch nicht nachjustiert: 6 Partien je Volk streuen stark, ein klares Muster nach Eigenschaften fehlt (Siedlervolk steht bei
Mongolen vorn, bei Persern hinten; Wehrhaft bei Osmanen/Inka vorn, bei Japanern hinten). Einzig beide Seefahrer-Völker
(Griechen, Nordmänner) liegen unter dem Schnitt – passt dazu, dass Seefahrt auf Kontinenten kaum zählt.
Nächster Schritt: `GAMES=40`, auch Archipel, dann gezielt nachbessern.

## Runde 5 – 29.11.2026: Völker und Übersee

**Übersee-Siedlung:** Siedler fuhren nur übers Meer, wenn daheim gar kein gültiges Feld mehr frei war – das kam praktisch nie vor,
weil zwischen den eigenen Städten immer eine Lücke bleibt. Jetzt zählen bei der Standortwahl Felder, die schon einer Stadt
gehören, kaum noch (`freeSiteScore`); ist der beste Platz daheim unter 60 % des besten in Übersee, geht es aufs Schiff, und die KI
baut dafür bis zu zwei Siedler über ihr Expansionsziel hinaus. Archipel (12 Partien): Ø 1,8 Städte in Übersee (vorher 0,3).

**Völker:** 3 × 40 Partien Kontinente (Seeds 1000–1039 vor/nach den Änderungen, zur Kontrolle 2000–2039).

| Volk | vorher (1000) | nachher (1000) | nachher (2000) |
|---|---|---|---|
| Inka | 1,41 | 1,46 | 1,18 |
| Perser | 1,28 | 1,18 | 0,99 |
| Mongolen | 1,07 | 1,08 | 1,34 |
| Osmanen | 1,07 | 1,11 | 1,11 |
| Ägypter | 1,01 | 1,10 | 1,05 |
| Nordmänner | 1,03 | 1,01 | 1,03 |
| Inder | 0,96 | 0,86 | 1,12 |
| Römer | 0,83 | 0,98 | 0,92 |
| Japaner | 0,89 | 0,81 | 0,90 |
| Azteken | 0,85 | 0,97 | 0,83 |
| Griechen | 0,90 | 0,78 | 0,83 |
| Chinesen | 0,68 | 0,64 | 0,77 |

Änderungen: Gelehrt +15 % (vorher +10 %) Forschung · Siedlervolk −20 % (vorher −25 %) auf Siedler ·
Terrassenbauer (Inka) +25 % (vorher +50 %) Arbeitstempo, weil er sich mit Ackerbauern stapelt · Armbrustschütze (Chinesen) Stärke 5 (vorher 4).

Befund: Mit gleichen Seeds bekommen die Völker dieselben Startplätze, deshalb schwanken die Werte zwischen den Seed-Reihen um
±0,2. Die Punkte hängen vor allem an der Städtezahl. Dauerhaft hinten liegen Chinesen und Griechen (≈ 6 Städte) – Ursache ist
eher ihre KI-Persönlichkeit (viel Forschung, wenig Expansion) als ihre Eigenschaften; die Chinesen gewinnen trotzdem
regelmäßig (5 von 21 Partien in der Kontrollreihe). Siegarten: Kontinente ≈ 60 % Projekt, 35 % Kultur; Archipel 7 Projekt / 5 Kultur.

**Nachtrag Persönlichkeiten:** Probeweise Expansion Griechen 0,5 → 0,75 und Chinesen 0,6 → 0,8 (40 Partien, Seeds 2000–2039).
Griechen: Siege 1 → 3 von 22 (Schnitt ≈ 1 von 6), Punkte unverändert ≈ 0,8 – übernommen. Chinesen: Punkte 0,77 → 0,84,
aber Siege 5 → 9 von 21 – zu stark, zurück auf 0,6. Bei forschungsorientierten Völkern zählen die Siege mehr als die Punkte:
Sie gewinnen über das Großprojekt, nicht über die Fläche.

## Runde 6 – 30.11.2026: Ränge und Auszeichnungen

Neues Erfahrungssystem (statt Beförderungsbaum), 40 Partien · 250 Runden · Kontinente · Seeds 2000–2039, Vergleich mit Runde 5:

| Kennzahl | vorher | nachher |
|---|---|---|
| Siege Projekt / Kultur / offen | 27 / 13 / 0 | 29 / 10 / 1 |
| Ø Kriegserklärungen / eroberte Städte | 13,3 / 20,1 | 12,8 / 21,4 |
| Abstand Erster/Zweiter | 1,3 × | 1,3 × |

Kampfeinheiten am Ende: 52 % ab Veteran, 0,1 Auszeichnungen je Einheit; 42 % haben eine freie Wahl, aber noch nichts verdient.
Verteilung (alle Partien): Gewaltmarsch 1071 · Scharfschütze 632 · Waldkämpfer 308 · Mauerbrecher 104 · Unverwüstlich 103 ·
Stadthüter 84 · Reiterschreck 32 · Bollwerk 0. Gewaltmarsch zählte zuerst alle Felder außerhalb des eigenen Gebiets (8 Partien:
414 von 666) – jetzt nur noch fremdes Staatsgebiet, 10 Felder. Bollwerk bekommt die KI nie, weil sie außerhalb von Städten
kaum verschanzt verteidigt.

Befund: Die Partien laufen wie vorher, das System verschiebt das Gesamtgleichgewicht nicht. Auszeichnungen sind selten
und Gewaltmarsch ist noch am häufigsten – siehe offene Beobachtungen.

## Runde 7 – 01.12.2026: europäische Völker

Neu: Franzosen, Deutsche, Engländer, Spanier, Portugiesen (17 Völker). Je 40 Partien · 250 Runden · Kontinente,
Seeds 2000–2039 und 3000–3039 (jedes Volk in 12–18 Partien).

Erster Lauf: Deutsche hinten (0,66 × Ø, 5,5 Städte) – wie die anderen forschungsorientierten Völker zu wenig Expansion;
Engländer gewannen 7 von 16 bzw. 7 von 17 Partien, Franzosen 6 von 14 bzw. 6 von 17 (fast nur Projektsiege).

Änderungen (nur KI-Persönlichkeit): Deutsche Expansion 0,6 → 0,75 · Engländer Forschung 0,6 → 0,45, Expansion 0,75 → 0,65 ·
Franzosen Forschung 0,6 → 0,5, Expansion 0,7 → 0,6, Baulust 0,85 → 0,75.

| Volk | Punkte (× Ø) 2000 / 3000 | Siege 2000 / 3000 |
|---|---|---|
| Franzosen | 1,13 / 1,26 | 4 von 14 / 6 von 17 |
| Spanier | 1,13 / 1,07 | 4 von 17 / 0 von 16 |
| Portugiesen | 1,10 / 1,09 | 4 von 18 / 6 von 15 |
| Engländer | 0,98 / 1,07 | 3 von 16 / 3 von 17 |
| Deutsche | 0,81 / 1,07 | 2 von 15 / 5 von 18 |

Befund: Die neuen Völker liegen im Feld der alten. Händler-Völker (Osmanen, Perser) und die Franzosen bleiben im oberen
Drittel; Chinesen in der Seed-Reihe 2000 weiter weit hinten (Startplätze), in 3000 im Mittelfeld.

## Runde 8 – 01.12.2026: Plattentektonik und Flüsse bergab

Neue Kartenerzeugung: Gebirgsketten an Plattengrenzen (91 % der Gebirgsfelder in Ketten ab 6 Feldern, vorher 40 %;
Ø Gebirgsgruppe 12,3 statt 2,5 Felder), Flüsse nur bergab (vorher 18 % der Flussschritte bergauf). Gesamtlänge der Flüsse
85 % des alten Werts, dafür mehr (kürzere) Flüsse. Anteile Gebirge/Hügel unverändert.

40 Partien · 250 Runden · Kontinente · Seeds 2000–2039, Vergleich mit Runde 7:

| Kennzahl | vorher | nachher |
|---|---|---|
| Siege Projekt / Kultur / offen | 26 / 12 / 2 | 28 / 10 / 2 |
| Ø Städte je Volk | 9,2 | 8,4 |
| Ø Kriegserklärungen / eroberte Städte | 11,7 / 21,5 | 9,2 / 16,9 |
| Abstand Erster/Zweiter | 1,2 × | 1,3 × |

Befund: Zusammenhängende Gebirgsketten wirken als natürliche Grenzen – weniger Kriege und Eroberungen, etwas weniger
Städte. Siegarten unverändert; vorerst keine Anpassung.

Leistung (Riesig, 8 Völker, 220 Runden): Mit der neuen Karte schließen die KIs in der Testpartie Bündnisse. Jede Neuberechnung
der Sicht (nach jedem Schritt einer Einheit) rechnet dann auch die der Verbündeten neu, und die KI-Runde stieg auf Ø 81 ms
(schlechteste 319 ms, auf CI Ø 173 ms über dem Testlimit von 150 ms). Nach der Optimierung der Sichtberechnung
(`computeVision` ohne Set, eine statt zwei Feldschleifen) sind es Ø 40 ms, schlechteste 144 ms, bei unverändertem Spielverlauf.

## Offene Beobachtungen

- Städte in Übersee: auf Archipel seit Runde 5 Ø 1,8, auf Kontinenten Ø 0,4 – dort ist meist noch Land daheim frei.
- Der Punkteabstand zwischen Erstem und Zweitem liegt bei etwa 1,2–1,3 × – Partien bleiben lange offen.
- Auszeichnungen (Runde 6): Gewaltmarsch weiterhin am häufigsten, Bollwerk nie (KI), viele freie Wahlen bleiben offen.
  Mögliche Stellschrauben: Gewaltmarsch 15–20 Felder, Stadthüter/Bollwerk ab 1 Tat, KI verschanzt an Engstellen.
