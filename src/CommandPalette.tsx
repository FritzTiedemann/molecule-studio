// Command palette (Ctrl+K): finds every panel and command by name and opens it in its one place in the window.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { label as t } from './app-language';
import { store } from './store';
import './command-palette.css';

type Context = 'molecule' | 'scheme' | 'drawing' | 'any';
type Command = {
  id: string;
  de: string;
  en: string;
  group: [string, string];
  context: Context;
  panel?: string;
  action?: string;
  keys?: string;
};

const ANALYSE: [string, string] = ['Untersuchen', 'Analyse'],
  CHEMIE: [string, string] = ['Chemie', 'Chemistry'],
  DARSTELLUNG: [string, string] = ['Darstellung', 'Display'];
const KI: [string, string] = ['KI', 'AI'];
const SCHEMA: [string, string] = ['Schema', 'Scheme'],
  DATEI: [string, string] = ['Datei', 'File'],
  BEARBEITEN: [string, string] = ['Bearbeiten', 'Edit'],
  HILFE: [string, string] = ['Hilfe', 'Help'];

const COMMANDS: Command[] = [
  { id: 'elements', de: 'Periodensystem', en: 'Periodic table', group: CHEMIE, context: 'molecule', panel: 'elements' },
  { id: 'search', de: 'Stoff suchen', en: 'Find a substance', group: CHEMIE, context: 'molecule', panel: 'search' },
  {
    id: 'reaction',
    de: 'Reaktion und Mechanismus (auch mit KI)',
    en: 'Reaction and mechanism (also with AI)',
    group: SCHEMA,
    context: 'scheme',
    panel: 'analysis',
  },
  {
    id: 'overview',
    de: 'Analyse: Überblick (Formel, Masse, Prüfung, Kennzahlen)',
    en: 'Analysis: overview (formula, mass, check, key figures)',
    group: ANALYSE,
    context: 'molecule',
    panel: 'overview',
  },
  {
    id: 'names',
    de: 'Namen und Identität',
    en: 'Names and identity',
    group: ANALYSE,
    context: 'molecule',
    panel: 'names',
  },
  {
    id: 'properties',
    de: 'Eigenschaften (Masse, logP, Lipinski …)',
    en: 'Properties (mass, logP, Lipinski…)',
    group: ANALYSE,
    context: 'molecule',
    panel: 'properties',
  },
  {
    id: 'validation',
    de: 'Strukturprüfung (auch mit KI)',
    en: 'Structure check (also with AI)',
    group: ANALYSE,
    context: 'molecule',
    panel: 'validation',
  },
  { id: 'hints', de: 'Strukturhinweise', en: 'Structure hints', group: ANALYSE, context: 'molecule', panel: 'hints' },
  {
    id: 'nmr',
    de: 'Spektren (NMR, IR, MS)',
    en: 'Spectra (NMR, IR, MS)',
    group: ANALYSE,
    context: 'molecule',
    panel: 'nmr',
  },
  {
    id: '3d',
    de: '3D, Orbitale und Potential',
    en: '3D, orbitals and potential',
    group: ANALYSE,
    context: 'molecule',
    panel: '3d',
  },
  {
    id: 'oxidation',
    de: 'Oxidationszahlen',
    en: 'Oxidation states',
    group: ANALYSE,
    context: 'molecule',
    panel: 'oxidation',
  },
  {
    id: 'partialCharges',
    de: 'Partialladungen δ+ δ−',
    en: 'Partial charges δ+ δ−',
    group: ANALYSE,
    context: 'molecule',
    panel: 'partialCharges',
  },
  {
    id: 'variants',
    de: 'Varianten und Mesomerie',
    en: 'Variants and resonance',
    group: ANALYSE,
    context: 'molecule',
    panel: 'variants',
  },
  {
    id: 'coordination',
    de: 'Koordination prüfen',
    en: 'Check coordination',
    group: ANALYSE,
    context: 'molecule',
    panel: 'coordination',
  },
  {
    id: 'structureSearch',
    de: 'Teilstruktursuche',
    en: 'Substructure search',
    group: CHEMIE,
    context: 'molecule',
    panel: 'structureSearch',
  },
  { id: 'geometry', de: 'Geometrie', en: 'Geometry', group: DARSTELLUNG, context: 'molecule', panel: 'geometry' },
  {
    id: 'abbreviations',
    de: 'Kurzgruppen',
    en: 'Abbreviations',
    group: DARSTELLUNG,
    context: 'molecule',
    panel: 'abbreviations',
  },
  {
    id: 'projections',
    de: 'Fischer-, Newman- und Ringprojektionen',
    en: 'Fischer, Newman and ring projections',
    group: ANALYSE,
    context: 'molecule',
    panel: 'projections',
  },
  { id: 'balance', de: 'Reaktionsbilanz', en: 'Reaction balance', group: SCHEMA, context: 'scheme', panel: 'balance' },
  {
    id: 'amounts',
    de: 'Mengen und Ausbeute',
    en: 'Amounts and yield',
    group: SCHEMA,
    context: 'scheme',
    panel: 'amounts',
  },
  { id: 'mapping', de: 'Atomzuordnung', en: 'Atom mapping', group: SCHEMA, context: 'scheme', panel: 'mapping' },
  {
    id: 'ai-settings',
    de: 'KI einrichten und aktualisieren (Einstellungen → KI)',
    en: 'Set up and update AI (Settings → AI)',
    group: KI,
    context: 'any',
    action: 'aiSettings',
  },
  {
    id: 'export',
    de: 'Abbildung exportieren',
    en: 'Export figure',
    group: DATEI,
    context: 'drawing',
    panel: 'export',
    keys: 'Strg+E',
  },
  {
    id: 'copyPicture',
    de: 'Bild für Word/PowerPoint kopieren',
    en: 'Copy picture for Word/PowerPoint',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copyPicture',
  },
  {
    id: 'copy_smiles',
    de: 'SMILES kopieren',
    en: 'Copy SMILES',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copy_smiles',
  },
  {
    id: 'copy_inchi',
    de: 'InChI kopieren',
    en: 'Copy InChI',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copy_inchi',
  },
  {
    id: 'copy_mol',
    de: 'MOL-Datei kopieren',
    en: 'Copy MOL file',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copy_mol',
  },
  {
    id: 'insert_file',
    de: 'Zeichnung oder Bild aus Datei einfügen …',
    en: 'Insert drawing or picture from file…',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'insert_file',
  },
  {
    id: 'mass_spec',
    de: 'Massenspektrum der ganzen Struktur',
    en: 'Mass spectrum of the whole structure',
    group: ANALYSE,
    context: 'drawing',
    action: 'mass_spec',
  },
  {
    id: 'copy_helm',
    de: 'Peptid- oder Nukleinsäurekette als HELM kopieren',
    en: 'Copy peptide or nucleic acid chain as HELM',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copy_helm',
  },
  {
    id: 'copy_fasta',
    de: 'Peptid- oder Nukleinsäurekette als FASTA kopieren',
    en: 'Copy peptide or nucleic acid chain as FASTA',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'copy_fasta',
  },
  {
    id: 'more_sln',
    de: 'Als SLN kopieren',
    en: 'Copy as SLN',
    group: BEARBEITEN,
    context: 'drawing',
    action: 'more_sln',
  },
  {
    id: 'exchange',
    de: 'Chemiedateien öffnen und speichern (MOL, SDF, CDXML …)',
    en: 'Open and save chemical files (MOL, SDF, CDXML…)',
    group: DATEI,
    context: 'drawing',
    panel: 'exchange',
  },
  { id: 'print', de: 'Drucken', en: 'Print', group: DATEI, context: 'drawing', action: 'print', keys: 'Strg+P' },
  {
    id: 'zoom_fit',
    de: 'Zeichnung einpassen',
    en: 'Fit drawing',
    group: DARSTELLUNG,
    context: 'drawing',
    action: 'zoom_fit',
    keys: 'Strg+0',
  },
  { id: 'save', de: 'Speichern', en: 'Save', group: DATEI, context: 'any', action: 'save', keys: 'Strg+S' },
  {
    id: 'saveAs',
    de: 'Speichern unter …',
    en: 'Save as…',
    group: DATEI,
    context: 'any',
    action: 'saveAs',
    keys: 'Strg+Umschalt+S',
  },
  { id: 'open', de: 'Öffnen …', en: 'Open…', group: DATEI, context: 'any', action: 'open', keys: 'Strg+O' },
  {
    id: 'newProject',
    de: 'Neues Projekt',
    en: 'New project',
    group: DATEI,
    context: 'any',
    action: 'newProject',
    keys: 'Strg+N',
  },
  {
    id: 'history',
    de: 'Projektverlauf (frühere Stände)',
    en: 'Project history (earlier versions)',
    group: DATEI,
    context: 'any',
    panel: 'history',
  },
  { id: 'settings', de: 'Einstellungen', en: 'Settings', group: DATEI, context: 'any', panel: 'settings' },
  {
    id: 'updates',
    de: 'Nach Updates suchen',
    en: 'Check for updates',
    group: HILFE,
    context: 'any',
    action: 'updates',
  },
  {
    id: 'help',
    de: 'Hilfe und Tastatur',
    en: 'Help and keyboard',
    group: HILFE,
    context: 'any',
    action: 'help',
    keys: 'F1',
  },
];

