# Entwicklung von Molecule Studio

Leitfaden für Änderungen und neue Versionen. Wer zum ersten Mal am Projekt arbeitet, liest zuerst Abschnitt 1 und 2.

## 1. Aufbau

| Ordner | Inhalt |
|---|---|
| `src/` | Oberfläche (React + TypeScript): `App.tsx` (Rahmen, Menüaktionen, Speichern), `store.ts` (Dokument, Undo), `ToolPanels.tsx` (Auswahl des Panels), `panels/` (die Panels, je eine Datei), `app/` (Kopfzeile, Werkzeugleiste, Hinweisleiste, Panel-Navigation), `OctetSurface.tsx` (Anbindung des Editors), `studio-api.ts` (Typen der Desktop-Brücke) |
| `octet/` | Zeichen-Editor: **eigener Fork** von Octet Draw. Änderungen sind in `octet/STUDIO-FORK.md` beschrieben und im Code mit `// Studio:` markiert |
| `octet-host/` | Einstiegsdateien, die Teile des Editors für Studio und die Tests bündeln |
| `desktop/` | Electron-Hauptprozess: `main.cjs` (Fenster, Menü, IPC), `preload.cjs` (Brücke), `files.cjs` (Projektdateien und Verlauf), `chemistry-service.cjs` (Python-Worker), `quantum-service.cjs` (dauerhafter Psi4-Prozess `chemistry/qm_server.py` für Orbitale und Potential), `storage.cjs`, `ai-runtime.cjs` |
| `chemistry/` | Fachlogik in Python. Einstieg `worker.py` → `chemistry.run()`. Quantenchemie: `quantum.py` (Prüfung, Zwischenspeicher), `quantum_policy.py` (Basiswahl), `qm_core.py` (Psi4-Rechnung), `orbital_atoms.py` (Orbitaltyp σ/π/n, Atomanteile, bindend/antibindend; Lehrbuchfälle in `tests/orbitals563.py`). Oberfläche dazu: `src/OrbitalLadder.tsx` (Energieschema), `src/OrbitalCard.tsx` (angezeigtes Orbital oder Elektronenpaar), `src/ElectronPairs.tsx` (Elektronenpaare eines Atoms aus den lokalisierten Valenzorbitalen), `src/orbital-nodes.ts` (Knotenflächen) |
| `runtime/` | Mitgelieferte Laufzeiten (Python, Java, Psi4, Torch …). Nicht im Quelltext-Archiv, wird per `scripts/prepare_runtime.py` aufgebaut |
| `tests/` | `*.test.cjs` = Unit-Tests (laufen bei jeder Prüfung), `e2e/*.e2e.cjs` = Oberflächentests mit Playwright, `*.py` = chemische Fachprüfungen |
| `build/` | Installer: `installer.nsh`, `cleanup.ps1` (Deinstallation), `after-sign.cjs`, `ml-addon/` (KI-Zusatz-Setup) |
| `docs/` | Benutzerhandbuch (wird mit installiert) |
| `scripts/` | `node.cmd`, `check.cjs`, `e2e.cjs` (Oberflächentests), `release-notes.cjs` (Text eines Releases), `update-feed-key.cjs` (Signaturschlüssel der Versionsliste), `electron-builder.cjs` (+ `build-shims/`: Ersatz für `pnpm list`, solange pnpm fehlt), `build-ml-addon.ps1`, `build-office-helper.cjs`, `release-manifest.cjs`, Laufzeit-Vorbereitung |
| `updates/` | Versionsliste für die Update-Prüfung (`release-manifest.cjs` pflegt sie) |
| `licenses/` | Lizenzen und Herkunft aller mitgelieferten Fremdkomponenten (`LIESMICH.txt`, `components.json`, `reference/`) |

