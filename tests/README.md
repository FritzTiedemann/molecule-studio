# Prüfungen

Alles startet `scripts\node.cmd scripts\check.cjs` (siehe ENTWICKLUNG.md).

| Was | Wo | Wann |
|---|---|---|
| Unit-Tests (Hintergrundlogik: Updates, Dateien, Export, Zwischenablage-Formate …) | `*.test.cjs` | immer |
| Chemie-Prüfungen in Python (Namen, Stereo, Reaktionen, Projektionen …) | `*.py` mit `assert`, Liste in `scripts/check.cjs` | schnelle immer, langsame (Quantenchemie, Reaktionsplaner) mit `--release` |
| Oberflächentests (das Programm wird gestartet und bedient) | `e2e/*.e2e.cjs`, Hilfen in `e2e/lib.cjs` | mit `--e2e`, vor jedem Release mit `--release` gegen das gebaute Programm |
| Testdaten | `fixtures/` | – |

Die Oberflächentests öffnen kein sichtbares Fenster: `e2e/lib.cjs` zeigt das Programmfenster außerhalb des
Bildschirms, ohne Fokus und ohne Taskleisteneintrag (nicht `show()` aufrufen).

`potential_*.py`, `probe_chemistry.py` und `qmbasis417.py` sind Messsonden für die Quantenchemie (geben Werte aus,
prüfen nichts) und laufen nicht automatisch.

Regeln: Jeder gefundene Fehler bekommt eine Prüfung, die ihn wiederfindet. Eine Prüfung, die nicht mehr zum Programm
passt, wird angepasst oder gelöscht – nicht liegen gelassen (bis 19.11.2026 lagen hier 73 Skripte aus 5.4.x, die
niemand mehr ausführte).
