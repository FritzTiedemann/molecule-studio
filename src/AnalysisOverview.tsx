// The analysis areas: one strip of tabs above every structure analysis (Analyse: overview, properties, spectra, 3D,
// names, check, more) and above every analysis of a whole reaction scheme (Reaktion). Each analysis has exactly this
// one place; the AI checks sit inside their tab (check, names, partial charges, reaction), not in a menu of their own.
// The analyses keep their results in the project (src/analysis-results.ts), so switching tabs loses nothing.
// In a reaction scheme every structure tab analyses the selected structure (App.openPanel opens it for editing).
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { StructureThumb } from '@studio/octet-editor';
import { studioToOctet, structureOnly } from './octet-exchange';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { label as t, appLanguage } from './app-language';
import { store } from './store';
import { chem, clone } from './core';
import { formulaText } from './status-info';
import { ToolMenu } from './ToolMenu';
import type { PanelProps } from './ToolPanels';
import './analysis-overview.css';

type Tab = { kind: string; de: string; en: string };
export const ANALYSIS_TABS: Tab[] = [
  { kind: 'overview', de: 'Überblick', en: 'Overview' },
  { kind: 'properties', de: 'Eigenschaften', en: 'Properties' },
  { kind: 'nmr', de: 'Spektren', en: 'Spectra' },
  { kind: '3d', de: '3D', en: '3D' },
  { kind: 'names', de: 'Namen', en: 'Names' },
  { kind: 'validation', de: 'Prüfung', en: 'Check' },
];
const MORE_TABS: Tab[] = [
  { kind: 'partialCharges', de: 'Partialladungen', en: 'Partial charges' },
  { kind: 'variants', de: 'Varianten und Mesomerie', en: 'Variants and resonance' },
  { kind: 'projections', de: 'Fischer, Newman, Ringe', en: 'Fischer, Newman, rings' },
  { kind: 'oxidation', de: 'Oxidationszahlen', en: 'Oxidation states' },
  { kind: 'coordination', de: 'Koordination', en: 'Coordination' },
];
/**
 * Analyses that work on the drawing itself (Octet's tools and commands), under "Mehr" after the panels. A tool keeps
 * the drawing in full view (the panel closes) and the window shows a bar over the drawing while it is in hand
 * (src/App.tsx MODE_TEXT): the palette holds drawing tools only.
 */
type DrawingAction = { command: string; de: string; en: string; tool?: boolean };
const MORE_ACTIONS: DrawingAction[] = [
  {
    command: 'studio_tool_massspec',
    de: 'Massenspektrum (Fragmente, Isotopenmuster)',
    en: 'Mass spectrum (fragments, isotope pattern)',
    tool: true,
  },
  {
    command: 'studio_tool_fragment',
    de: 'Massenfragmentierung einzeichnen',
    en: 'Draw mass fragmentation',
    tool: true,
  },
  // Octet 1.1.2 Structure > Show Mass Spec Analysis: the panel for the selected (or largest) structure, no line drawn.
  { command: 'mass_spec', de: 'Massenspektrum der ganzen Struktur', en: 'Mass spectrum of the whole structure' },
  { command: 'show_stereo', de: 'R/S-Deskriptoren ein- oder ausblenden', en: 'Show or hide R/S descriptors' },
];
/** The same for a whole scheme (Reaktion → Mehr): Octet's synthesis and retrosynthesis cuts. */
const REACTION_ACTIONS: DrawingAction[] = [
  {
    command: 'studio_tool_retro',
    de: 'Retrosynthese: Bindungen trennen',
    en: 'Retrosynthesis: disconnect bonds',
    tool: true,
  },
  { command: 'studio_tool_synthesis', de: 'Synthese: Bindungen knüpfen', en: 'Synthesis: form bonds', tool: true },
];
const REACTION_TABS: Tab[] = [
  { kind: 'analysis', de: 'Reaktion und Mechanismus', en: 'Reaction and mechanism' },
  { kind: 'balance', de: 'Bilanz', en: 'Balance' },
  { kind: 'amounts', de: 'Mengen und Ausbeute', en: 'Quantities and yield' },
  { kind: 'mapping', de: 'Atomzuordnung', en: 'Atom mapping' },
];
/** Panels of the structure analysis area (button "Analyse"). */
export const ANALYSIS_KINDS = new Set([...ANALYSIS_TABS, ...MORE_TABS].map(tab => tab.kind));
/** Panels of the reaction area (button "Reaktion", schemes only). */
export const REACTION_KINDS = new Set([...REACTION_TABS.map(tab => tab.kind), 'mechanism']);

const number = (value: number, digits = 2) =>
  new Intl.NumberFormat(appLanguage() === 'en' ? 'en-GB' : 'de-DE', { maximumFractionDigits: digits }).format(value);