### Datenfluss in Kürze
- Die Oberfläche ruft Desktop-Funktionen nur über `window.studio.<befehl>()` auf. Ein neuer Befehl braucht drei Stellen:
  einen Handler in `desktop/main.cjs` (`handler('name', …)`), den Namen in `desktop/preload.cjs` (`commands`) und
  den Typ in `src/studio-api.ts` (`StudioCommand`). Tippfehler im Namen sind dann Compilerfehler.
- Chemieberechnungen: `window.studio.chem({action:'…', …})` → `desktop/chemistry-service.cjs`. Kurze Aktionen
  (`PERSISTENT_ACTIONS`) laufen in zwei dauerhaft laufenden Python-Prozessen (`worker.py --serve`). Lange oder speicherhungrige
  Aktionen (Quantenchemie, KI, Reaktionsplanung) laufen isoliert in einem eigenen Prozess. Eine neue schnelle Aktion
  nur dann in `PERSISTENT_ACTIONS` aufnehmen, wenn sie keinen globalen Zustand hinterlässt und unter einer Sekunde braucht.
- Projektdateien: `desktop/files.cjs`. Speichern ist atomar (temporäre Datei, dann Umbenennen) und erkennt externe Änderungen.
  Verlaufsstände regelt `versionsToKeep()`.
- Optionale KI-Reaktionsmodelle: `MOLECULE_STUDIO_ML_ROOT` → `chemistry/runtime_support.py` (`ML_RUNTIME`).
- Abbildungen (Export und Kopieren): Das Editor-SVG nutzt Funktionen, die Office nicht kennt. `src/figure-export.ts`
  (`flattenFigure`) lässt den Browser die Zeichnung einmal auslegen und schreibt nur noch absolute Pfade und Text an
  der gemessenen Grundlinie. Daraus entstehen SVG/PNG/PDF (`desktop/figure-files.cjs`) und EMF (`desktop/emf.cjs`).
  Die Zeichnung selbst steckt als Metadaten in SVG, PNG und EMF (`desktop/figure-data.cjs`), damit Abbildungen wieder
  bearbeitbar sind.
