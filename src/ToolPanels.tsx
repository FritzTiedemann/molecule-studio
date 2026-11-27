// The tool panel router: which panel a kind opens (ToolPanelContent), its title, the analysis tabs above it and the
// frame around it. The panels themselves live in src/panels/.
import { label as ui } from './app-language';
import { appLanguage } from './app-language';
import { PanelBoundary } from './PanelBoundary';
import { AmountsPanel } from './AmountsPanel';
import { CyclePanel } from './CyclePanel';
import { PartialCharges } from './PartialCharges';
import { AnalysisWorkspace } from './AnalysisWorkspace';
import { AnalysisOverview, AnalysisTabs, ANALYSIS_KINDS, REACTION_KINDS } from './AnalysisOverview';
import { CoordinationPanel } from './CoordinationPanel';
import { StructureHints } from './StructureHints';
import { sourceContext } from './tasks';
import { MoleculeNames as NamesPanel } from './MoleculeNames';
import { ReactionPlanner as ReactionAnalysisPanel } from './ReactionPlanner';
import { useState } from 'react';
import { store } from './store';
import { ArrowLeft, X } from 'lucide-react';
import { ThreeDPanel } from './ThreeD';
import { ProjectionPanel } from './Projections';
import type { PanelProps } from './panels/shared';
import { PropertiesWorkspace, SpectraWorkspace } from './panels/PropertiesSpectra';
import { CoefficientPanel, SchemaRolePanel, BalancePanel, MappingPanel, LayoutPanel } from './panels/SchemePanels';
import { SearchPanel, StructureSearchPanel } from './panels/SearchPanels';
import { ElementsPanel } from './panels/ElementsPanel';
import { VariantsPanel } from './panels/VariantsPanel';
import { ValidationPanel } from './panels/ValidationPanel';
import { OxidationPanel, AbbreviationsPanel, TextPanel, GeometryPanel } from './panels/DrawingPanels';
import { ExportWorkspace, ExchangePanel } from './panels/ExportPanels';
import { HistoryPanel, NewProjectPanel } from './panels/ProjectPanels';
import { SettingsPanel } from './panels/SettingsPanel';
import { HelpPanel } from './panels/HelpPanel';

export function ToolPanel(props: PanelProps) {
  return (
    <PanelBoundary
      key={props.kind + '|' + store.state.documentId + '|' + store.state.editObjectId}
      onClose={props.onClose}
    >
      <ToolPanelContent {...props} />
    </PanelBoundary>
  );
}