/** Tabs, the structure they analyse, and the one switch "show drawing alongside". */
export function AnalysisTabs({
  kind,
  onNavigate,
  onClose,
  onNotice,
  octet,
}: {
  kind: string;
  onNavigate: PanelProps['onNavigate'];
  onClose?: () => void;
  onNotice?: (message: string) => void;
  octet?: PanelProps['octet'];
}) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot);
  const reaction = REACTION_KINDS.has(kind),
    current = kind === 'mechanism' ? 'analysis' : kind;
  const component = !reaction && s.editObjectId ? store.reaction?.objects.find(o => o.id === s.editObjectId) : null;
  const more = MORE_TABS.find(tab => tab.kind === kind);
  const split = (
    <label className="check analysis-split">
      <input
        type="checkbox"
        checked={s.document.settings.analysisSplit !== false}
        onChange={e =>
          store.change(
            t('Zeichnung daneben umschalten', 'Toggle drawing alongside'),
            doc => {
              doc.settings.analysisSplit = e.target.checked;
            },
            false,
          )
        }
      />
      {t('Zeichnung daneben', 'Drawing alongside')}
    </label>
  );
  return (
    <div className="analysis-tabs">
      <div
        className="analysis-tab-row"
        role="tablist"
        aria-label={reaction ? t('Reaktion untersuchen', 'Analyse reaction') : t('Analysen', 'Analyses')}
      >
        {(reaction ? REACTION_TABS : ANALYSIS_TABS).map(tab => (
          <button
            key={tab.kind}
            role="tab"
            aria-selected={tab.kind === current}
            className={tab.kind === current ? 'active' : undefined}
            onClick={() => tab.kind !== current && onNavigate(tab.kind)}
          >
            {t(tab.de, tab.en)}
          </button>
        ))}
        <span className={more ? 'analysis-more active' : 'analysis-more'}>
          <ToolMenu label={more ? t(more.de, more.en) : t('Mehr', 'More')}>
            {!reaction &&
              MORE_TABS.map(tab => (
                <button key={tab.kind} type="button" onClick={() => onNavigate(tab.kind)}>
                  {t(tab.de, tab.en)}
                </button>
              ))}
            {octet && <span className="menu-heading">{t('Auf der Zeichnung', 'On the drawing')}</span>}
            {octet &&
              (reaction ? REACTION_ACTIONS : MORE_ACTIONS).map(action => (
                <button
                  key={action.command}
                  type="button"
                  onClick={() => {
                    if (action.tool) onClose?.();
                    octet.current?.run(action.command);
                  }}
                >
                  {t(action.de, action.en)}
                </button>
              ))}
          </ToolMenu>
        </span>
        {!component && split}
      </div>
      {component && (
        <div className="analysis-meta">
          <span className="analysis-subject">
            {t('Struktur aus dem Schema: ', 'Structure from the scheme: ')}
            <b>{component.name || t('Struktur', 'Structure')}</b>
          </span>
          {split}
        </div>
      )}
    </div>
  );
}