- Zwischenablage für Office: Electron kann kein EMF in die Zwischenablage legen. Das erledigt
  `build/bin/OfficeClipboard.exe` (Quelltext `desktop/native/OfficeClipboard.cs`, gebaut von
  `scripts/build-office-helper.cjs` mit dem C#-Compiler des .NET Framework 4, der zu Windows gehört). Bewusst **kein**
  Text und kein PNG beim Kopieren einer Zeichnung, siehe Kommentar in `desktop/office-clipboard.cjs`.
- Updates: `desktop/updates.cjs` liest die Versionsliste von `updateFeed` (package.json), siehe Abschnitt 4. Das
  Programm und die KI-Reaktionsmodelle bestehen aus Bausteinen (`desktop/components.cjs`); jede Installation trägt
  ihr Dateiverzeichnis mit Prüfsummen (`resources/install-manifest.json`, geschrieben von `build/after-sign.cjs`;
  `ml-manifest.json`). Ein Update lädt nur geänderte Bausteine (`desktop/downloader.cjs`, fortsetzbar), entpackt
  und prüft sie und lässt `StudioUpdater.exe` (`desktop/native/StudioUpdater.cs`) die Dateien tauschen – mit
  Sicherung und vollständigem Rücksprung bei Fehlern. Downloads laufen im Hintergrund (`src/downloads.ts`,
  Anzeige in der Statusleiste).
- KI: Menü „KI“ (`src/AiMenu.tsx`, Menüleiste, Befehlssuche); Einstellungen → KI (`src/AISettings.tsx`,
  `src/MlModelsInfo.tsx`). Der Sprachassistent (`desktop/ai-runtime.cjs`) übernimmt bei neuen Paketen unveränderte
  Teile und setzt Downloads fort.
- Fehlerprotokoll: `desktop/error-log.cjs` → `%APPDATA%\Molecule Studio\logs\molecule-studio.log`.

## 2. Werkzeuge und Befehle

### Aus dem Quelltext bauen
Voraussetzungen: Windows 10/11 (64 Bit), Git, Node.js 22 mit pnpm 9 (`corepack enable`), Python 3.12 (64 Bit) – nur
zum Herunterladen der Laufzeiten, die Pakete werden passend zu dieser Version geholt –, Internetzugang und etwa 10 GB
freier Platz. Der C#-Compiler für zwei kleine Hilfsprogramme gehört zu Windows (.NET Framework 4). Den Ordner mit
**kurzem Pfad** anlegen (höchstens 100 Zeichen, z. B. `C:\src\molecule-studio`): Im gebauten Programm werden Pfade
sonst länger als die 260 Zeichen, die Windows erlaubt, und der Chemie-Rechenkern (RDKit) lädt nicht. Der Build bricht
in diesem Fall mit einer Meldung ab.

```bat
git clone https://github.com/FritzTiedemann/molecule-studio
cd molecule-studio
pnpm install
:: mitgelieferte Laufzeiten nach runtime\: Python mit RDKit, Java, Referenzdaten; danach Psi4 (Quantenchemie)
py -3.12 scripts\prepare_runtime.py
py -3.12 scripts\prepare_runtime.py --qm
scripts\node.cmd scripts\check.cjs
scripts\node.cmd node_modules\vite\bin\vite.js build
scripts\node.cmd scripts\electron-builder.cjs --win nsis --x64 --publish never
```
Ergebnis: `release\MoleculeStudio-Setup-<version>-x64.exe`. Das optionale Setup der KI-Reaktionsmodelle braucht
zusätzlich deren Modelle und Laufzeit (`scripts\build-ml-addon.ps1`); für das Hauptprogramm ist es nicht nötig.
Die Laufzeiten werden in der jeweils aktuellen Fassung geladen (`runtime\downloads.json` hält die Prüfsummen fest);
ein selbst gebautes Setup kann sich deshalb in Paketversionen vom veröffentlichten unterscheiden.

### Tägliche Befehle
Node.js muss nicht installiert sein: `scripts\node.cmd` nutzt sonst das Electron des Projekts als Node.

```bat
:: alle Routineprüfungen: TypeScript (App + Editor-Fork) und Unit-Tests
scripts\node.cmd scripts\check.cjs

:: Code formatieren (Prettier, Einstellungen in .prettierrc.json) – vor jedem Commit
scripts\node.cmd scripts\format.cjs

:: zusätzlich die Oberflächentests (tests\e2e, etwa 2 Minuten; benutzen die Windows-Zwischenablage)
scripts\node.cmd scripts\check.cjs --e2e

:: nur einzelne Oberflächentests, z. B. alle mit "clipboard" im Dateinamen
scripts\node.cmd scripts\e2e.cjs clipboard

:: Oberfläche bauen und Programm aus dem Quelltext starten
scripts\node.cmd node_modules\vite\bin\vite.js build
node_modules\electron\dist\electron.exe .

:: Haupt-Setup bauen (nach vite build) → release\MoleculeStudio-Setup-<version>-x64.exe
scripts\node.cmd scripts\electron-builder.cjs --win nsis --x64 --publish never

:: KI-Zusatz-Setup bauen → release\MoleculeStudio-KI-Reaktionsmodelle-Setup-<version>-x64.exe
powershell -ExecutionPolicy Bypass -File scripts\build-ml-addon.ps1
```

Isolierter Testlauf des Programms mit eigenem Profil (keine echten Nutzerdaten):
`set MOLECULE_STUDIO_TEST=1` und `set MOLECULE_STUDIO_DATA_DIR=<leerer Ordner>`.

## 3. Regeln für Änderungen
1. **Versionskontrolle:** Der Ordner `Projekt` ist ein Git-Repository (Zweig `main`, Ausgangsstand Tag `v5.4.0`).
   Jede Änderung ist ein eigener Commit mit verständlicher Nachricht. Jede veröffentlichte Version bekommt ein Tag
   (`git tag -a v5.4.1 -m "Molecule Studio 5.4.1"`). Nicht versioniert werden `node_modules/`, `runtime/`, `dist/`,
   `release/` und Testdaten (siehe `.gitignore`). Windows-Skripte (`.cmd`, `.ps1`, `.nsi`, `.nsh`) werden mit CRLF
   ausgecheckt, alles andere mit LF (`.gitattributes`).
   Häufige Befehle: `git status`, `git diff`, `git add -A`, `git commit -m "…"`, `git log --oneline`,
   eine Datei auf den letzten Stand zurücksetzen: `git restore <datei>`.
2. **Vor jedem Build** `scripts\node.cmd scripts\check.cjs` ausführen. Für neue Logik einen Unit-Test in `tests/` anlegen
   (Vorbilder: `tests/history-versions.test.cjs`, `tests/chemistry-service.test.cjs`). Für alles, was man in der
   Oberfläche sieht oder anklickt, einen Ablauf in `tests/e2e/*.e2e.cjs` ergänzen (Hilfsfunktionen in `tests/e2e/lib.cjs`).
   Jeder gefundene Fehler bekommt einen Schritt, der ihn wiederfindet. Fehlgeschlagene Schritte legen ein
   Bildschirmfoto unter `.test-data\e2e\<test>\` ab.
3. **Keine stillen Fehler:** kein leeres `catch`. Was man als Anwender wissen muss, geht in die Fehlerleiste (`fail`/`onError`);
   was das Programm verkraftet, ins Fehlerprotokoll: in der Oberfläche `.catch(report('Wo'))` (`src/error-report.ts`),
   im Hauptprozess `errorLog.write('Wo', error)`. Still bleiben dürfen nur Aufräumarbeiten (temporäre Dateien löschen,
   Warteschlangen, Abbrechen) – mit kurzem Kommentar. Der Selbsttest (`selfTest` in `desktop/main.cjs`, Hilfe-Seite)
   bekommt jede neue externe Abhängigkeit (Hilfsprogramm, Rechenkern) als eigenen Punkt.
4. **Lesbarer Code:** Prettier formatiert alles (`scripts\node.cmd scripts\format.cjs`); `check.cjs` lässt unformatierten
   Code und mehr überlange Zeilen als in `scripts/long-lines-baseline.txt` nicht durch. Sprechende Namen (keine
   Ein-Buchstaben-Namen für Module), ein kurzer Kommentar zum *Warum*, eine Datei je Panel (`src/panels/`) bzw. je
   Fensterteil (`src/app/`). Reine Formatierungs-Commits in `.git-blame-ignore-revs` eintragen.
5. **Texte, die man sieht, immer zweisprachig** (Deutsch/Englisch), überall:
   - Oberfläche `src/`: `t('Deutsch','English')` bzw. `ui(…)`/`label(…)` aus `src/app-language.ts`; Skripte in
     `src/vendor/` über `StudioLabel` (dort `tr(…)`); Zahlen über `src/number-format.ts`; Namen von
     Bearbeitungsschritten (`store.change('…')`) bleiben deutsch und stehen in `src/change-labels.ts`. Editor:
     Meldungen `src/octet-notices.ts`, Bezeichnungen `src/octet-labels.ts`.
   - Hauptprozess `desktop/`: `tr(…)` aus `desktop/language.cjs` (`main.cjs`: `local(…)`); die KI antwortet in der
     Oberflächensprache.
   - Python `chemistry/`: `tr(…)` aus `chemistry/i18n.py` in Funktionen. Texte in Tabellen, die beim Import gebaut
     werden (Reaktionskatalog, Beispielstoffe), bleiben deutsch und brauchen ihr Englisch in `chemistry/texts_en.py`;
     der Worker übersetzt Antwort und Fehlertext (`i18n.localize`). Quantenchemie: Sprache im Rechenauftrag.
   - Installer `build/installer.nsh` (`StudioMessage`), Handbuch `docs/Handbuch.html` und `docs/Manual.html`.
   - Namen, die das Programm vergibt („Neues Molekül“ …), folgen der Sprache, solange niemand sie umbenennt
     (`shownName` in `src/change-labels.ts`); was der Selbsttest anzeigt, wird nach einem Sprachwechsel neu erzeugt.
   - Prüfung: Oberflächentests `14-language` (Start auf Englisch) und `16-language-switch` (Umschalten in den
     Einstellungen im laufenden Programm); beide melden deutsche Reste. Die Startsprache einer
     neuen Installation folgt Windows; die Tests setzen Deutsch fest (`--lang=de-DE`).
6. **Editor-Fork:** Studio-Änderungen in `octet/` mit `// Studio:` kennzeichnen und in `octet/STUDIO-FORK.md` die Dateiliste pflegen.
   Die Zahl bekannter Typfehler im Fork (`scripts/octet-type-baseline.txt`) darf nur sinken.
7. **Keine Nutzerdaten** in `extraResources` oder ins Repository (Projekte, API-Schlüssel, Modellinstallationen).
8. **Änderungsprotokoll:** jede Änderung in `CHANGELOG.md` eintragen.

## 4. Neue Version veröffentlichen
1. `version` in `package.json` erhöhen (die Programmversion wird daraus gelesen). `build.appId` nie ändern.
2. `CHANGELOG.md` ergänzen (ein Abschnitt je Version; er wird zum Text des Releases), `docs/Handbuch.html` und
   `docs/Manual.html` bei neuen Funktionen anpassen.
3. `scripts\node.cmd scripts\check.cjs`, dann `vite build`, dann electron-builder (siehe Abschnitt 2). Bei geänderten
   KI-Modellen auch das Zusatz-Setup.
4. `scripts\node.cmd scripts\check.cjs --release`: alle Prüfungen gegen das gebaute Programm (`release\win-unpacked`).
   Ohne „Alle Prüfungen bestanden.“ wird nicht veröffentlicht. Danach Installation und Update von der Vorversion auf
   einem Testkonto prüfen.
5. `scripts\node.cmd scripts\release-manifest.cjs`: trägt die Version mit ihrem Abschnitt aus `CHANGELOG.md` in die
   Versionsliste `updates/molecule-studio-updates.json` ein, packt nur geänderte Programmteile
   (`release\components\`) und schreibt die Liste der hochzuladenden Dateien (`release\upload-list.txt`). Mit
   `--complete` enthält das Release alle Programmteile selbst und braucht kein älteres Release (Neuanfang, so bei
   5.6.8); spätere Versionen verweisen höchstens bis dorthin zurück.
   `scripts\node.cmd scripts\release-notes.cjs` schreibt den Text des Releases (`release\release-notes-<version>.md`).
   Die README verlinkt nie direkt auf eine Programmdatei, nur auf die Releases-Seite (Regel von GitHub).
6. Release auf GitHub mit diesen Dateien anlegen; die Versionsliste muss im **neuesten** Release liegen. Updates prüft
   das Programm über `updateFeed` in `package.json`; ist GitHub nicht erreichbar, fragt es einen Ersatzserver, dessen
   Versionsliste mit Ed25519 signiert ist (`desktop/feed-signature.cjs`, öffentlicher Schlüssel `updateFeedKey`).

Nie ein veröffentlichtes Setup ersetzen, ohne die Versionsliste neu zu erzeugen: Die Prüfsummen müssen passen, sonst
verwirft das Programm den Download. Testen ohne Server: `MOLECULE_STUDIO_TEST=1` und
`MOLECULE_STUDIO_UPDATE_FEED=http://127.0.0.1:…` (siehe `tests/updates.test.cjs`, `tests/e2e/13-updates-fallback.e2e.cjs`).

## 5. Bekannte Grenzen und offene Punkte
Fachliche Grenzen stehen in `README.md`, Änderungen je Version in `CHANGELOG.md`.
