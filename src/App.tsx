import { useAssistantStatus } from './AISettings';
import { PanelBoundary } from './PanelBoundary';
import { appLanguage, subscribeLanguage } from './app-language';
import { studioToOctet, encodeDrawing, decodeDrawing } from './octet-exchange';
import { addLibrarySet } from '@studio/octet-editor';
import { report } from './error-report';
import { Splitter, useStoredWidth } from './Splitter';
import { addDrawingFile, importStructureFile } from './import-drawing';
import { ProjectNavigation } from './ProjectNavigation';
import { drawingBesidePanels } from './analysis-layout';
import { flushAnalyses } from './analysis-results';
import { OctetSurface } from './OctetSurface';
import type { OctetActions, EditorPaneTarget, DrawingProblem, DrawingView } from './octet-editor';
import './studio-500.css';
import { TaskIndicator, tasks, get3DSession, sourceContext } from './tasks';
import { UndoMenu } from './UndoMenu';
import { CompactDialog } from './CompactDialog';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Save, ArrowLeft, Check, AlertTriangle, Folder } from 'lucide-react';
import { store, migrate, formatFor, rowsOf } from './store';
import { PolymerEditor, type PolymerActions } from './polymer/PolymerEditor';
import { PolymerExport } from './polymer/PolymerExport';
import { NewPolymerDialog } from './polymer/NewPolymerDialog';
import { chem, clone, ChemDraw, StudioPresentation, StudioJoints, uid, opts } from './core';
import type { Graph } from './types';
import { ToolPanel } from './ToolPanels';
import type { StartSession } from './studio-api';
import { structureStatus } from './status-info';
import { figureTransfer, COPY_MARGIN_PT } from './figure-export';
import { drawingText } from './octet-document';
import { UpdatePrompt, DownloadIndicator } from './Updates';
import { CommandPalette } from './CommandPalette';
import { AppHeader } from './app/AppHeader';
import { ChemistryBar } from './app/ChemistryBar';
import { DrawingModeBar } from './app/DrawingModeBar';
import { resolvePanel } from './app/panel-navigation';
import { shownName, undoStatus } from './change-labels';