function available(c: Command) {
  if (c.context === 'any') return true;
  // Molecule tools also in schemes: they analyse the selected structure. Reaction tools only in schemes.
  if (c.context === 'molecule') return !!(store.graph || store.reaction);
  if (c.context === 'scheme') return !store.graph && !!store.reaction;
  return !!(store.graph || store.reaction);
}

/** Words of the query must all appear (German, English or the group), in any order. */
function matches(c: Command, query: string) {
  const text = (c.de + ' ' + c.en + ' ' + c.group.join(' ') + ' ' + c.id).toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => text.includes(word));
}

export function CommandPalette({
  onPanel,
  onAction,
}: {
  onPanel: (name: string) => void;
  onAction: (action: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(''),
    [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const show = () => {
      setQuery('');
      setActive(0);
      setOpen(true);
    };
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        show();
      }
    };
    // Capture phase: the drawing editor must not swallow the shortcut. (The menu's Ctrl+K usually comes first.)
    window.addEventListener('keydown', key, true);
    window.addEventListener('studio-command-palette', show);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('studio-command-palette', show);
    };
  }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const results = useMemo(() => (open ? COMMANDS.filter(c => available(c) && matches(c, query)) : []), [open, query]);
  if (!open) return null;
  const close = () => {
    dialog.current?.close();
    setOpen(false);
  };
  const run = (c: Command | undefined) => {
    if (!c) return;
    close();
    if (c.panel) onPanel(c.panel);
    else if (c.action) onAction(c.action);
  };
  return (
    <dialog
      ref={dialog}
      className="command-palette"
      aria-label={t('Befehl suchen', 'Find command')}
      onCancel={e => {
        e.preventDefault();
        close();
      }}
      onKeyDown={e => e.stopPropagation()}
      onClick={e => {
        if (e.target === dialog.current) close();
      }}
    >
      <input
        autoFocus
        aria-label={t('Befehl suchen', 'Find command')}
        placeholder={t(
          'Befehl suchen, z. B. „Oxidation“, „Export“, „3D“ …',
          'Find a command, e.g. “oxidation”, “export”, “3D”…',
        )}
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive(i => Math.min(results.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(i => Math.max(0, i - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            run(results[active]);
          }
        }}
      />
      <div className="command-results" role="listbox">
        {results.map((c, i) => (
          <button
            key={c.id}
            role="option"
            aria-selected={i === active}
            className={i === active ? 'active' : undefined}
            onMouseEnter={() => setActive(i)}
            onClick={() => run(c)}
          >
            <span>{t(c.de, c.en)}</span>
            <small>
              {t(...c.group)}
              {c.keys ? ' · ' + c.keys : ''}
            </small>
          </button>
        ))}
        {!results.length && (
          <p className="hint">
            {t('Kein passender Befehl für die geöffnete Zeichnung.', 'No matching command for the open drawing.')}
          </p>
        )}
      </div>
    </dialog>
  );
}