function ToolPanelContent(props: PanelProps) {
  const compact = [
      'oxidation',
      'geometry',
      'text',
      'abbreviations',
      'arrange',
      'hints',
      'coordination',
      'schema-role',
      'schema-coefficient',
    ].includes(props.kind),
    [localError, setLocalError] = useState('');
  if (compact)
    props = {
      ...props,
      onError: e =>
        setLocalError((e?.message || String(e)).replace(/^Error invoking remote method '[^']+': Error: /, '')),
    };
  const titles: any = {
    overview: 'Analyse',
    'schema-coefficient': 'Stöchiometrie festlegen',
    properties: 'Stoffeigenschaften',
    'schema-role': 'Rolle im Reaktionsschema',
    nmr: 'Spektren',
    cycle: 'Katalysezyklus',
    partialCharges: 'Partialladungen',
    coordination: 'Koordination prüfen',
    hints: 'Strukturhinweise',
    arrange: 'Schema anordnen',
    search: 'Suche',
    insert: 'Suche',
    templates: 'Bausteine',
    complexes: 'Komplexbausteine',
    elements: 'Periodensystem',
    variants: 'Varianten und Mesomerie',
    names: 'Namen und Identität',
    validation: 'Struktur prüfen',
    balance: 'Reaktionsbilanz',
    amounts: 'Mengen und Ausbeute',
    mapping: 'Atomzuordnung',
    oxidation: 'Oxidationszahlen',
    abbreviations: 'Kurzgruppen',
    structureSearch: 'Struktur- und Teilstruktursuche',
    export: 'Zeichnung exportieren',
    exchange: ui('Chemiedateien', 'Chemical files'),
    history: 'Projektverlauf',
    settings: 'Einstellungen',
    help: 'Hilfe',
    newProject: 'Neues Projekt',
    text: 'Text und Bedingungen',
    layout: 'Schema-Layouts',
    geometry: 'Geometrie',
    analysis: 'Reaktion untersuchen',
    mechanism: 'Reaktion untersuchen',
    projections: 'Fischer, Newman und Ringansichten',
    '3d': '3D, Orbitale und Oberflächenpotential',
  };
  const english = appLanguage() === 'en';
  const englishTitles: Record<string, string> = {
    overview: 'Analysis',
    'schema-coefficient': 'Set stoichiometry',
    cycle: 'Catalytic cycle',
    hints: 'Structure warnings',
    arrange: 'Arrange scheme',
    exchange: 'Chemical files',
    text: 'Text and conditions',
    geometry: 'Geometry',
    'schema-role': 'Reaction role',
    properties: 'Properties',
    nmr: 'Spectra',
    partialCharges: 'Partial charges',
    coordination: 'Check coordination',
    search: 'Search',
    insert: 'Search',
    templates: 'Templates',
    complexes: 'Coordination templates',
    elements: 'Periodic table',
    variants: 'Variants and resonance',
    names: 'Names and identity',
    validation: 'Check structure',
    balance: 'Reaction balance',
    amounts: 'Quantities and yield',
    mapping: 'Atom mapping',
    oxidation: 'Oxidation states',
    abbreviations: 'Abbreviations',
    structureSearch: 'Structure and substructure search',
    export: 'Export drawing',
    history: 'Project history',
    settings: 'Settings',
    help: 'Help',
    newProject: 'New project',
    layout: 'Scheme layouts',
    analysis: 'Analyse reaction',
    mechanism: 'Analyse reaction',
    projections: 'Fischer, Newman and ring views',
    '3d': '3D, orbitals and surface potential',
  };
  const back = english ? 'Back to drawing' : 'Zur Zeichnung';
  const component =
    props.kind === 'schema-coefficient' ? (
      <CoefficientPanel {...props} />
    ) : props.kind === 'schema-role' ? (
      <SchemaRolePanel />
    ) : ['3d', 'projections', 'partialCharges'].includes(props.kind) && !store.graph ? (
      <p className="hint">
        {ui('Im Schema zuerst ein Molekül per Doppelklick öffnen.', 'Select a molecule in the scheme to analyse it.')}
      </p>
    ) : props.kind === 'overview' ? (
      <AnalysisOverview {...props} />
    ) : props.kind === 'properties' ? (
      <PropertiesWorkspace {...props} />
    ) : props.kind === 'nmr' ? (
      <SpectraWorkspace {...props} />
    ) : props.kind === 'cycle' ? (
      <CyclePanel {...props} />
    ) : props.kind === 'partialCharges' ? (
      <PartialCharges {...props} />
    ) : props.kind === 'coordination' ? (
      <CoordinationPanel {...props} />
    ) : props.kind === 'hints' ? (
      <StructureHints {...props} />
    ) : props.kind === 'search' || props.kind === 'insert' ? (
      <SearchPanel {...props} />
    ) : props.kind === 'elements' ? (
      <ElementsPanel {...props} />
    ) : props.kind === 'variants' ? (
      <VariantsPanel {...props} />
    ) : props.kind === 'names' ? (
      <NamesPanel {...props} />
    ) : props.kind === 'validation' ? (
      <ValidationPanel {...props} />
    ) : props.kind === 'balance' ? (
      <BalancePanel {...props} />
    ) : props.kind === 'amounts' ? (
      <AmountsPanel {...props} />
    ) : props.kind === 'mapping' ? (
      <MappingPanel {...props} />
    ) : props.kind === 'oxidation' ? (
      <OxidationPanel {...props} />
    ) : props.kind === 'abbreviations' ? (
      <AbbreviationsPanel {...props} />
    ) : props.kind === 'structureSearch' ? (
      <StructureSearchPanel {...props} />
    ) : props.kind === 'export' ? (
      <ExportWorkspace {...props} key={props.data?.tab || 'graphic'} />
    ) : props.kind === 'exchange' ? (
      <ExchangePanel {...props} />
    ) : props.kind === 'history' ? (
      <HistoryPanel {...props} />
    ) : props.kind === 'settings' ? (
      <SettingsPanel
        {...props}
        key={props.data?.returnToReaction || props.data?.returnPanel ? 'assistant' : props.data?.tab || 'general'}
      />
    ) : props.kind === 'newProject' ? (
      <NewProjectPanel {...props} />
    ) : props.kind === 'text' ? (
      <TextPanel {...props} />
    ) : props.kind === 'layout' ? (
      <LayoutPanel {...props} />
    ) : props.kind === 'geometry' ? (
      <GeometryPanel {...props} />
    ) : ['analysis', 'mechanism'].includes(props.kind) ? (
      <ReactionAnalysisPanel {...props} />
    ) : props.kind === 'projections' ? (
      <ProjectionPanel {...props} />
    ) : props.kind === '3d' ? (
      <ThreeDPanel key={sourceContext().stamp} {...props} />
    ) : (
      <HelpPanel {...props} />
    );
  return (
    <section className={'workbench workbench-' + props.kind} onClickCapture={() => localError && setLocalError('')}>
      <header>
        <div>
          <h1>{(english ? englishTitles[props.kind] : titles[props.kind]) || (english ? 'Tool' : 'Werkzeug')}</h1>
        </div>
        <button
          aria-label={compact ? (english ? 'Close dialog' : 'Dialog schließen') : back}
          title={compact ? ui('Schließen', 'Close') : undefined}
          onClick={props.onClose}
        >
          {compact ? <X size={16} /> : <ArrowLeft size={16} />}
          {back}
        </button>
      </header>
      {!compact &&
        (ANALYSIS_KINDS.has(props.kind) || (REACTION_KINDS.has(props.kind) && store.state.kind === 'schema')) && (
          <AnalysisTabs
            kind={props.data?.chooseFor || props.kind}
            onNavigate={props.onNavigate}
            onClose={props.onClose}
            onNotice={props.onNotice}
            octet={props.octet}
          />
        )}
      {localError && (
        <div className="dialog-error" role="alert">
          {localError}
        </div>
      )}
      <AnalysisWorkspace kind={props.kind}>{component}</AnalysisWorkspace>
    </section>
  );
}

// Kept for the files that import these from here.
export { useJob, Busy, StructureCard, sceneItems } from './panels/shared';
export type { PanelProps } from './panels/shared';