export function Action({
  children,
  onClick,
  icon: Icon,
  active,
  disabled = false,
  title,
  primary = false,
}: {
  children?: React.ReactNode;
  onClick: () => void;
  icon?: any;
  active?: boolean;
  disabled?: boolean;
  title?: string;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      className={(primary ? 'primary ' : '') + (active ? 'active' : '')}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={children ? undefined : title}
      aria-pressed={active}
    >
      {Icon && <Icon size={17} aria-hidden="true" />}
      {children}
    </button>
  );
}
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <label className="field">
      <span id={id}>{label}</span>
      {React.Children.map(children, (child: any) =>
        React.isValidElement(child) &&
        ['input', 'select', 'textarea'].includes(child.type as string) &&
        !(child.props as any)['aria-label']
          ? React.cloneElement(child as React.ReactElement<any>, { 'aria-labelledby': id })
          : child,
      )}
    </label>
  );
}
export function App() {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    [panel, setPanel] = useState(''),
    [panelData, setPanelData] = useState<any>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [bootstrap, setBootstrap] = useState<any>({ templates: [], examples: [] }),
    [validation, setValidation] = useState<any>(null),
    [booted, setBooted] = useState(false),
    [returnTo, setReturnTo] = useState<any>(null),
    [projectsOpen, setProjectsOpen] = useState(true),
    [drawingIssue, setDrawingIssue] = useState<string>(),
    [loadKey, setLoadKey] = useState(0),
    [editorPane, setEditorPane] = useState<EditorPaneTarget | null>(null),
    [drawingProblems, setDrawingProblems] = useState<DrawingProblem[]>([]),
    [newPolymer, setNewPolymer] = useState(false);
  // The polymer editor's commands for the shared shortcuts (copy, paste, print …), set while a polymer is open.
  const polymerActions = useRef<PolymerActions | null>(null);
  // Widths of the side areas, set by dragging the dividers (src/Splitter.tsx), kept per computer.
  const [navWidth, setNavWidth] = useStoredWidth('studio.layout.navWidth'),
    [panelWidth, setPanelWidth] = useStoredWidth('studio.layout.panelWidth');
  const assistantStatus = useAssistantStatus(),
    assistantEnabled = !!assistantStatus?.enabled;
  const language = useSyncExternalStore(subscribeLanguage, appLanguage);
  // The coordination complexes of the start data go into the side palette's library (all templates live there).
  useEffect(() => {
    const rows = (bootstrap?.templates || []).filter(
      (r: any) => /komplex|koordination/i.test(r.category || '') && r.graph,
    );
    if (!rows.length) return;
    try {
      addLibrarySet(language === 'en' ? 'Komplexe' : 'Complexes', []);
      addLibrarySet(
        language === 'en' ? 'Complexes' : 'Komplexe',
        rows.map((r: any) => ({
          name: language === 'en' ? r.nameEn || r.name : r.name,
          mol: studioToOctet(r.graph, store.state.document.settings).mol,
        })),
      );
    } catch (e) {
      console.error(e);
    }
  }, [bootstrap, language]);
  // Templates saved in older projects (document.templates) likewise.
  useEffect(() => {
    const rows = (s.document.templates || []).filter((r: any) => r?.graph?.atoms?.length);
    try {
      addLibrarySet(language === 'en' ? 'Projektbausteine' : 'Project templates', []);
      addLibrarySet(
        language === 'en' ? 'Project templates' : 'Projektbausteine',
        rows.map((r: any, i: number) => ({
          name: r.name || 'Baustein ' + (i + 1),
          mol: studioToOctet(r.graph, s.document.settings).mol,
        })),
      );
    } catch (e) {
      console.error(e);
    }
  }, [s.document.templates, language]);
  const t = (de: string, en: string) => (language === 'en' ? en : de);
  const saveStates: Record<string, string> = {
    'Kein Projekt geöffnet': 'No project open',
    'Noch nicht gespeichert': 'Not saved yet',
    'Speicherort wählen': 'Choose a save location',
    'Ungespeicherte Änderungen': 'Unsaved changes',
    Gespeichert: 'Saved',
    'Speichert …': 'Saving…',
    'Speichern abgebrochen': 'Save cancelled',
    'Speichern fehlgeschlagen': 'Save failed',
    'Weitere Änderungen werden gespeichert': 'Saving further changes',
    'Altprojekt importiert – als neue Datei speichern': 'Older project imported – save as a new file',
    'Wiederhergestellter Stand – noch nicht gespeichert': 'Restored version – not saved yet',
  };
  const [drawingView, setDrawingView] = useState<DrawingView>({ grid: false, snapGrid: false, implicitH: true });
  // The language of the page and of the program's own dialogs (save, open, messages).
  useEffect(() => {
    document.documentElement.lang = language;
    window.studio.setLanguage(language).catch(console.error);
  }, [language]);
  const octet = useRef<OctetActions | null>(null);
  useEffect(() => {
    const reload = () => setLoadKey(n => n + 1);
    window.addEventListener('studio-project-loaded', reload);
    return () => window.removeEventListener('studio-project-loaded', reload);
  }, []);
  const saveQueue = useRef<Promise<any>>(Promise.resolve()),
    saveRef = useRef<any>(null),
    menuRef = useRef<any>(null),
    closing = useRef(false);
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
    ].includes(panel),
    workbenchOpen = !!panel && !compact;
  // A polymer's export takes the whole width: its editor has three columns of its own that do not fit beside it.
  const sidePanel =
      workbenchOpen &&
      drawingBesidePanels.has(panel) &&
      s.document.settings.analysisSplit !== false &&
      !(s.kind === 'polymer' && panel === 'export'),
    picker = panel === 'elements',
    editorVisible = !workbenchOpen || sidePanel || picker;
  useEffect(() => {
    if (!sidePanel) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => window.dispatchEvent(new Event('studio-fit')));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [sidePanel]);
  const graph = store.graph,
    reaction = s.kind === 'polymer' ? undefined : store.reaction,
    polymer = store.polymer,
    drawn = graph ? (s.editObjectId ? reaction?.objects.find(o => o.id === s.editObjectId) : store.molecule) : reaction,
    current = drawn || polymer;
  const drawing = s.kind === 'schema' ? reaction : s.kind === 'molecule' ? store.molecule : undefined;
  const drawingKey = loadKey + '/' + s.projectId + '/' + s.documentId;
  const fail = useCallback((e: any) => {
    setError((e?.message || String(e)).replace(/^Error invoking remote method '[^']+': Error: /, ''));
  }, []);
  useEffect(() => {
    const error = (e: Event) => fail(Error((e as CustomEvent).detail));
    window.addEventListener('studio-analysis-error', error);
    return () => window.removeEventListener('studio-analysis-error', error);
  }, [fail]);
  const openPanel = (name: string, data: any = null) => {
    const target = resolvePanel(name, data, drawingIssue);
    if ('error' in target) {
      fail(Error(target.error));
      return;
    }
    setError('');
    setNotice('');
    if (target.name === 'drawForSchema') {
      const context = { projectId: store.state.projectId, documentId: store.state.documentId, draftId: '' };
      context.draftId = store.addMolecule(t('Neue Schemakomponente', 'New scheme component'));
      setReturnTo(context);
      setPanel('');
      return;
    }
    setPanelData(target.data);
    setPanel(target.name);
  };
  const closePanel = () => {
    setPanel('');
    setPanelData(null);
    if (store.state.editObjectId) store.set({ editObjectId: undefined });
  };
  const notify = (text: string) => {
    setNotice(text);
  };
  const save = useCallback(
    async (as = false, quiet = false) => {
      if (store.state.readonly) throw Error(t('Das Projekt ist schreibgeschützt.', 'The project is read-only.'));
      await flushAnalyses();
      if (quiet && !store.state.token) return null;
      const revision = store.state.revision,
        document = clone(store.state.document),
        token = store.state.token;
      document.formatVersion = formatFor(document);
      if (document.attachments) {
        const used = new Set(
          document.projects.flatMap(p =>
            (p.polymers || []).flatMap(x => (x.structures || []).map(c => c.attachment)).filter(Boolean),
          ),
        );
        for (const key of Object.keys(document.attachments)) if (!used.has(key)) delete document.attachments[key];
        if (!Object.keys(document.attachments).length) delete document.attachments;
      }
      const selection = () => ({ kind: store.state.kind, id: store.state.documentId, project: store.state.projectId });
      const task = async () => {
        try {
          store.set({ saveState: 'Speichert …' });
          // quiet = autosave: the file is written, but only manual saves always keep a restorable version.
          const binding = await window.studio.save(token, document, as, !quiet);
          if (!binding) {
            store.set({ saveState: 'Speichern abgebrochen' });
            return false;
          }
          await window.studio.setSession({ currentToken: binding.token, selection: selection() });
          store.set({
            ...binding,
            dirty: store.state.revision !== revision,
            saveState: store.state.revision === revision ? 'Gespeichert' : 'Weitere Änderungen werden gespeichert',
          });
          return true;
        } catch (e) {
          store.set({ saveState: 'Speichern fehlgeschlagen' });
          // The changes are not in the file: keep them as recovery data in case the program ends now.
          window.studio
            .setSession({ currentToken: store.state.token, selection: selection(), recovery: store.state.document })
            .catch(report('Wiederherstellungsdaten sichern'));
          fail(e);
          throw e;
        }
      };
      const promise = saveQueue.current.catch(() => {}).then(task);
      saveQueue.current = promise;
      return promise;
    },
    [fail],
  );
  saveRef.current = save;
  /** Asks what to do with unsaved changes. Returns false when the user cancels. */
  const confirmUnsaved = async (kind: 'open' | 'new' | 'close') => {
    if (kind === 'close') await flushAnalyses();
    if (!store.state.dirty) return true;
    const choice = await window.studio.unsavedDecision(kind);
    if (choice === 2) return false;
    if (choice === 0) return !!(await save());
    return true;
  };
  const doOpen = async () => applyOpened(await window.studio.open());
  const openFile = async (file: string) => applyOpened(await window.studio.openPath(file));
  const applyOpened = async (result: any) => {
    if (!result) return;
    if (result.drawing) {
      const notes = addDrawingFile(result.drawing);
      closePanel();
      notify([t('Zeichnung zum Projekt hinzugefügt.', 'Drawing added to the project.'), ...notes].join(' '));
      return;
    }
    if (result.structure) {
      const message = await importStructureFile(result.structure, insertMolecule);
      closePanel();
      notify(message);
      return;
    }
    if (!(await confirmUnsaved('open'))) return;
    store.load(migrate(result.document), result);
    closePanel();
    notify(
      result.legacy
        ? t(
            'Altprojekt wurde als Kopie importiert. Original bleibt erhalten.',
            'Older project imported as a copy. The original is kept.',
          )
        : t('Projekt geöffnet.', 'Project opened.'),
    );
  };
  const copy = async () => {
    const text = window.getSelection()?.toString();
    if (text) {
      await window.studio.clipboardWrite({ text });
      return;
    }
    octet.current?.run('copy');
  };
  const paste = async () => octet.current?.run('paste');
  const insertMolecule = (item: any, at?: { x: number; y: number }) => {
    if (store.reaction && !store.graph) {
      const scene = clone(store.reaction),
        g = ChemDraw.freshGraph(item.graph),
        box = ChemDraw.bounds(g);
      const right = Math.max(
          0,
          ...scene.objects.map(o => {
            const b = ChemDraw.objectBounds(o);
            return b.x + b.w;
          }),
        ),
        arrow = scene.objects.find(
          o => o.kind === 'symbol' && ['arrow', 'equilibrium', 'retro', 'resonance'].includes(o.type || ''),
        );
      scene.objects.push({
        id: uid(),
        kind: 'molecule',
        graph: g,
        angleLocked: true,
        name: item.name || t('Molekül', 'Molecule'),
        x: at ? at.x - box.x - box.w / 2 : right + 50 - box.x,
        y: (at?.y ?? arrow?.y ?? 0) - box.y - box.h / 2,
        scale: 1,
        roleMode: 'auto',
        coefficient: 1,
      });
      StudioJoints.inferRoles(scene);
      store.replaceReaction(scene, 'Molekülkopie einsetzen', false);
    } else if (store.graph) {
      const original = store.graph,
        empty = !original.atoms.length,
        b = ChemDraw.bounds(original),
        point = at ?? { x: b.x + b.w + 70, y: b.y + b.h / 2 };
      const plan = (window as any).StudioInsertion.plan(original, item.graph, point, {
        docking: false,
        length: s.length,
      });
      if (!plan.valid) {
        fail(Error(plan.error));
        return;
      }
      store.change('Stoff zur Zeichnung hinzufügen', () => {
        if (store.state.editObjectId)
          store.reaction!.objects.find(o => o.id === store.state.editObjectId)!.graph = plan.graph;
        else {
          store.molecule!.graph = plan.graph;
          if (empty)
            Object.assign(store.molecule!, {
              name: item.name || store.molecule!.name,
              iupac: item.iupac || '',
              source: item.source || '',
              nameVerified: !!item.verified,
              nameStale: false,
            });
          else {
            store.molecule!.nameStale = true;
            store.molecule!.nameVerified = false;
          }
        }
      });
    } else store.addMolecule(item.name, item.graph);
    closePanel();
    if (!at) requestAnimationFrame(() => window.dispatchEvent(new Event('studio-fit')));
  };
  const printDrawing = async () => {
    const svg = polymer ? polymerActions.current?.picture() : octet.current?.picture(false);
    if (!svg) throw Error(t('Es gibt noch keine Zeichnung zum Drucken.', 'There is no drawing to print yet.'));
    await window.studio.print({ svg, name: (drawing || polymer)?.name });
  };
  /** Edit → Copy as → Picture for Word/PowerPoint: the whole drawing, vector, at its true size. */
  const copyPicture = async () => {
    if (polymer) {
      const picture = polymerActions.current?.picture();
      if (!picture) return;
      await window.studio.clipboardWrite(figureTransfer(picture, COPY_MARGIN_PT));
      notify(
        t(
          'Abbildung kopiert. In Word oder PowerPoint mit Strg+V einfügen.',
          'Figure copied. Paste it into Word or PowerPoint with Ctrl+V.',
        ),
      );
      return;
    }
    const svg = octet.current?.picture(false);
    if (!svg || !drawing)
      throw Error(t('Es gibt noch keine Zeichnung zum Kopieren.', 'There is no drawing to copy yet.'));
    const octetText = drawingText(drawing, store.state.document.settings);
    await window.studio.clipboardWrite({
      ...figureTransfer(svg, COPY_MARGIN_PT),
      drawing: octetText ? { name: drawing.name, octet: octetText } : undefined,
      custom: octetText ? { kind: 'octet', octet: octetText } : undefined,
    });
    notify(
      t(
        'Zeichnung kopiert. In Word oder PowerPoint mit Strg+V einfügen.',
        'Drawing copied. Paste it into Word or PowerPoint with Ctrl+V.',
      ),
    );
  };
  // Commands the drawing editor executes itself (Octet command names).
  const editorCommands = [
    'zoom_fit',
    'zoom_actual',
    'zoom_in',
    'zoom_out',
    'cut',
    'copy_smiles',
    'copy_inchi',
    'copy_inchikey',
    'copy_mol',
    'copy_mol_v2000',
    'copy_cdxml',
    'copy_helm',
    'copy_fasta',
    'more_sln',
    'insert_file',
    'mass_spec',
  ];
  const menuAction = async (action: string) => {
    setError('');
    try {
      if (['undo', 'redo', 'copy', 'paste', 'cut', 'selectAll'].includes(action)) {
        const active = document.activeElement as HTMLElement;
        if (active?.closest('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')) {
          if (action === 'paste') {
            const { text } = await window.studio.clipboardRead();
            if (document.activeElement === active && text) document.execCommand('insertText', false, text);
          } else document.execCommand(action);
          return;
        }
      }
      // While a polymer is open, the shared shortcuts act on its sequence; drawing tools do not apply.
      if (polymer && ['copy', 'paste', 'cut', 'selectAll'].includes(action)) {
        const a = polymerActions.current;
        if (action === 'copy') await a?.copy();
        else if (action === 'paste') await a?.paste();
        else if (action === 'cut') await a?.cut();
        else a?.selectAll();
        return;
      }
      if (polymer && (editorCommands.includes(action) || action === 'copyComponent'))
        throw Error(
          t(
            'Diese Funktion gehört zu Zeichnungen, nicht zum Polymer-Editor.',
            'This feature belongs to drawings, not to the polymer editor.',
          ),
        );
      if (action === 'closePanel') closePanel();
      else if (action === 'copyComponent') {
        const rows = store.reaction?.objects.filter(o => o.graph && store.state.selection.objects.includes(o.id)) || [];
        if (rows.length !== 1) {
          fail(Error(t('Wähle genau eine Struktur im Schema.', 'Select one structure in the scheme.')));
          return;
        }
        const row = rows[0];
        closePanel();
        store.addMolecule(row.name || t('Neues Molekül', 'New molecule'), ChemDraw.freshGraph(row.graph));
        notify(t('Struktur als Molekül angelegt.', 'Created a molecule from the selected structure.'));
      } else if (action === 'projects') setProjectsOpen(v => !v);
      else if (action === 'close') window.close();
      else if (action === 'save') await save();
      else if (action === 'saveAs') await save(true);
      else if (action === 'open') await doOpen();
      else if (action === 'newProject') openPanel('newProject');
      else if (action === 'export') openPanel('export');
      else if (action === 'settings') openPanel('settings');
      else if (action === 'undo') store.undo();
      else if (action === 'redo') store.redo();
      else if (action === 'copy') await copy();
      else if (action === 'paste') await paste();
      else if (action === 'selectAll' && editorVisible) octet.current?.run('select_all');
      else if (action === 'print') await printDrawing();
      else if (action === 'copyPicture') await copyPicture();
      else if (action === 'updates') openPanel('settings', { tab: 'updates' });
      else if (action === 'commandPalette') window.dispatchEvent(new Event('studio-command-palette'));
      else if (action === 'aiSettings') openPanel('settings', { tab: 'assistant' });
      else if (action.startsWith('panel:')) {
        if (!current) throw Error(t('Zuerst eine Zeichnung öffnen.', 'Open a drawing first.'));
        const name = action.slice(6);
        if (polymer && !['history', 'help', 'settings', 'export'].includes(name))
          throw Error(
            t(
              'Diese Analyse gehört zu Molekülen. Für Polymere stehen die Kennzahlen rechts im Polymer-Editor.',
              'This analysis belongs to molecules. For polymers the key figures are on the right of the polymer editor.',
            ),
          );
        const reactionPanel = ['analysis', 'balance', 'amounts', 'mapping', 'cycle', 'layout'].includes(name);
        if (reactionPanel && store.graph)
          throw Error(
            t(
              'Diese Funktion gehört zu Reaktionsschemata. Bitte ein Schema öffnen.',
              'This feature belongs to reaction schemes. Please open a scheme.',
            ),
          );
        openPanel(name);
      } else if (action === 'history') openPanel('history');
      else if (action === 'help') openPanel('help');
      else if (editorCommands.includes(action)) {
        if (!octet.current) throw Error(t('Zuerst eine Zeichnung öffnen.', 'Open a drawing first.'));
        octet.current.run(action);
      }
    } catch (e) {
      fail(e);
    }
  };
  menuRef.current = menuAction;
  const openRef = useRef<(file: string) => void>(() => {});
  openRef.current = (file: string) => {
    openFile(file).catch(fail);
  };
  useEffect(() => {
    let alive = true;
    chem('bootstrap')
      .then(r => {
        if (alive) setBootstrap(r);
      })
      .catch(fail);
    window.studio
      .session()
      .then((session: StartSession) => {
        if (!alive) return;
        const restored = t(
          'Ungespeicherte Änderungen aus der letzten Sitzung wurden wiederhergestellt.',
          'Unsaved changes from the last session were restored.',
        );
        const recoveryFits =
          !session.recoveryPath || session.opened?.path?.toLowerCase() === session.recoveryPath.toLowerCase();
        if (session.recovery && recoveryFits) {
          // Recovered changes are unsaved: mark them dirty so they are saved or kept as recovery again.
          store.load(migrate(session.recovery), session.opened || {});
          store.set({ dirty: true, revision: store.state.revision + 1, saveState: 'Ungespeicherte Änderungen' });
          notify(restored);
        } else if (session.opened) store.load(migrate(session.opened.document), session.opened);
        if (session.missingPath)
          fail(
            Error(
              t('Das zuletzt geöffnete Projekt wurde nicht gefunden: ', 'The last opened project was not found: ') +
                session.missingPath,
            ),
          );
        if (session.warnings?.length) notify(session.warnings.join(' '));
        window.studio
          .takePendingOpen()
          .then((file: string | null) => {
            if (file && alive) openRef.current(file);
          })
          .catch(report('Datei beim Start öffnen'));
        const selected = session.selection;
        if (selected) {
          const project = store.state.document.projects.find(p => p.id === selected.project);
          if (project && rowsOf(project, selected.kind).some((item: any) => item.id === selected.id))
            store.select(selected.kind, selected.id, selected.project);
        }
        setBooted(true);
      })
      .catch(() => setBooted(true));
    const offMenu = window.studioEvents.onMenu((action: string) => menuRef.current(action));
    const offRecent = window.studioEvents.onOpenRecent((file: string) => openRef.current(file));
    const offClose = window.studioEvents.onClose(async () => {
      if (closing.current) return;
      closing.current = true;
      try {
        await flushAnalyses();
        if (store.state.dirty) {
          const choice = await window.studio.closeDecision();
          if (choice === 2) return;
          if (choice === 0) {
            const done = await saveRef.current(false);
            if (!done) return;
          } else
            await window.studio.setSession({
              currentToken: store.state.token,
              selection: { kind: store.state.kind, id: store.state.documentId, project: store.state.projectId },
            });
        }
        await window.studio.setSession({
          currentToken: store.state.token,
          selection: { kind: store.state.kind, id: store.state.documentId, project: store.state.projectId },
        });
        await window.studio.confirmClose();
      } catch (e) {
        fail(e);
      } finally {
        closing.current = false;
      }
    });
    return () => {
      alive = false;
      offMenu();
      offRecent();
      offClose();
    };
  }, []);
  // Self-test shortly after start (desktop/main.cjs selfTest): a broken part is named in the status bar, the
  // details are under Hilfe.
  useEffect(() => {
    if (!booted) return;
    const timer = setTimeout(() => {
      window.studio
        .selfTest(false)
        .then((r: any) => {
          if (r && !r.ok)
            notify(
              t('Selbsttest: ', 'Self-test: ') +
                r.results
                  .filter((x: any) => !x.ok)
                  .map((x: any) => x.name)
                  .join(', ') +
                t(' funktioniert nicht. Details unter Hilfe (?).', ' is not working. Details under Help (?).'),
            );
        })
        .catch(report('Selbsttest'));
    }, 8000);
    return () => clearTimeout(timer);
  }, [booted]);
  useEffect(() => {
    if (!booted) return;
    const timer = setTimeout(() => {
      if (closing.current) return;
      if (s.dirty && s.token) save(false, true).catch(report('Automatisch speichern'));
      window.studio
        .setSession({
          currentToken: store.state.token,
          selection: { kind: s.kind, id: s.documentId, project: s.projectId },
          recovery: s.dirty && (!s.token || s.saveState === 'Speichern fehlgeschlagen') ? s.document : undefined,
        })
        .catch(report('Sitzung sichern'));
    }, 1200);
    return () => clearTimeout(timer);
  }, [s.revision, s.token, s.documentId, s.projectId, booted]);
  useEffect(() => {
    let alive = true;
    if (!graph) {
      setValidation(null);
      return;
    }
    setValidation(null);
    const revision = s.revision,
      documentId = s.documentId;
    const timer = setTimeout(() => {
      chem('validate', { graph: clone(graph) })
        .then(result => {
          if (!alive || revision !== store.state.revision || documentId !== store.state.documentId) return;
          setValidation(result);
          if (store.graph) {
            StudioPresentation.rememberValidation(store.graph, result);
            for (const a of store.graph.atoms) {
              if (result.hydrogensById) a.displayHs = result.hydrogensById[a.id];
              if (result.cipById) a.cip = result.cipById[a.id] || '';
            }
            store.emit();
          }
        })
        .catch(e => {
          if (alive) setValidation({ valid: false, issues: [{ message: String(e), severity: 'error' }] });
        });
    }, 320);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [s.revision, s.documentId, s.editObjectId]);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector('[aria-modal="true"]') ||
        document.querySelector('.octet-surface dialog[open]')
      )
        return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input,textarea,select,[contenteditable=true]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        menuRef.current('settings');
        return;
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  useEffect(() => {
    (window as any).MoleculeRenderOptions = () => opts(store.state.document.settings);
    window.studio.runtimeInfo().then((info: any) => {
      if (info.testing)
        (window as any).__studioTest = {
          store,
          chem,
          openPanel,
          tasks,
          get3DSession,
          sourceContext,
          octet,
          figureTransfer,
          // The open scheme as the drawing editor receives it (tests: mechanisms arrive as Octet's own arrows).
          toOctet: () => studioToOctet(store.reaction!, store.state.document.settings).mol,
          // A structure written to a drawing format and read back (tests: what OCT/CDXML/CDX keep).
          drawingRoundTrip: (graph: any, format: 'oct' | 'cdxml' | 'cdx') =>
            decodeDrawing({
              name: 'probe.' + format,
              extension: '.' + format,
              text: encodeDrawing(graph, format, 'probe', store.state.document.settings).text,
            } as any),
        };
    });
  }, []);
  useEffect(() => {
    const theme = s.document.settings.theme || 'light';
    const media = matchMedia('(prefers-color-scheme:dark)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    };
    apply();
    if (theme === 'system') media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [s.document.settings.theme]);
  const runOctet = (command: string) => octet.current?.run(command);
  const beginPlacement = (item: any) => {
    if (store.state.readonly) {
      fail(Error(t('Das Projekt ist schreibgeschützt.', 'The project is read-only.')));
      return;
    }
    if (!octet.current || !item.graph?.atoms?.length) {
      insertMolecule(item);
      return;
    }
    const frag = studioToOctet(item.graph, s.document.settings).mol;
    closePanel();
    octet.current.place(frag, item);
  };
  const pendingDraft = useRef<
    { documentId: string; projectId: string; item: { name?: string; graph: Graph } } | undefined
  >(undefined);
  const connectEditor = (actions: OctetActions | null) => {
    octet.current = actions;
    const pending = pendingDraft.current;
    if (!actions || !pending) return;
    pendingDraft.current = undefined;
    if (pending.documentId === store.state.documentId && pending.projectId === store.state.projectId) {
      const { item } = pending;
      actions.place(studioToOctet(item.graph, store.state.document.settings).mol, item);
    }
  };
  const activeDraft = returnTo?.draftId === s.documentId && returnTo?.projectId === s.projectId ? returnTo : null;
  const returnDraft = async (discard = false) => {
    const draft = activeDraft;
    if (!draft) return;
    const isCurrent = () => store.state.documentId === draft.draftId && store.state.projectId === draft.projectId;
    try {
      const graph = store.molecule?.graph;
      const name = store.molecule?.name;
      if (!discard) {
        if (!graph?.atoms.length) throw Error(t('Zeichne zuerst ein Molekül.', 'Draw a molecule first.'));
        const validity = await chem('validate', { graph: clone(graph) });
        if (!isCurrent() || store.molecule?.graph !== graph) return;
        if (!validity.valid)
          throw Error(
            t('Vervollständige die Struktur vor dem Einsetzen.', 'Complete the structure before placing it.'),
          );
      }
      const origin = store.state.document.projects
        .find(p => p.id === draft.projectId)
        ?.reactions.some(r => r.id === draft.documentId);
      if (discard) store.removeDrawing(draft.projectId, 'molecule', draft.draftId);
      setReturnTo(null);
      if (!origin) {
        if (!discard)
          notify(
            t(
              'Das Ausgangsschema wurde gelöscht. Dein Molekül steht in der Projektleiste.',
              'The original scheme was deleted. Your molecule is in the project list.',
            ),
          );
        return;
      }
      if (!discard && graph)
        pendingDraft.current = { projectId: draft.projectId, documentId: draft.documentId, item: { name, graph } };
      store.select('schema', draft.documentId, draft.projectId);
    } catch (e) {
      fail(e);
    }
  };
  const pickTemplate = (g: Graph) => beginPlacement({ graph: g });
  const panelProps = {
    assistantEnabled,
    data: panelData,
    bootstrap,
    validation,
    drawingProblems,
    setOctetPane: setEditorPane,
    onClose: closePanel,
    onError: fail,
    onNotice: notify,
    onInsert: beginPlacement,
    onTemplate: pickTemplate,
    onNavigate: openPanel,
    onSave: save,
    octet,
  };

  return (
    <div
      className="app"
      onPointerDownCapture={e => {
        if ((e.target as HTMLInputElement).type === 'range') store.beginHistoryGroup();
      }}
      onPointerUpCapture={() => store.endHistoryGroup()}
      onKeyDownCapture={e => {
        if (
          (e.target as HTMLInputElement).type === 'range' &&
          ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) &&
          !e.repeat
        )
          store.beginHistoryGroup();
      }}
      // Only a slider's key ends its group: the polymer editor groups typing in a row into one undo step itself.
      onKeyUpCapture={e => {
        if ((e.target as HTMLInputElement).type === 'range') store.endHistoryGroup();
      }}
    >
      <AppHeader
        projectName={shownName(store.project?.name)}
        path={s.path}
        token={s.token}
        panel={panel}
        hasDrawing={!!current}
        onMenu={menuAction}
        onPanel={openPanel}
        onOpenFile={file => openRef.current(file)}
        onError={fail}
      />
      {error && (
        <div className="error-banner" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button onClick={() => setError('')}>{t('Schließen', 'Close')}</button>
        </div>
      )}
      <div
        className={'desktop-body studio-layout ' + (projectsOpen ? '' : 'projects-collapsed')}
        style={projectsOpen && navWidth ? { ['--nav-width' as any]: navWidth + 'px' } : undefined}
      >
        {projectsOpen && (
          <ProjectNavigation
            onSelected={() => {
              closePanel();
              setDrawingIssue(undefined);
            }}
            onNewProject={() => openPanel('newProject')}
            onError={fail}
            onNotice={notify}
          />
        )}
        {projectsOpen && (
          <Splitter
            area="before"
            width={navWidth}
            min={160}
            max={parent => Math.min(480, parent * 0.4)}
            onChange={setNavWidth}
            label={t('Breite der Projektleiste', 'Project sidebar width')}
          />
        )}
        <main className="workspace">
          <div className="document-heading">
            <Action
              icon={Folder}
              active={projectsOpen}
              onClick={() => setProjectsOpen(v => !v)}
              title={t('Projektleiste ein- oder ausblenden', 'Show or hide the project sidebar')}
            />
            <div className="active-title">
              <b>{shownName(current?.name) || t('Keine Zeichnung geöffnet', 'No drawing open')}</b>
              <span>
                {!current
                  ? t('Projekt', 'Project')
                  : s.editObjectId
                    ? t('Molekül im Schema', 'Structure in scheme')
                    : graph
                      ? t('Molekül', 'Molecule')
                      : polymer
                        ? t('Polymer', 'Polymer')
                        : t('Reaktionsschema', 'Reaction scheme')}
              </span>
            </div>
            {s.editObjectId && (
              <Action
                icon={ArrowLeft}
                onClick={() => {
                  closePanel();
                  store.set({ editObjectId: undefined });
                }}
              >
                {t('Ganzes Schema', 'Whole scheme')}
              </Action>
            )}
            <div className="heading-end">
              <UndoMenu onError={fail} />
            </div>
          </div>
          {drawn && <ChemistryBar panel={panel} drawingView={drawingView} onPanel={openPanel} runOctet={runOctet} />}
          {drawn && <DrawingModeBar mode={drawingView.mode} onDone={() => runOctet('studio_tool_select')} />}
          {drawingIssue && (
            <div className="drawing-notice">
              {drawingIssue
                .replace('vor dem Import', 'für die Analyse')
                .replace('before importing', 'for the analysis')}
            </div>
          )}
          {activeDraft && (
            <div className="return-draft">
              <span>{t('Entwurf für das Schema', 'Scheme draft')}</span>
              <button onClick={() => returnDraft()}>{t('Ins Schema einsetzen', 'Place in scheme')}</button>
              <button onClick={() => returnDraft(true)}>{t('Entwurf verwerfen', 'Discard draft')}</button>
            </div>
          )}
          <div className={'workarea ' + (sidePanel ? 'analysis-editor-split' : picker ? 'picker-editor-split' : '')}>
            <div
              className={'editor-surface' + (!editorVisible && panel === 'export' ? ' export-drawing-surface' : '')}
              hidden={!editorVisible && panel !== 'export'}
            >
              {!current && (
                <div className="empty-library">
                  <h2>{t('Neue Zeichnung anlegen', 'Create a drawing')}</h2>
                  <div className="button-row">
                    <button
                      onClick={() => {
                        store.addMolecule();
                        closePanel();
                      }}
                    >
                      {t('Neues Molekül', 'New molecule')}
                    </button>
                    <button
                      onClick={() => {
                        store.addReaction();
                        closePanel();
                      }}
                    >
                      {t('Neues Schema', 'New scheme')}
                    </button>
                    <button onClick={() => setNewPolymer(true)}>{t('Neues Polymer', 'New polymer')}</button>
                  </div>
                </div>
              )}
              {polymer && (
                <PanelBoundary key={drawingKey} onClose={() => setLoadKey(k => k + 1)}>
                  <PolymerEditor
                    key={polymer.id}
                    polymer={polymer}
                    readonly={s.readonly}
                    actions={polymerActions}
                    onError={fail}
                    onNotice={notify}
                    onOpenMolecule={async (name, smiles) => {
                      const r = await chem('import', { text: smiles });
                      closePanel();
                      store.addMolecule(name, r.graph);
                      notify(
                        t(
                          'Als Molekül angelegt (eine Kopie: Änderungen daran ändern das Polymer nicht).',
                          'Created as a molecule (a copy: editing it does not change the polymer).',
                        ),
                      );
                      requestAnimationFrame(() => window.dispatchEvent(new Event('studio-fit')));
                    }}
                    onSettings={() => openPanel('settings', { tab: 'assistant' })}
                  />
                </PanelBoundary>
              )}
              {drawing && (
                <PanelBoundary drawing key={drawingKey} onClose={() => setLoadKey(k => k + 1)}>
                  <OctetSurface
                    drawing={drawing}
                    name={
                      shownName(s.kind === 'schema' ? reaction?.name : store.molecule?.name) ||
                      t('Zeichnung', 'Drawing')
                    }
                    enabled={editorVisible}
                    elementsOpen={panel === 'elements'}
                    pane={editorPane}
                    onPanel={openPanel}
                    onProblems={setDrawingProblems}
                    onFile={menuAction}
                    onActions={connectEditor}
                    onError={fail}
                    onIssue={setDrawingIssue}
                    language={language}
                    onView={setDrawingView}
                    onPlace={(item, [x, y]) => insertMolecule(item, { x: x * 40, y: -y * 40 })}
                  />
                </PanelBoundary>
              )}
            </div>
            {(sidePanel || picker) && (
              <Splitter
                area="after"
                width={panelWidth}
                min={330}
                max={parent => parent - 240}
                onChange={setPanelWidth}
                label={t('Breite des Seitenbereichs', 'Side panel width')}
              />
            )}
            {compact ? (
              <CompactDialog label={panel} onClose={closePanel}>
                <ToolPanel {...panelProps} key={panel + s.documentId} kind={panel} />
              </CompactDialog>
            ) : panel === 'export' && polymer ? (
              <div className="panel-surface">
                <PolymerExport polymer={polymer} onClose={closePanel} onError={fail} onNotice={notify} />
              </div>
            ) : panel ? (
              <div
                className="panel-surface"
                style={
                  (sidePanel || picker) && panelWidth
                    ? { flex: '0 1 ' + panelWidth + 'px', maxWidth: 'none' }
                    : undefined
                }
              >
                <ToolPanel {...panelProps} key={panel + s.documentId} kind={panel} />
              </div>
            ) : null}
          </div>
        </main>
      </div>
      <footer className="statusbar">
        <span className={s.saveState.includes('fehlgeschlagen') ? 'bad' : ''}>
          {s.saveState === 'Gespeichert' ? <Check size={14} /> : <Save size={14} />}{' '}
          {language === 'en' ? saveStates[s.saveState] || undoStatus(s.saveState) || s.saveState : s.saveState}
          {s.dirty ? ' •' : ''}
        </span>
        <span className="structure-status">
          {structureStatus(
            validation,
            graph,
            language,
            t,
            reaction ? { structures: reaction.objects.filter(o => o.graph).length } : undefined,
          )}
        </span>
        <TaskIndicator onOpen={openPanel} onError={fail} />
        <DownloadIndicator onError={fail} onNotice={notify} beforeInstall={() => confirmUnsaved('close')} />
        <span className="notice" aria-live="polite">
          {notice}
        </span>
        <span
          title={t(
            'Online-Abfragen (Namensabgleich, Datenbanksuche) gibt es nur auf ausdrücklichen Klick.',
            'Online lookups (name check, database search) only run when you ask for them.',
          )}
        >
          {assistantStatus?.mode === 'online'
            ? t('Online-KI aktiv', 'Online AI active')
            : t('Lokal · offline nutzbar', 'Local · works offline')}
        </span>
      </footer>
      <div id="studio-octet-overlays" className="studio-octet-overlay" />
      {newPolymer && <NewPolymerDialog onClose={() => setNewPolymer(false)} onError={fail} />}
      <UpdatePrompt booted={booted} onError={fail} onNotice={notify} beforeInstall={() => confirmUnsaved('close')} />
      <CommandPalette onPanel={name => openPanel(name)} onAction={action => menuRef.current(action)} />
    </div>
  );
}