/** In a scheme without a unique selection: pick the structure to analyse. */
function StructureChoice({ target, onNavigate }: { target: string; onNavigate: PanelProps['onNavigate'] }) {
  const settings = store.state.document.settings;
  const rows = (store.reaction?.objects || []).filter(o => o.graph?.atoms.length);
  const mols = useMemo(
    () => rows.map(o => studioToOctet(structureOnly(o.graph!), settings).mol),
    [rows.map(o => o.id).join(), store.state.revision],
  );
  const tab = [...ANALYSIS_TABS, ...MORE_TABS].find(x => x.kind === target);
  if (!rows.length)
    return (
      <p className="hint">
        {t(
          'Das Schema enthält noch keine Struktur zum Analysieren.',
          'The scheme does not contain a structure to analyse yet.',
        )}
      </p>
    );
  return (
    <div className="analysis-choice">
      <p>
        {t(
          'Welche Struktur des Schemas möchtest du analysieren?',
          'Which structure of the scheme do you want to analyse?',
        )}
        {tab && tab.kind !== 'overview' ? <> ({t(tab.de, tab.en)})</> : null}
      </p>
      <p className="hint">
        {t(
          'Tipp: Eine im Schema markierte Struktur wird direkt analysiert.',
          'Tip: a structure selected in the scheme is analysed directly.',
        )}
      </p>
      <div className="analysis-choice-grid">
        {rows.map((o, i) => (
          <button key={o.id} onClick={() => onNavigate(target, { targetObjectId: o.id })}>
            <StructureThumb id={'analysis-choice:' + o.id} mol={mols[i]} px={110} documentStyle />
            <span>{o.name || t('Struktur', 'Structure') + ' ' + (i + 1)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type Figures = {
  formula: string;
  mass: number;
  exactMass: number;
  charge: number;
  heavyAtoms: number;
  rings: number;
  aromaticRings: number;
  stereocentres: number;
  unassignedStereocentres: number;
  logP: number;
  tpsa: number;
  donors: number;
  acceptors: number;
  rotatable: number;
  lipinskiViolations: number;
  fragments: number;
  smiles: string;
};

/** Overview: what the structure is, whether it is sound, and where to look next. */
export function AnalysisOverview(p: PanelProps) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    graph = store.graph;
  const [figures, setFigures] = useState<Figures | null>(null),
    [problem, setProblem] = useState(''),
    [busy, setBusy] = useState(false);
  const item = s.editObjectId ? store.reaction?.objects.find(o => o.id === s.editObjectId) : store.molecule;
  // Recalculate shortly after the drawing changes.
  useEffect(() => {
    if (!graph?.atoms.length) {
      setFigures(null);
      setProblem('');
      return;
    }
    let alive = true;
    setBusy(true);
    const timer = setTimeout(() => {
      chem('descriptors', { graph: clone(graph) })
        .then(r => {
          if (alive) {
            setFigures(r);
            setProblem('');
          }
        })
        .catch(e => {
          if (alive) {
            setFigures(null);
            setProblem(e?.message?.replace(/^Error invoking remote method '[^']+': Error: /, '') || String(e));
          }
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [s.revision, s.documentId, s.editObjectId]);
  if (!graph) return <StructureChoice target={p.data?.chooseFor || 'overview'} onNavigate={p.onNavigate} />;
  if (!graph.atoms.length)
    return (
      <p className="hint">
        {t(
          'Zeichne eine Struktur; ihre wichtigsten Kennzahlen erscheinen hier.',
          'Draw a structure; its key figures appear here.',
        )}
      </p>
    );
  const v = p.validation,
    issues = (v?.issues || []) as any[],
    errors = issues.filter(i => i.severity === 'error').length;
  const name = (item as any)?.iupac || '';
  const fact = (label: string, value: React.ReactNode, hint?: string) => (
    <div className="overview-fact" title={hint}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
  return (
    <div className="analysis-overview">
      <section className="overview-card overview-identity">
        <h2>{item?.name || t('Struktur', 'Structure')}</h2>
        <p className="overview-formula">{figures ? formulaText(figures.formula) : busy ? '…' : ''}</p>
        {name ? <p className="hint">{name}</p> : null}
      </section>
      <section
        className="overview-card overview-check"
        data-state={!v ? 'pending' : v.valid && !errors ? (issues.length ? 'notice' : 'ok') : 'error'}
      >
        {!v ? (
          <p>{t('Struktur wird geprüft …', 'Checking structure…')}</p>
        ) : v.valid && !errors ? (
          <p>
            {issues.length ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}{' '}
            {issues.length
              ? t('Formal korrekt, mit ', 'Formally correct, with ') +
                issues.length +
                t(issues.length === 1 ? ' Hinweis' : ' Hinweisen', issues.length === 1 ? ' notice' : ' notices')
              : t(
                  'Formal korrekt: Valenzen und Ladungen stimmen.',
                  'Formally correct: valences and charges are consistent.',
                )}
          </p>
        ) : (
          <p>
            <AlertTriangle size={16} /> {t('Die Struktur enthält Fehler.', 'The structure contains errors.')}
          </p>
        )}
      </section>
      {problem && <p className="warning">{problem}</p>}
      {figures && (
        <>
          <section className="overview-card">
            <h3>{t('Kennzahlen', 'Key figures')}</h3>
            <div className="overview-facts">
              {fact(t('Molmasse', 'Molar mass'), number(figures.mass, 3) + ' g/mol')}
              {fact(t('Monoisotopische Masse', 'Monoisotopic mass'), number(figures.exactMass, 4) + ' u')}
              {fact(
                t('Ladung', 'Charge'),
                figures.charge > 0 ? '+' + figures.charge : figures.charge < 0 ? '−' + Math.abs(figures.charge) : '0',
              )}
              {fact(t('Schwere Atome', 'Heavy atoms'), figures.heavyAtoms)}
              {fact(t('Ringe (aromatisch)', 'Rings (aromatic)'), figures.rings + ' (' + figures.aromaticRings + ')')}
              {fact(
                t('Stereozentren', 'Stereocentres'),
                figures.stereocentres +
                  (figures.unassignedStereocentres
                    ? t(
                        ' · davon ' + figures.unassignedStereocentres + ' unbestimmt',
                        ' · ' + figures.unassignedStereocentres + ' unassigned',
                      )
                    : ''),
              )}
              {figures.fragments > 1 && fact(t('Teilstrukturen', 'Components'), figures.fragments)}
            </div>
            <p className="hint">
              {t(
                'Formel und Massen stammen aus der Struktur. logP, TPSA, Lipinski und weitere Schätzwerte stehen unter Eigenschaften.',
                'Formula and masses come from the structure. logP, TPSA, Lipinski and other estimates are under Properties.',
              )}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
