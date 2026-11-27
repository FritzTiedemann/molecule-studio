import React, { useLayoutEffect, useRef, useState } from 'react';
import Editor, {
  type OctetActions,
  type EditorPaneTarget,
  type DrawingProblem,
  type OctetHost,
  type AtomNoteKind,
  type AtomNoteLayout,
} from '@studio/octet-editor';
import { label } from './app-language';
import {
  drawingIsBlank,
  identify,
  openOctet,
  patchDrawing,
  projectDrawing,
  snapshot,
  type DrawingIdentity,
  type OctetDrawing,
} from './octet-document';
import { studioToOctet } from './octet-exchange';
import { store } from './store';
import { signedAngle } from './bond-angles';
import type { Graph, Molecule, Reaction, SceneObject } from './types';

type Source = Graph | Reaction;
export function collectAtomNotes(source: Source, ids: string[], mapping = false) {
  const notes: OctetHost['notes'] = [],
    atomNotes: OctetHost['atomNotes'] = [];
  const index = new Map(ids.map((id, i) => [id, i]));
  const roman = (n: number) => (window as any).StudioAnnotations.roman(n);
  for (const g of Array.isArray((source as Reaction).objects)
    ? (source as Reaction).objects.flatMap(o => (o.graph ? [o.graph] : []))
    : [source as Graph]) {
    const oxidation = g.presentation?.oxidation,
      polarity = g.presentation?.partialCharges,
      formal = g.presentation?.formalCharges;
    const stamp = (window as any).StudioAnnotations.stamp(g);
    for (const a of g.atoms) {
      const i = index.get(a.id);
      if (i === undefined) continue;
      const value = oxidation?.values?.[a.id],
        manual = polarity?.manual?.[a.id],
        partial = polarity?.values?.[a.id];
      const add = (
        type: AtomNoteKind,
        text: string,
        layout: AtomNoteLayout | undefined,
        defaultVisible: boolean,
        extra: Partial<OctetHost['notes'][number]> = {},
      ) => {
        const visible = layout?.visible ?? defaultVisible,
          scale = layout?.scale ?? 1;
        atomNotes.push({ index: i, type, visible, scale });
        if (visible)
          notes.push({
            index: i,
            type,
            text,
            scale,
            offset: layout?.offset,
            angle: layout?.angle,
            free: layout?.free,
            ...extra,
          });
      };
      if (oxidation?.visible && oxidation.stamp === stamp && Number.isInteger(value)) {
        const presentation = oxidation.labels?.[a.id] as AtomNoteLayout | undefined;
        const visible =
          a.element !== 'C' ||
          (oxidation.showCarbons ?? g.presentation?.carbons === 'show') ||
          g.presentation?.atomLabels?.[a.id] === 'show';
        add('oxidation', roman(value), presentation, visible, {
          force: presentation?.visible === true,
          revealCarbon: a.element === 'C' && (oxidation.showCarbons || presentation?.visible === true),
        });
      }
      if (polarity && polarity.visible !== false) {
        const layout = polarity.labels?.[a.id];
        if (typeof manual === 'number') add('polarity', 'δ ' + manual.toFixed(3).replace('-', '−'), layout, true);
        else if (manual === '+' || manual === '-') add('polarity', manual === '+' ? 'δ+' : 'δ−', layout, true);
        else if (
          !a.formulaIndex &&
          polarity.visible &&
          polarity.stamp === stamp &&
          manual === undefined &&
          Number.isFinite(partial)
        ) {
          const numeric = polarity.mode === 'number';
          add(
            'polarity',
            numeric ? 'δ ' + partial.toFixed(3).replace('-', '−') : partial >= 0 ? 'δ+' : 'δ−',
            layout,
            numeric || (!!polarity.eligible?.includes(a.id) && Math.abs(partial) >= 0.025),
          );
        }
      }
      const chargeFormat = formal?.labels?.[a.id] as AtomNoteLayout | undefined;
      // Files edited before the native charge controls store manually formatted labels on the graph.
      if (
        a.charge &&
        chargeFormat &&
        (chargeFormat.visible === false ||
          (chargeFormat.scale ?? 1) !== 1 ||
          Number.isFinite(chargeFormat.angle) ||
          chargeFormat.free ||
          chargeFormat.offset?.some(Boolean))
      )
        add(
          'formal',
          (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : '') + (a.charge > 0 ? '+' : '−'),
          chargeFormat,
          true,
        );
      if (mapping && a.atomMap) notes.push({ index: i, text: String(a.atomMap), type: 'mapping' });
    }
  }
  return { notes, atomNotes };
}
const histories = new Map<string, { history: any; text: string }>();
window.addEventListener('studio-project-loaded', () => histories.clear());
window.addEventListener('studio-drawings-removed', e => {
  const { projectId, ids } = (e as CustomEvent).detail;
  for (const id of ids) histories.delete(projectId + '/' + id);
});
const activeKey = () => store.state.projectId + '/' + store.state.documentId;

