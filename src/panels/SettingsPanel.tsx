// Einstellungen: the sections of the settings page.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { StudioSwitch } from '../StudioSwitch';
import { appLanguage, label, setAppLanguage } from '../app-language';
import { EditorPane } from '../EditorPane';
import { flushAnalyses } from '../analysis-results';
import { StorageSettings } from '../StorageSettings';
import { UpdateSettings } from '../Updates';
import { studioVersion } from '../version';
import { AISettings } from '../AISettings';
import { useState, useSyncExternalStore } from 'react';
import { store } from '../store';
import { Field } from '../App';
import type { PanelProps } from './shared';

const settingsSections = [
  ['general', 'Allgemein', 'General'],
  ['document', 'Zeichenstil und Seite', 'Drawing style and page'],
  ['drawing', 'Zeichenwerkzeuge', 'Drawing tools'],
  ['warnings', 'Strukturhinweise', 'Structure warnings'],
  ['appearance', 'Farben', 'Colours'],
  ['keys', 'Tastatur', 'Keyboard'],
  ['dictionary', 'Wörterbuch', 'Dictionary'],
  ['files', 'Zwischenablage und Online', 'Clipboard and online'],
  ['pro', 'Erweitert', 'Advanced'],
  ['assistant', 'KI', 'AI'],
  ['storage', 'Speicher', 'Storage'],
  ['updates', 'Updates', 'Updates'],
];

// The programs and data Molecule Studio uses: area, then what (German, English). Each keeps its own licence (the folder
// "licenses" of the program, listed in licenses/LIESMICH.txt and licenses/components.json).
const EXTERNAL_TOOLS: [string, string, string, string][] = [
  [
    'Zeichen-Editor',
    'Drawing editor',
    'Octet Draw 1.1.2 (Sam Ellis) mit Indigo (EPAM)',
    'Octet Draw 1.1.2 (Sam Ellis) with Indigo (EPAM)',
  ],
  ['Chemie-Berechnungen', 'Chemistry calculations', 'RDKit, NumPy, SciPy (Python)', 'RDKit, NumPy, SciPy (Python)'],
  [
    'Name ↔ Struktur',
    'Name ↔ structure',
    'OPSIN (Java), Octets Namenswörterbuch',
    "OPSIN (Java), Octet's name dictionary",
  ],
  ['NMR-Vorhersage', 'NMR prediction', 'Daten aus nmrshiftdb2', 'Data from nmrshiftdb2'],
  ['Orbitale und Potential', 'Orbitals and potential', 'Psi4', 'Psi4'],
  ['3D-Ansicht', '3D view', '3Dmol.js', '3Dmol.js'],
  [
    'Polymere: Kennzahlen und Analysen',
    'Polymers: key figures and analyses',
    'Atommassen IUPAC 2021; pKa-Werte nach EMBOSS; ε₂₈₀ nach Pace et al. 1995; Hydropathie nach Kyte und ' +
      'Doolittle 1982; DNA/RNA-Geometrie nach Olson et al. 2001',
    'Atomic masses IUPAC 2021; pKa values after EMBOSS; ε₂₈₀ after Pace et al. 1995; hydropathy after Kyte and ' +
      'Doolittle 1982; DNA/RNA geometry after Olson et al. 2001',
  ],
  [
    'Proteinstruktur-Modell (optional)',
    'Protein structure model (optional)',
    'ESMFold v1 (Meta, MIT) mit PyTorch und Hugging Face Transformers – getrennt herunterladbar',
    'ESMFold v1 (Meta, MIT) with PyTorch and Hugging Face Transformers – downloaded separately',
  ],
  ['KI-Zusatz (optional)', 'AI add-on (optional)', 'FlowER, Qwen3 mit llama.cpp', 'FlowER, Qwen3 with llama.cpp'],
  [
    'Online, nur auf Wunsch',
    'Online, only on request',
    'PubChem, ChEMBL; Suchlinks zu Reaxys, SciFinder, Google Scholar und Google Patents',
    'PubChem, ChEMBL; search links to Reaxys, SciFinder, Google Scholar and Google Patents',
  ],
  [
    'Polymere online, nur auf Wunsch',
    'Polymers online, only on request',
    'UniProt (CC BY 4.0), RCSB PDB mit Sequenz- und Struktursuche (CC0), AlphaFold DB (CC BY 4.0), ENA, ' +
      'RNAcentral (CC0); ESMFold-Vorhersage beim ESM Atlas (Meta)',
    'UniProt (CC BY 4.0), RCSB PDB with sequence and structure search (CC0), AlphaFold DB (CC BY 4.0), ENA, ' +
      'RNAcentral (CC0); ESMFold prediction at the ESM Atlas (Meta)',
  ],
  ['Programmrahmen', 'Program framework', 'Electron (Chromium), React', 'Electron (Chromium), React'],
];

