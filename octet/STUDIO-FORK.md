# Octet Draw – Molecule-Studio-Fork

Dieser Ordner ist der Zeichen-Editor von Molecule Studio. Er ist ein **Fork** von
[Octet Draw](https://github.com/SamChemMan/Octet-Draw) (Sam Ellis, Apache-2.0),
Upstream-Commit `6395bd582d2c5ba9404e9ddaf175e52e2a9f387c` (Octet 1.1.2, übernommen am 23.11.2026; davor `934719a` = 1.1.1).

## Warum ein Fork?
Bis 5.3.5 wurde der unveränderte Upstream-Quelltext beim Bauen per Textersetzung angepasst
(`research/octet/*-patch.ts`, ≈ 180 KB `replace('alt','neu')`). Das war schwer zu lesen, brach bei jeder
Upstream-Änderung und ließ Übersetzungen lückenhaft. Seit 5.4.0 stehen die Anpassungen direkt im Quelltext.
Der Umbau wurde geprüft: Der Haupt-Bundle ist mit dem alten Build byte-identisch. Nur der Layout-Worker
der Namensvorschau benutzt jetzt dieselbe angepasste Darstellung wie die Zeichenfläche.

## Was ist angepasst?
Gegenüber Upstream geändert (Studio-Erweiterungen, Übersetzung, Einbettung):

`brand/tokens.css`, `src/Actions.tsx`, `src/cdxml.ts`, `src/check.ts`, `src/ColourPicker.tsx`, `src/Dialog.tsx`,
`src/edit.ts`, `src/editor.css` (in `@scope (.octet-surface, .studio-octet-overlay)` gekapselt), `src/Editor.tsx`,
`src/Fields.tsx`, `src/file.ts`, `src/Menu.tsx`, `src/Properties.tsx`, `src/proprows.ts`, `src/reaction.ts`,
`src/render.ts`, `src/selectcolour.ts`, `src/settings.ts`, `src/SettingsWindow.tsx`, `src/Spectrum.tsx`,
`src/TemplateLibrary.tsx`, `src/tools.tsx`; seit 1.1.2 auch `src/experiment.ts`, `src/riskassess.ts` (Seitentexte in der
Programmsprache), `src/GlideLayer.tsx` (Typangabe), `src/library.ts`, `src/MassSpec.tsx`, `src/nmr.ts`, `src/Spectrum.tsx`,
`src/SettingsWindow.tsx`; seit 23.11.2026 `src/crashlog.ts` (Fehlerberichte ins Studio-Fehlerprotokoll) und `src/seqfacts.ts` (neu, nur Studio: Kennzahlen und DNA/RNA-Werkzeuge des
Sequenz-Werkzeugs); seit 28.11.2026 `src/seqtables.ts` (neu, nur Studio: Tabellen und Formeln dazu ohne eigene Importe, damit auch der Polymer-Editor unter `../src/polymer/` sie nutzt).
In allen TypeScript-Dateien wurde außerdem ` with { type: "json" }` bei JSON-Importen entfernt (Vite-Kompatibilität).

Der Editor greift über Aliase auf Studio-Module zu (`@studio/*`, siehe `vite.config.ts`) und importiert
`../../src/bond-angles` und `../../src/arrow-docking`. Tauri-Aufrufe (`@tauri-apps/api/*`) bedient
`src/octet-platform.js`. Der Rust-Teil (`src-tauri/`) wird in Molecule Studio **nicht** gebaut. Er dient nur
als Vorlage, etwa für den EMF/EPS-Export (`src-tauri/src/vector.rs`).

## Upstream-Änderungen übernehmen
Nur die Neuerungen seit dem obigen Commit übernehmen, nie alles neu. So geht es
(zuletzt 23.11.2026 für 1.1.1 → 1.1.2: 306 Upstream-Commits, 20 Dateien mit 108 Konfliktstellen):
1. Upstream klonen (`git clone https://github.com/SamChemMan/Octet-Draw`), einen Zweig auf dem obigen Commit
   anlegen und diesen Ordner darüberkopieren (die Anleitungsdateien des Originals unverändert), committen.
2. `git merge main`: Git übernimmt alle Upstream-Änderungen, die keine Studio-Stelle berühren, von selbst.
3. Konflikte so lösen, dass Studios Verhalten bleibt (Studio-Panels statt Octets Leisten, eine Stelle je Funktion,
   Deutsch/Englisch, Studio-Felder in Dateien) und die neue Upstream-Funktion dazukommt.
4. Das Ergebnis hierher kopieren, ` with { type: "json" }` aus JSON-Importen entfernen, die Anleitungsdateien des Originals wieder entfernen, neuen Commit hier und in `../licenses/octet/NOTICE.txt` eintragen.
5. Typprüfung (`tsc -p tsconfig.octet.json`: nicht mehr Fehler als `scripts/octet-type-baseline.txt`), dann
   `scripts\node.cmd scripts\check.cjs --e2e`: alle Oberflächentests müssen wie vorher bestehen.
6. Neue Octet-Texte ins Wörterbuch (`../src/octet-labels.ts`, Meldungen `../src/octet-notices.ts`, Seiteninhalte
   `../src/octet-page-language.ts`); neue Tauri-Befehle in `../src/octet-platform.js` bedienen oder bewusst weglassen.

## Regeln
- Studio-Änderungen im Editor mit einem Kommentar `// Studio:` kennzeichnen, damit Upstream-Vergleiche leicht bleiben.
- Neue Studio-Funktionen möglichst in `../src` umsetzen und hier nur anbinden.
