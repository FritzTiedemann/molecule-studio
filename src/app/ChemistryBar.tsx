// The toolbar above the drawing. One place per function: insert (Suche, Elemente; templates are
// in the side palette) · analyses of a structure (Analyse, with tabs; in a scheme for the selected structure) ·
// analyses of the whole scheme (Reaktion, schemes only) · arranging, view and style (Zeichnung).
// AI checks live inside their tab, not in a menu of their own.
import { useSyncExternalStore } from 'react';
import { Atom, FlaskConical, Gauge, Search } from 'lucide-react';
import { Action } from '../App';
import { ANALYSIS_KINDS, REACTION_KINDS } from '../AnalysisOverview';
import { label as t } from '../app-language';
import { ToolMenu } from '../ToolMenu';
import type { DrawingView } from '../octet-editor';
import { store } from '../store';
import { StudioSwitch } from '../StudioSwitch';

type Props = {
  /** The open panel, so its toolbar entry shows as pressed. */
  panel: string;
  /** What the drawing shows (grid, snap, implicit H), reported by the editor. */
  drawingView: DrawingView;
  onPanel: (name: string, data?: any) => void;
  /** A command of the drawing editor (octet/src/Editor.tsx commands). */
  runOctet: (command: string) => void;
};

export function ChemistryBar({ panel, drawingView, onPanel, runOctet }: Props) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot);
  const scheme = s.kind === 'schema';
  const oneStructureSelected = !!store.reaction?.objects.some(
    o => o.graph && s.selection.objects.length === 1 && s.selection.objects.includes(o.id),
  );
  /** A switch in the Zeichnung menu that mirrors the editor's state and toggles it with an editor command. */
  const viewSwitch = (label: string, key: 'grid' | 'snapGrid' | 'implicitH', command: string) => (
    <StudioSwitch label={label} on={drawingView[key]} onChange={() => runOctet(command)} showLabel keepOpen />
  );

  return (
    <nav className="chemistry-bar" aria-label={t('Chemische Werkzeuge', 'Chemistry tools')}>
      <Action icon={Search} active={panel === 'search'} onClick={() => onPanel('search', { tab: 'search' })}>
        {t('Suche', 'Search')}
      </Action>
      <Action
        icon={Atom}
        active={panel === 'elements'}
        title={t('Periodensystem', 'Periodic table')}
        onClick={() => onPanel('elements')}
      >
        {t('Elemente', 'Elements')}
      </Action>
      <span className="chemistry-bar-gap" aria-hidden="true" />
      <Action
        icon={Gauge}
        active={ANALYSIS_KINDS.has(panel)}
        title={t(
          'Überblick, Eigenschaften, Spektren, 3D, Namen, Prüfung und mehr',
          'Overview, properties, spectra, 3D, names, check and more',
        )}
        onClick={() => onPanel('overview')}
      >
        {t('Analyse', 'Analysis')}
      </Action>
      {scheme && (
        <Action
          icon={FlaskConical}
          active={REACTION_KINDS.has(panel)}
          title={t(
            'Reaktion und Mechanismus, Bilanz, Mengen, Atomzuordnung',
            'Reaction and mechanism, balance, quantities, atom mapping',
          )}
          onClick={() => onPanel('analysis')}
        >
          {t('Reaktion', 'Reaction')}
        </Action>
      )}
      <span className="chemistry-bar-gap" aria-hidden="true" />
      <ToolMenu label={t('Zeichnung', 'Drawing')}>
        {!s.readonly && (
          <>
            <span className="menu-heading">{t('Anordnen', 'Arrange')}</span>
            {scheme ? (
              <>
                <button onClick={() => runOctet('clean_reaction')}>
                  {t('Reaktion anordnen', 'Clean up reaction')}
                </button>
                <button onClick={() => onPanel('layout')}>{t('Schema-Layouts …', 'Scheme layouts…')}</button>
                {oneStructureSelected && (
                  <button onClick={() => onPanel('schema-role')}>
                    {t('Rolle der Auswahl …', 'Selected structure role…')}
                  </button>
                )}
              </>
            ) : (
              <button onClick={() => runOctet('clean_up')}>{t('Struktur anordnen', 'Clean up structure')}</button>
            )}
            {/* Octet 1.1.2 File > Insert: a drawing or a picture from a file goes into this drawing. */}
            <span className="menu-heading">{t('Einfügen', 'Insert')}</span>
            <button onClick={() => runOctet('insert_file')}>
              {t('Zeichnung oder Bild aus Datei …', 'Drawing or picture from file…')}
            </button>
          </>
        )}
        <span className="menu-heading">{t('Ansicht', 'View')}</span>
        <button onClick={() => runOctet('zoom_fit')}>{t('Zeichnung einpassen', 'Fit drawing')}</button>
        <button onClick={() => runOctet('aromatic_display')}>
          {t('Aromatenkreis / Kekulé-Bindungen', 'Aromatic circle / Kekulé bonds')}
        </button>
        {viewSwitch(t('Implizite H anzeigen', 'Show implicit hydrogens'), 'implicitH', 'studio_implicit_h')}
        {viewSwitch(t('Raster anzeigen', 'Show grid'), 'grid', 'grid')}
        {viewSwitch(t('Am Raster einrasten', 'Snap to grid'), 'snapGrid', 'snap_grid')}
        <StudioSwitch
          label={t('Fixierte Bindungswinkel anzeigen', 'Show locked bond angles')}
          on={!!s.document.settings.showLockedAngles}
          onChange={on => store.change('Fixierte Winkel anzeigen', doc => (doc.settings.showLockedAngles = on), false)}
          showLabel
          keepOpen
        />
        <StudioSwitch
          label={t('Andocken', 'Snap to drawing')}
          on={s.docking}
          onChange={docking => store.set({ docking })}
          showLabel
          keepOpen
        />
        <span className="menu-heading">{t('Stil', 'Style')}</span>
        <button onClick={() => onPanel('settings', { tab: 'document' })}>
          {t('Zeichenstil und Seite …', 'Drawing style and page…')}
        </button>
      </ToolMenu>
    </nav>
  );
}