function ExternalTools() {
  const english = appLanguage() === 'en';
  return (
    <>
      <h2>{label('Externe Programme und Daten', 'External programs and data')}</h2>
      <p className="hint">
        {label(
          'Molecule Studio nutzt diese Programme und Daten anderer. Jede Komponente behält ihre eigene Lizenz.',
          'Molecule Studio uses these programs and data by others. Each component keeps its own licence.',
        )}
      </p>
      <dl className="external-tools">
        {EXTERNAL_TOOLS.map(([areaDe, areaEn, whatDe, whatEn]) => (
          <div key={areaEn}>
            <dt>{english ? areaEn : areaDe}</dt>
            <dd>{english ? whatEn : whatDe}</dd>
          </div>
        ))}
      </dl>
      <button onClick={() => window.studio.helpOpen('licenses')}>{label('Lizenzen öffnen …', 'Open licences…')}</button>
    </>
  );
}

export function SettingsPanel(p: PanelProps) {
  const [tab, setTab] = useState(
    p.data?.returnToReaction || p.data?.returnPanel ? 'assistant' : p.data?.tab || 'general',
  );
  const s = useSyncExternalStore(store.subscribe, store.snapshot);
  const set = (key: string, value: any) =>
    store.change('Einstellung ändern', doc => (doc.settings[key] = value), false);
  const drawing = !!(store.molecule || store.reaction);
  return (
    <div className="studio-settings">
      <nav aria-label={label('Einstellungsbereiche', 'Settings sections')}>
        {settingsSections.map(([id, de, en]) => (
          <button key={id} aria-current={id === tab ? 'page' : undefined} onClick={() => setTab(id)}>
            {label(de, en)}
          </button>
        ))}
      </nav>
      <div className="settings-content" key={tab}>
        {tab === 'general' ? (
          <section>
            <h2>{label('Oberfläche', 'Appearance')}</h2>
            <Field label={appLanguage() === 'en' ? 'Language' : 'Sprache'}>
              <select
                value={appLanguage() === 'en' ? 'en' : 'de'}
                onChange={e => setAppLanguage(e.target.value === 'en' ? 'en' : 'de')}
              >
                <option value="de">Deutsch</option>
                <option value="en">English</option>
              </select>
            </Field>
            <Field label={appLanguage() === 'en' ? 'Theme' : 'Farbschema'}>
              <select value={s.document.settings.theme || 'light'} onChange={e => set('theme', e.target.value)}>
                <option value="light">{label('Hell', 'Light')}</option>
                <option value="dark">{label('Dunkel', 'Dark')}</option>
                <option value="system">System</option>
              </select>
            </Field>
            <StudioSwitch
              label={label('Zeichnung neben Analysen anzeigen', 'Show drawing beside analyses')}
              on={s.document.settings.analysisSplit !== false}
              onChange={on => set('analysisSplit', on)}
              showLabel
            />
            <ExternalTools />
            <h2>{label('Version und Updates', 'Version and updates')}</h2>
            <p>Molecule Studio {studioVersion}</p>
            <button onClick={() => setTab('updates')}>{label('Nach Updates suchen …', 'Check for updates…')}</button>
          </section>
        ) : tab === 'updates' ? (
          <UpdateSettings
            onError={p.onError}
            onNotice={p.onNotice}
            beforeInstall={async () => {
              await flushAnalyses();
              if (!store.state.dirty) return true;
              const choice = await window.studio.closeDecision();
              if (choice === 2) return false;
              return choice === 1 || !!(await p.onSave());
            }}
          />
        ) : tab === 'assistant' ? (
          <AISettings {...p} />
        ) : tab === 'storage' ? (
          <StorageSettings {...p} />
        ) : drawing ? (
          <fieldset disabled={tab === 'document' && s.readonly}>
            <EditorPane kind="settings" section={tab} register={p.setOctetPane} />
          </fieldset>
        ) : (
          <p>
            {label(
              'Öffne eine Zeichnung, um diese Einstellungen zu bearbeiten.',
              'Open a drawing to edit these settings.',
            )}
          </p>
        )}
      </div>
    </div>
  );
}