type Props = {
  drawing: Molecule | Reaction;
  name: string;
  enabled: boolean;
  elementsOpen: boolean;
  onFile: (command: string) => void;
  onError: (error: unknown) => void;
  onIssue: (issue?: string) => void;
  onActions: (actions: OctetActions | null) => void;
  pane: EditorPaneTarget | null;
  onPlace: (item: any, point: [number, number]) => void;
  onPanel: (panel: string, data?: any) => void;
  onProblems: (problems: DrawingProblem[]) => void;
  language: 'de' | 'en';
  onView: (view: import('./octet-editor').DrawingView) => void;
};
export function OctetSurface({
  drawing: row,
  name,
  enabled,
  elementsOpen,
  onFile,
  onError,
  onIssue,
  onActions,
  pane,
  onPanel,
  onProblems,
  language,
  onView,
  onPlace,
}: Props) {
  const [key] = useState(activeKey);
  const source: Source = 'objects' in row ? (row as Reaction) : row.graph;
  const settings = store.state.document.settings;
  const [opened] = useState(() => openOctet(source, row.octetDrawing as OctetDrawing | undefined, settings));
  const [previous] = useState(() => histories.get(key));
  // Whether the drawing is empty, from what the editor holds (text, arrows and shapes count, not only atoms).
  const [blank, setBlank] = useState(() => drawingIsBlank(opened.mol));
  const current = useRef<{
    raw: any;
    ids: DrawingIdentity;
    projection: ReturnType<typeof studioToOctet>;
    source: Source;
    text?: string;
    persisted?: string;
    restoring?: boolean;
    pending?: DrawingIdentity;
    historyIds: WeakMap<object, DrawingIdentity>;
  }>({
    raw: opened.mol,
    ids: opened.identity,
    projection: opened.projected,
    source,
    persisted: row.octetDrawing?.text,
    historyIds: new WeakMap(),
  });
  const controls = useRef<OctetActions | null>(null);
  const [mappingPreview, setMappingPreview] = useState<Reaction | null>(null);
  useLayoutEffect(() => {
    const show = () =>
      controls.current?.select(
        store.state.selection.atoms.flatMap(id => {
          const i = current.current.ids.atoms.indexOf(id);
          return i < 0 ? [] : [i];
        }),
      );
    const map = (e: Event) => setMappingPreview((e as CustomEvent).detail);
    const fit = () => controls.current?.run('zoom_fit');
    window.addEventListener('studio-analysis-show', show);
    window.addEventListener('studio-analysis-preview', map);
    window.addEventListener('studio-fit', fit);
    return () => {
      window.removeEventListener('studio-analysis-show', show);
      window.removeEventListener('studio-analysis-preview', map);
      window.removeEventListener('studio-fit', fit);
    };
  }, []);
  const wire = (actions: OctetActions | null) => {
    controls.current = actions;
    onActions(actions);
  };

  useLayoutEffect(() => {
    const state = current.current;
    if (key !== activeKey()) return;
    const stored = row.octetDrawing as OctetDrawing | undefined;
    if (stored?.text !== state.persisted) {
      const restored = openOctet(source, stored, settings);
      state.persisted = stored?.text;
      state.source = source;
      state.projection = restored.projected;
      state.pending = restored.identity;
      state.restoring = true;
      controls.current?.replace(restored.mol, true);
      return;
    }
    if (state.source === source) return;
    try {
      const next = studioToOctet(source, settings);
      const patch = patchDrawing(state.raw, state.ids, state.projection, next);
      state.projection = next;
      state.source = source;
      if (patch) {
        state.pending = patch.identity;
        controls.current?.replace(patch.mol);
      }
    } catch (error) {
      onError(error);
    }
  }, [source, settings, key]);

  const changed = (mol: any, history: any) => {
    if (key !== activeKey()) return;
    setBlank(drawingIsBlank(mol));
    try {
      const state = current.current,
        native = history.stack[history.at];
      const ids = state.pending || state.historyIds.get(native) || identify(mol, state.raw, state.ids);
      const record = snapshot(mol, ids);
      const first = state.text === undefined,
        same = record.text === state.text;
      state.raw = mol;
      state.ids = ids;
      state.historyIds.set(native, ids);
      state.pending = undefined;
      state.text = record.text;
      histories.delete(key);
      histories.set(key, { history, text: record.text });
      if (histories.size > 8) histories.delete(histories.keys().next().value!);
      const restored = state.restoring;
      state.restoring = false;
      if (same && !restored) return;
      const view = projectDrawing(mol, ids, state.source, name);
      onIssue(view.issue || (first && 'readIssue' in opened ? opened.readIssue : undefined));
      if (first || restored || store.state.readonly) return;
      state.persisted = record.text;
      store.change('Zeichnung bearbeiten', () => {
        if (store.state.kind === 'schema') {
          const r = store.reaction!;
          Object.assign(r, view.value, { octetDrawing: record });
          if (store.state.editObjectId && !r.objects.some(o => o.id === store.state.editObjectId))
            store.state.editObjectId = undefined;
          state.source = r;
        } else {
          const m = store.molecule!;
          m.graph = view.value as Graph;
          m.octetDrawing = record;
          state.source = m.graph;
        }
        state.projection = studioToOctet(state.source, store.state.document.settings);
      });
    } catch (error) {
      onError(error);
    }
  };
  const selection = (indices: Set<number>) => {
    if (key !== activeKey()) return;
    const atoms = [...indices].flatMap(i => (current.current.ids.atoms[i] ? [current.current.ids.atoms[i]] : []));
    const graph = store.graph;
    const previous = store.state.selection;
    const atomSet = new Set(atoms);
    const bonds = graph?.bonds.filter(b => atomSet.has(b.a) && atomSet.has(b.b)).map(b => b.id) || [];
    const objects =
      store.reaction?.objects.filter(o => o.graph?.atoms.some(a => atomSet.has(a.id))).map(o => o.id) || [];
    if (JSON.stringify({ atoms, bonds, objects }) !== JSON.stringify(previous))
      store.set({ selection: { atoms, bonds, objects } });
    window.dispatchEvent(new CustomEvent('studio-drawing-selection', { detail: atoms }));
  };
  const index = new Map(current.current.ids.atoms.map((id, i) => [id, i]));
  const { notes, atomNotes } = collectAtomNotes(
    mappingPreview || source,
    current.current.ids.atoms,
    !!mappingPreview?.showAtomMaps,
  );
  const onAtomNote = (i: number, type: AtomNoteKind, patch: AtomNoteLayout | 'delete') => {
    const id = current.current.ids.atoms[i];
    if (!id || store.state.readonly) return;
    const title =
      type === 'oxidation'
        ? label('Oxidationszahl bearbeiten', 'Edit oxidation state')
        : type === 'polarity'
          ? label('Partialladung bearbeiten', 'Edit partial charge')
          : label('Formalladung formatieren', 'Format formal charge');
    const key = type === 'oxidation' ? 'oxidation' : type === 'polarity' ? 'partialCharges' : 'formalCharges';
    store.change(
      title,
      () => {
        const g = store.reaction
          ? store.reaction.objects.find(o => o.graph?.atoms.some(a => a.id === id))?.graph
          : store.graph;
        if (!g) return;
        g.presentation ??= {};
        const policy = (g.presentation[key] ??= {});
        const labels = (policy.labels ??= {});
        if (patch !== 'delete') {
          labels[id] = { ...labels[id], ...patch };
          return;
        }
        delete labels[id];
        if (type === 'formal') g.atoms.find(a => a.id === id)!.charge = 0;
        else {
          delete policy.values?.[id];
          if (type === 'polarity') {
            delete policy.manual?.[id];
            if (policy.eligible) policy.eligible = policy.eligible.filter((atom: string) => atom !== id);
          } else delete policy.hydrogens?.[id];
        }
      },
      patch === 'delete' && type === 'formal',
    );
  };
  const selectedGraph = store.graph,
    schema = store.state.kind === 'schema';
  const targetAtoms = (selectedGraph?.atoms ?? []).flatMap(a => (index.has(a.id) ? [index.get(a.id)!] : []));
  type Lock = import('./octet-editor').AngleLock;
  type StoredLock = { a: string; vertex: string; b: string; degrees: number | null };
  const lockKey = ({ a, vertex, b }: StoredLock) => [vertex, ...[a, b].sort()].join('/');
  const angleLocks: Lock[] = [];
  const lengthLocks: import('./bond-angles').LengthLock[] = [];
  const bondIndex = new Map(current.current.ids.bonds.map((id, i) => [id, i]));
  const objects = schema ? (store.reaction?.objects ?? []) : [{ graph: store.graph, angleLocked: false }];
  for (const object of objects) {
    const g = object.graph;
    if (!g) continue;
    for (const bond of g.bonds) {
      const id = bondIndex.get(bond.id),
        scale = schema ? (object as SceneObject).scale || 1 : 1;
      if (id !== undefined && Number.isFinite(bond.lockedLength) && bond.lockedLength > 0)
        lengthLocks.push({ bond: id, length: (bond.lockedLength * scale) / 40 });
    }
    const records = new Map<string, StoredLock>();
    if (object.angleLocked) {
      const adjacency = new Map<string, string[]>();
      for (const { a, b } of g.bonds) {
        if (!adjacency.has(a)) adjacency.set(a, []);
        if (!adjacency.has(b)) adjacency.set(b, []);
        adjacency.get(a)!.push(b);
        adjacency.get(b)!.push(a);
      }
      const atoms = new Map(g.atoms.map(a => [a.id, [a.x, a.y]]));
      for (const [vertex, neighbors] of adjacency) {
        neighbors.forEach((a, i) =>
          neighbors.slice(i + 1).forEach(b => {
            const start = atoms.get(a),
              center = atoms.get(vertex),
              end = atoms.get(b);
            if (!start || !center || !end) return;
            const degrees = Math.abs(signedAngle(start, center, end));
            if (Number.isFinite(degrees)) {
              const lock = { a, vertex, b, degrees };
              records.set(lockKey(lock), lock);
            }
          }),
        );
      }
    }
    for (const lock of (Array.isArray(g.presentation?.angleLocks) ? g.presentation.angleLocks : []) as StoredLock[])
      if (lock?.a && lock?.vertex && lock?.b) records.set(lockKey(lock), lock);
    for (const { a, vertex, b, degrees } of records.values()) {
      const i = index.get(a),
        v = index.get(vertex),
        j = index.get(b);
      if (degrees !== null && i !== undefined && v !== undefined && j !== undefined)
        angleLocks.push({ a: i, vertex: v, b: j, degrees });
    }
  }
  const angleLock = ({ a, vertex, b, degrees }: Lock, locked: boolean) => {
    const ids = current.current.ids.atoms,
      entry: StoredLock = { a: ids[a], vertex: ids[vertex], b: ids[b], degrees: locked ? degrees : null };
    if (!entry.a || !entry.vertex || !entry.b) return;
    store.change(
      locked ? 'Bindungswinkel fixieren' : 'Bindungswinkel freigeben',
      () => {
        const g = schema
          ? store.reaction?.objects.find(o => o.graph?.atoms.some(a => a.id === entry.vertex))?.graph
          : store.graph;
        if (!g) return;
        const existing = (g.presentation?.angleLocks ?? []) as StoredLock[];
        g.presentation = {
          ...g.presentation,
          angleLocks: [...existing.filter(x => lockKey(x) !== lockKey(entry)), entry],
        };
      },
      false,
    );
  };
  return (
    <div
      className="octet-surface"
      aria-label={language === 'en' ? 'Drawing canvas' : 'Zeichenfläche'}
      data-readonly={store.state.readonly || undefined}
    >
      <Editor
        studio={{
          initial: opened.mol,
          initialHistory: previous?.text === row.octetDrawing?.text ? previous?.history : undefined,
          name,
          enabled,
          elementsOpen,
          schema,
          selectedComponents: store.state.selection.objects.length,
          language,
          targetAtoms,
          angleLocks,
          lengthLocks,
          showLockedAngles: !!settings.showLockedAngles,
          onAngleLock: angleLock,
          onView,
          onPlace,
          pane,
          onPanel,
          onProblems,
          writable: !store.state.readonly,
          docking: store.state.docking,
          notes,
          atomNotes,
          onAtomNote,
          compactAtomLabels: settings.compactAtomLabels === true,
          showMaps: !mappingPreview && store.reaction?.showAtomMaps !== false,
          onChange: changed,
          onSelection: selection,
          onActions: wire,
          onFile,
        }}
      />
      {!schema && blank && !store.state.readonly && (
        // Where to start, on an empty drawing only (text, no second set of buttons: every function has one place).
        <p className="canvas-empty-hint" aria-hidden="true">
          {language === 'en'
            ? 'Draw with the palette on the left, or fetch a substance with “Search”. Examples to try are under Help (?).'
            : 'Mit der Palette links zeichnen oder einen Stoff über „Suche“ holen. Beispiele zum Ausprobieren stehen unter Hilfe (?).'}
        </p>
      )}
    </div>
  );
}
