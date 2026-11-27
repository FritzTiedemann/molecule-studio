// Hilfe (?, F1): how the window is organised, shortcuts, manual, error log and self-test.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { report } from '../error-report';
import { studioVersion } from '../version';
import { useEffect, useState } from 'react';
import { chem } from '../core';
import { store } from '../store';
import type { PanelProps } from './shared';

// Examples to try (their only place in the program): each one adds a drawing to the open project and names what to
// try with it.
const EXAMPLES = [
  {
    de: 'Aspirin',
    en: 'Aspirin',
    smiles: 'CC(=O)Oc1ccccc1C(=O)O',
    tryDe: 'Analyse: Überblick und Spektren',
    tryEn: 'Analysis: overview and spectra',
  },
  {
    de: 'Benzol',
    en: 'Benzene',
    smiles: 'c1ccccc1',
    tryDe: 'Analyse → 3D → Orbitale',
    tryEn: 'Analysis → 3D → orbitals',
  },
  {
    de: 'β-D-Glucose',
    en: 'β-D-Glucose',
    smiles: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O',
    tryDe: 'Analyse → Mehr → Fischer, Newman und Ringe (Haworth)',
    tryEn: 'Analysis → More → Fischer, Newman and rings (Haworth)',
  },
];
// An esterification as a scheme: starting materials, arrow, products.
const SCHEME = {
  de: 'Veresterung',
  en: 'Esterification',
  left: [
    ['Essigsäure', 'Acetic acid', 'CC(=O)O'],
    ['Ethanol', 'Ethanol', 'CCO'],
  ],
  right: [
    ['Ethylacetat', 'Ethyl acetate', 'CCOC(C)=O'],
    ['Wasser', 'Water', 'O'],
  ],
};

async function addExampleMolecule(example: (typeof EXAMPLES)[number]) {
  const r = await chem('import', { text: example.smiles });
  store.addMolecule(ui(example.de, example.en), r.graph);
}

async function addExampleScheme() {
  const objects: any[] = [];
  let x = 100;
  // Structures side by side by their drawn width, with plus signs between them; roles set as in the reaction planner.
  const place = async (rows: string[][], role: 'reactant' | 'product') => {
    for (const [i, [de, en, smiles]] of rows.entries()) {
      if (i) {
        objects.push({ id: 'example-plus-' + i + role, kind: 'symbol', type: 'plus', text: '+', x: x + 20, y: 200 });
        x += 70;
      }
      const graph = (await chem('import', { text: smiles })).graph,
        xs = graph.atoms.map((a: any) => a.x),
        // A single atom (water) has no drawn width; its label still needs room.
        width = Math.max(Math.max(...xs) - Math.min(...xs), 50);
      objects.push({
        id: 'example-' + role + i,
        kind: 'molecule',
        name: ui(de, en),
        graph,
        x: x + width / 2,
        y: 200,
        role,
        roleMode: 'manual',
        roleSource: 'manual',
        coefficient: 1,
      });
      x += width + 70;
    }
  };
  await place(SCHEME.left, 'reactant');
  objects.push({ id: 'example-arrow', kind: 'symbol', type: 'arrow', x, y: 200, x2: x + 120, y2: 200 });
  x += 170;
  await place(SCHEME.right, 'product');
  store.addReaction(ui(SCHEME.de, SCHEME.en));
  store.replaceReaction({ ...store.reaction!, objects }, 'Beispiel einsetzen', false);
}
export function HelpPanel(p: PanelProps) {
  const keys: [string, string, string][] = [
    ['Strg+S', 'Speichern', 'Save'],
    ['Strg+Umschalt+S', 'Speichern unter', 'Save as'],
    ['Strg+O', 'Öffnen', 'Open'],
    ['Strg+N', 'Neues Projekt', 'New project'],
    ['Strg+E', 'Exportieren', 'Export'],
    ['Strg+P', 'Drucken', 'Print'],
    ['Strg+Z / Strg+Y', 'Rückgängig / Wiederholen', 'Undo / redo'],
    [
      'Strg+C / Strg+V',
      'Auswahl kopieren / einfügen (in Word und PowerPoint als Bild)',
      'Copy / paste the selection (a picture in Word and PowerPoint)',
    ],
    ['Strg+K', 'Befehl suchen', 'Find a command'],
    ['Strg+0 / Strg+1', 'Zeichnung einpassen / 100 %', 'Fit drawing / 100 %'],
    ['Strg+Umschalt+Plus / Minus / 0', 'Oberfläche größer / kleiner / normal', 'Interface larger / smaller / normal'],
    ['Strg+,', 'Einstellungen', 'Settings'],
    ['F1', 'Diese Hilfe', 'This help'],
    ['F11', 'Vollbild', 'Full screen'],
  ];
  const open = (what: string) => window.studio.helpOpen(what).catch(report('Hilfe öffnen'));
  const [selfTest, setSelfTest] = useState<any>(null),
    [testing, setTesting] = useState(false);
  const runSelfTest = (again: boolean) => {
    setTesting(true);
    window.studio
      .selfTest(again)
      .then(setSelfTest)
      .catch(report('Selbsttest'))
      .finally(() => setTesting(false));
  };
  useEffect(() => runSelfTest(false), []);
  return (
    <div className="help">
      <h2>{ui('So ist das Programm aufgebaut', 'How the window is organised')}</h2>
      <p>{ui('Jede Funktion hat genau einen Ort:', 'Every function has exactly one place:')}</p>
      <ul>
        <li>
          <b>{ui('Kopfzeile', 'Header')}</b>:{' '}
          {ui(
            'Öffnen, Speichern (▾: Neues Projekt, zuletzt geöffnet, Speichern unter, Drucken, Projektverlauf), Exportieren, Einstellungen und diese Hilfe.',
            'Open, Save (▾: new project, recent files, save as, print, project history), Export, Settings and this help.',
          )}
        </li>
        <li>
          <b>{ui('Suche, Elemente', 'Search, Elements')}</b>:{' '}
          {ui(
            'Stoffe suchen und einfügen; Elemente aus dem Periodensystem.',
            'Find and insert substances; elements from the periodic table.',
          )}
        </li>
        <li>
          <b>{ui('Palette links', 'Palette on the left')}</b>:{' '}
          {ui(
            'Zeichenwerkzeuge und alle Bausteine (Ringe, Liganden, Metallocene, Komplexe, eigene Bausteine); in Schemata unter den Formen auch DC-Platte und Tabelle. Werkzeuge zum Untersuchen (Massenspektrum, Retrosynthese, Atomzuordnung von Hand) starten aus Analyse → Mehr und Reaktion.',
            'Drawing tools and all templates (rings, ligands, metallocenes, complexes, your own templates); in schemes the shapes also hold TLC plate and table. Analysis tools (mass spectrum, retrosynthesis, atom mapping by hand) start from Analysis → More and Reaction.',
          )}
        </li>
        <li>
          <b>{ui('Analyse', 'Analysis')}</b>:{' '}
          {ui(
            'alle Untersuchungen einer Struktur als Reiter: Überblick, Eigenschaften, Spektren, 3D, Namen, Prüfung, unter „Mehr“ Partialladungen, Varianten, Fischer/Newman, Oxidationszahlen und Koordination. In einem Schema gilt die Analyse der markierten Struktur.',
            'every analysis of a structure as a tab: overview, properties, spectra, 3D, names, check; under “More” partial charges, variants, Fischer/Newman, oxidation states and coordination. In a scheme it applies to the selected structure.',
          )}
        </li>
        <li>
          <b>{ui('Reaktion', 'Reaction')}</b> ({ui('nur in Schemata', 'schemes only')}):{' '}
          {ui(
            'Reaktion und Mechanismus, Bilanz, Mengen und Ausbeute, Atomzuordnung.',
            'reaction and mechanism, balance, quantities and yield, atom mapping.',
          )}
        </li>
        <li>
          <b>{ui('Zeichnung', 'Drawing')}</b>:{' '}
          {ui(
            'anordnen, Ansicht (Raster, implizite H, Aromatenkreis …) und Zeichenstil.',
            'arrange, view (grid, implicit H, aromatic circle…) and drawing style.',
          )}
        </li>
        <li>
          <b>KI</b>:{' '}
          {ui(
            'steckt in den Reitern, in denen sie hilft: Prüfung, Namen, Partialladungen und Reaktion. Einrichten unter Einstellungen → KI.',
            'sits in the tabs where it helps: check, names, partial charges and reaction. Set it up under Settings → AI.',
          )}
        </li>
        <li>
          <b>{ui('Rechtsklick', 'Right-click')}</b>:{' '}
          {ui(
            'nur, was auf das Angeklickte wirkt: bearbeiten, drehen, anordnen, Darstellung, Kopieren als SMILES/InChI, löschen. Analysen und Suche stehen in der Leiste.',
            'only what acts on the clicked object: edit, turn, arrange, display, copy as SMILES/InChI, delete. Analyses and search are in the toolbar.',
          )}
        </li>
        <li>
          <b>{ui('Breiten', 'Widths')}</b>:{' '}
          {ui(
            'Die Trennlinien zwischen Projektleiste, Zeichnung und Seitenbereich lassen sich ziehen; Doppelklick stellt die Standardbreite wieder her.',
            'Drag the dividers between project sidebar, drawing and side panel; double-click restores the default width.',
          )}
        </li>
      </ul>
      <h2>{ui('Zeichnen', 'Drawing')}</h2>
      <p>
        {ui(
          'Die Palette links auf der Zeichenfläche enthält Bindungen, Ringe, Pfeile und weitere Werkzeuge. Klicke ein aktives Werkzeug erneut an oder halte es gedrückt, um Varianten zu sehen.',
          'The palette on the left of the canvas holds bonds, rings, arrows and more. Click an active tool again or hold it to see variants.',
        )}
      </p>
      <h2>{ui('Tastenkürzel', 'Keyboard shortcuts')}</h2>
      <table className="help-keys">
        <tbody>
          {keys.map(([key, de, en]) => (
            <tr key={key}>
              <td>
                <kbd>{key}</kbd>
              </td>
              <td>{ui(de, en)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>{ui('Selbsttest', 'Self-test')}</h2>
      <p className="hint">
        {ui(
          'Prüft die Teile, auf die das Programm angewiesen ist, ohne die Zwischenablage oder Dateien zu verändern. Probleme stehen zusätzlich im Fehlerprotokoll.',
          'Checks the parts the program relies on without changing the clipboard or files. Problems also go to the error log.',
        )}
      </p>
      {selfTest ? (
        <ul className="self-test">
          {selfTest.results.map((r: any) => (
            <li key={r.name} className={r.ok ? 'ok' : 'bad'}>
              <b>
                {r.ok ? '✓' : '✗'} {r.name}
              </b>{' '}
              · {r.detail}
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">{ui('Wird geprüft …', 'Checking…')}</p>
      )}
      <div className="button-row">
        <button disabled={testing} onClick={() => runSelfTest(true)}>
          {testing ? ui('Wird geprüft …', 'Checking…') : ui('Erneut prüfen', 'Check again')}
        </button>
      </div>
      <h2>{ui('Beispiele zum Ausprobieren', 'Examples to try')}</h2>
      <p>
        {ui(
          'Jedes Beispiel kommt als neue Zeichnung in das geöffnete Projekt.',
          'Each example is added to the open project as a new drawing.',
        )}
      </p>
      <ul className="help-examples">
        {EXAMPLES.map(example => (
          <li key={example.de}>
            <button onClick={() => addExampleMolecule(example).then(p.onClose).catch(p.onError)}>
              {ui(example.de, example.en)}
            </button>{' '}
            <span className="hint">{ui(example.tryDe, example.tryEn)}</span>
          </li>
        ))}
        <li>
          <button onClick={() => addExampleScheme().then(p.onClose).catch(p.onError)}>
            {ui('Veresterung (Reaktionsschema)', 'Esterification (reaction scheme)')}
          </button>{' '}
          <span className="hint">
            {ui('Reaktion: Bilanz, Mengen, Mechanismus', 'Reaction: balance, amounts, mechanism')}
          </span>
        </li>
      </ul>
      <h2>{ui('Weitere Hilfe', 'More help')}</h2>
      <div className="button-row">
        <button onClick={() => open('manual')}>{ui('Handbuch öffnen', 'Open manual')}</button>
        <button onClick={() => open('errorLog')}>{ui('Fehlerprotokoll anzeigen', 'Show error log')}</button>
      </div>
      <p className="hint">
        Molecule Studio {studioVersion}.{' '}
        {ui('Updates findest du unter Einstellungen → Updates.', 'Updates are under Settings → Updates.')}
      </p>
      <h2>{ui('Zeichenkern', 'Drawing engine')}</h2>
      <p>
        {ui(
          'Molecule Studio verwendet Octet Draw von Sam Ellis, lizenziert unter Apache 2.0.',
          'Molecule Studio uses Octet Draw by Sam Ellis, licensed under Apache 2.0.',
        )}
      </p>
    </div>
  );
}
