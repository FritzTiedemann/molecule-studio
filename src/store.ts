import { syncHostDrawing } from './octet-document';
import { studioVersion } from './version';
import { label, label as ui } from './app-language';
import './vendor/document-library.js';
import './vendor/document-history.js';
import { clone, uid, chemicalStamp, StudioFlow, StudioJoints } from './core';
import type { Document, DrawingKind, EditorState, Graph, Project, Reaction, Molecule, Selection } from './types';
import { normalizePolymer, type Polymer } from './polymer/model';

/** The list of a project that holds drawings of a kind. */
export const rowsOf = (p: Project, kind: DrawingKind): any[] =>
  kind === 'molecule' ? p.molecules : kind === 'schema' ? p.reactions : (p.polymers ??= []);
/** Every drawing of a project with its kind, molecules first, then schemes, then polymers. */
export const drawingsOf = (p: Project) => [
  ...p.molecules.map(m => ({ kind: 'molecule' as const, id: m.id, item: m as any })),
  ...p.reactions.map(r => ({ kind: 'schema' as const, id: r.id, item: r as any })),
  ...(p.polymers || []).map(x => ({ kind: 'polymer' as const, id: x.id, item: x as any })),
];
/** Projects with polymers are written as format 5; without, as format 4, which older versions still open. */
export const formatFor = (doc: Document) => (doc.projects.some(p => p.polymers?.length) ? 5 : 4);
export const emptyGraph = (): Graph => ({
  atoms: [],
  bonds: [],
  depiction: 'skeleton',
  presentation: { viewMode: '2d' },
});
export function newDocument(name = label('Neues Projekt', 'New project')): Document {
  const p: Project = {
    id: uid(),
    name,
    molecules: [{ id: uid(), name: label('Neues Molekül', 'New molecule'), graph: emptyGraph() }],
    reactions: [{ id: uid(), name: label('Neues Schema', 'New scheme'), objects: [], joints: [] }],
    polymers: [],
    folders: [],
    layouts: [],
  };
  return {
    formatVersion: 4,
    appVersion: studioVersion,
    projects: [p],
    templates: [],
    database: [],
    settings: { style: 'acs', compactAtomLabels: true },
  };
}
export function migrate(raw: any): Document {
  if (raw.formatVersion && raw.formatVersion > 5)
    throw Error(
      label(
        'Dieses Projekt benötigt eine neuere Molecule-Studio-Version.',
        'This project needs a newer version of Molecule Studio.',
      ),
    );
  const doc = clone(raw);
  if (/^4\.[01]\./.test(doc.appVersion || '') && doc.settings?.style === 'acs') {
    doc.settings.style = 'legacy';
    if (doc.settings.customStyle) {
      doc.settings.customStyle = { doubleMode: 'joined', ...doc.settings.customStyle, id: 'legacy' };
    }
  }
  if (!Array.isArray(doc.projects) || !doc.projects.length)
    throw Error(label('Keine Projekte in dieser Datei.', 'No projects in this file.'));
  if (doc.projects.length > 200) throw Error('Zu viele Projekte.');
  if (doc.attachments !== undefined) {
    const ok =
      doc.attachments &&
      typeof doc.attachments === 'object' &&
      Object.entries(doc.attachments).every(
        ([k, a]: [string, any]) =>
          /^[0-9a-f]{64}$/.test(k) && a && typeof a.text === 'string' && typeof a.name === 'string',
      );
    if (!ok) throw Error(label('Die angehängten Dateien sind nicht lesbar.', 'The attached files cannot be read.'));
  }
  for (const p of doc.projects) {
    p.molecules ??= [];
    p.reactions ??= [];
    for (const m of p.molecules) {
      if (!m.graph?.atoms || !m.graph?.bonds)
        throw Error(label('Ein Molekül enthält keinen lesbaren Graphen.', 'A molecule contains no readable graph.'));
    }
    for (const r of p.reactions) r.objects ??= [];
    if (p.polymers !== undefined && !Array.isArray(p.polymers))
      throw Error(label('Die Polymerliste ist nicht lesbar.', 'The polymer list cannot be read.'));
    p.polymers = (p.polymers || []).map(normalizePolymer);
    // A coordinate file that is missing from the project: the polymer keeps its sequence, the 3D view says so.
    (window as any).StudioLibrary.normalize(p);
  }
  return {
    ...doc,
    formatVersion: formatFor(doc),
    appVersion: studioVersion,
    templates: doc.templates || [],
    database: doc.database || [],
    settings: doc.settings || { style: 'acs' },
  };
}
const emptySelection = (): Selection => ({ atoms: [], bonds: [], objects: [] });
export class DocumentStore {
  historyGroup: string | undefined;
  beginHistoryGroup() {
    this.historyGroup = uid();
  }
  endHistoryGroup() {
    this.historyGroup = undefined;
  }
  state: EditorState;
  listeners = new Set<() => void>();
  history = new (window as any).StudioHistory.History();
  get historyKey() {
    return (window as any).StudioHistory.scope(this.state.projectId, this.state.kind, this.state.documentId);
  }
  get past(): any[] {
    return this.history.past(this.historyKey);
  }
  get future(): any[] {
    return this.history.future(this.historyKey);
  }
  constructor() {
    const document = newDocument();
    this.state = {
      document,
      projectId: document.projects[0].id,
      documentId: document.projects[0].molecules[0].id,
      kind: 'molecule',
      selection: emptySelection(),
      tool: 'select',
      element: 'C',
      order: 1,
      bondStyle: 'plain',
      bondEdit: 'order',
      bondKind: 'covalent',
      length: 40,
      docking: true,
      dirty: false,
      revision: 0,
      saveState: 'Noch nicht gespeichert',
    };
  }
  subscribe = (callback: () => void) => {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  };
  snapshot = () => this.state;
  emit() {
    this.state = { ...this.state };
    for (const f of this.listeners) f();
  }
  get project() {
    return this.state.document.projects.find(p => p.id === this.state.projectId)!;
  }
  get molecule(): Molecule | undefined {
    return this.project?.molecules.find(m => m.id === this.state.documentId);
  }
  get reaction(): Reaction | undefined {
    return this.project?.reactions.find(r => r.id === this.state.documentId);
  }
  get polymer(): Polymer | undefined {
    return this.state.kind === 'polymer'
      ? this.project?.polymers?.find(x => x.id === this.state.documentId)
      : undefined;
  }
  get graph(): Graph | undefined {
    return this.state.editObjectId
      ? this.reaction?.objects.find(o => o.id === this.state.editObjectId)?.graph
      : this.state.kind === 'molecule'
        ? this.molecule?.graph
        : undefined;
  }
  set(patch: Partial<EditorState>) {
    Object.assign(this.state, patch);
    this.emit();
  }
  select(kind: DrawingKind, id: string, projectId = this.state.projectId) {
    this.endHistoryGroup();
    this.set({ kind, documentId: id, projectId, editObjectId: undefined, selection: emptySelection(), tool: 'select' });
  }
  change(label: string, mutate: (doc: Document) => void, chemical = true, extraScopes: string[] = []) {
    if (this.state.readonly) throw Error(ui('Dieses Projekt ist schreibgeschützt.', 'This project is read-only.'));
    const before = { projectId: this.state.projectId, kind: this.state.kind, documentId: this.state.documentId },
      old = this.state.document;
    // Saved results and attached files are not copied for each change: they are replaced as a whole when they
    // change (attachments: a polymer's coordinates, up to 20 MB each).
    this.state.document = {
      ...clone({ ...old, analysisResults: undefined, attachments: undefined }),
      ...(old.analysisResults ? { analysisResults: old.analysisResults } : {}),
      ...(old.attachments ? { attachments: old.attachments } : {}),
    };
    try {
      mutate(this.state.document);
    } catch (error) {
      this.state.document = old;
      throw error;
    }
    const plain = (d: Document) => JSON.stringify({ ...d, attachments: undefined });
    if (old.attachments === this.state.document.attachments && plain(old) === plain(this.state.document)) return;
    if (chemical) {
      for (const p of this.state.document.projects)
        for (const m of p.molecules) {
          const original = old.projects.find(x => x.id === p.id)?.molecules.find(x => x.id === m.id);
          if (original && chemicalStamp(original.graph) !== chemicalStamp(m.graph)) {
            m.nameStale = true;
            m.nameVerified = false;
            delete m.analysis;
          }
        }
      for (const p of this.state.document.projects)
        for (const r of p.reactions) {
          const prior = old.projects.find(x => x.id === p.id)?.reactions.find(x => x.id === r.id);
          if (
            prior &&
            JSON.stringify(prior.objects.map(o => o.graph && chemicalStamp(o.graph))) !==
              JSON.stringify(r.objects.map(o => o.graph && chemicalStamp(o.graph)))
          ) {
            if (r.mechanism) r.mechanism.verified = false;
            for (const o of r.objects)
              if (o.graph)
                for (const item of [...o.graph.atoms, ...o.graph.bonds])
                  if (item.highlightSource === 'mapping') {
                    delete item.highlightColor;
                    delete item.highlightSource;
                  }
          }
        }
    }
    try {
      for (const project of this.state.document.projects) {
        const previous = old.projects.find(p => p.id === project.id);
        if (!previous) continue;
        const drawings = new Map([...previous.molecules, ...previous.reactions].map(row => [row.id, row]));
        for (const row of [...project.molecules, ...project.reactions]) {
          const prior = drawings.get(row.id);
          if (prior) syncHostDrawing(prior, row, this.state.document.settings);
        }
      }
    } catch (error) {
      this.state.document = old;
      throw error;
    }
    this.history.record(
      old,
      this.state.document,
      label,
      (window as any).StudioHistory.scope(before.projectId, before.kind, before.documentId),
      this.historyGroup,
      extraScopes,
    );
    this.set({
      dirty: true,
      revision: this.state.revision + 1,
      saveState: 'Ungespeicherte Änderungen',
      undoLabel: label,
    });
  }
  replaceGraph(graph: Graph, label: string, chemical = true) {
    const old = this.graph,
      next = clone(graph);
    if (next.graphics === undefined && old?.graphics) next.graphics = clone(old.graphics);
    if (next.spectra === undefined && old?.spectra) next.spectra = clone(old.spectra);
    if (next.spectra) {
      const ids = new Set(next.atoms.map(atom => atom.id));
      for (const row of next.spectra)
        if (row.links)
          for (const key of Object.keys(row.links)) {
            row.links[key] = row.links[key].filter(id => ids.has(id));
          }
    }
    this.change(
      label,
      () => {
        if (this.state.editObjectId) this.reaction!.objects.find(o => o.id === this.state.editObjectId)!.graph = next;
        else this.molecule!.graph = next;
        if (this.reaction) {
          StudioJoints.clean(this.reaction);
          StudioFlow.sync(this.reaction);
        }
      },
      chemical,
    );
  }
  /** Replaces a polymer document (the polymer editor's edits are whole-document changes; undo restores the old one). */
  replacePolymer(
    next: Polymer,
    label = 'Polymer ändern',
    attachment?: { hash: string; file: import('./types').Attachment },
  ) {
    this.change(
      label,
      () => {
        const rows = this.project.polymers!,
          index = rows.findIndex(x => x.id === next.id);
        if (index < 0) throw Error(ui('Das Polymer ist nicht mehr vorhanden.', 'The polymer no longer exists.'));
        // A structure found or predicted for this polymer is stored with it in the same step (one undo).
        if (attachment)
          this.state.document.attachments = { ...this.state.document.attachments, [attachment.hash]: attachment.file };
        rows[index] = clone(next);
      },
      false,
    );
  }
  /** attachment: a coordinate file the polymer refers to (by its SHA-256), added in the same step. */
  addPolymer(polymer: Polymer, folderId?: string, attachment?: { hash: string; file: import('./types').Attachment }) {
    this.change(
      'Polymer hinzufügen',
      () => {
        (window as any).StudioLibrary.checkFolder(this.project, folderId);
        if (attachment)
          this.state.document.attachments = { ...this.state.document.attachments, [attachment.hash]: attachment.file };
        (this.project.polymers ??= []).push({ ...clone(polymer), ...(folderId ? { folderId } : {}) });
      },
      false,
    );
    this.select('polymer', polymer.id);
    return polymer.id;
  }
  replaceReaction(r: Reaction, label = 'Schema ändern', chemical = false) {
    this.change(
      label,
      () => {
        const index = this.project.reactions.findIndex(x => x.id === r.id);
        this.project.reactions[index] = clone(r);
      },
      chemical,
    );
  }
  undo(id?: number) {
    const item = id === undefined ? this.past.at(-1) : this.past.find(x => x.id === id);
    if (!item) return;
    this.applyHistory(item.id, false);
  }
  redo() {
    const item = this.future.at(-1);
    if (item) this.applyHistory(item.id, true);
  }
  applyHistory(id: number, redo: boolean) {
    const result = this.history.apply(this.state.document, this.historyKey, id, redo);
    this.state.document = result.document;
    const restored = result.created || result.restored;
    if (restored) {
      this.state.projectId = restored.project;
      this.state.documentId = restored.id;
      this.state.kind = (window as any).StudioHistory.KIND[restored.key];
    }
    let project =
      this.state.document.projects.find(p => p.id === this.state.projectId) || this.state.document.projects[0];
    if (!project)
      throw Error(label('Mindestens ein Projekt muss erhalten bleiben.', 'At least one project must remain.'));
    const present = rowsOf(project, this.state.kind).some(x => x.id === this.state.documentId);
    if (!present && result.fallbackKey) {
      const [pid, kind, id] = result.fallbackKey.split('/'),
        other = this.state.document.projects.find(p => p.id === pid),
        rows = other && rowsOf(other, kind);
      if (rows?.some(x => x.id === id)) {
        this.state.projectId = pid;
        this.state.documentId = id;
        this.state.kind = kind;
        project = other!;
      }
    }
    const stillPresent = rowsOf(project, this.state.kind).some(x => x.id === this.state.documentId);
    const fallback = drawingsOf(project)[0];
    this.set({
      projectId: project.id,
      documentId: stillPresent ? this.state.documentId : fallback?.id || 'library',
      kind: stillPresent ? this.state.kind : fallback?.kind || 'molecule',
      selection: emptySelection(),
      editObjectId: undefined,
      dirty: true,
      revision: this.state.revision + 1,
      saveState: (redo ? 'Wiederholt: ' : 'Rückgängig: ') + result.label,
      undoLabel: this.past.at(-1)?.label,
    });
  }
  load(document: Document, binding: any = {}) {
    window.dispatchEvent(new Event('studio-project-loaded'));
    this.history.clear();
    const p = document.projects[0],
      first = drawingsOf(p)[0];
    this.set({
      document,
      projectId: p.id,
      documentId: first?.id || 'library',
      kind: first?.kind || 'molecule',
      editObjectId: undefined,
      selection: emptySelection(),
      dirty: false,
      revision: this.state.revision + 1,
      path: binding.legacy ? undefined : binding.path,
      token: binding.legacy ? undefined : binding.token,
      readonly: binding.readonly,
      saveState: binding.legacy
        ? 'Altprojekt importiert – als neue Datei speichern'
        : binding.path
          ? 'Gespeichert'
          : 'Speicherort wählen',
    });
  }
  addMolecule(name = label('Neues Molekül', 'New molecule'), graph = emptyGraph(), folderId?: string) {
    const id = uid();
    this.change(
      'Molekül hinzufügen',
      () => {
        (window as any).StudioLibrary.checkFolder(this.project, folderId);
        this.project.molecules.push({ id, name, graph: clone(graph), ...(folderId ? { folderId } : {}) });
      },
      false,
    );
    this.select('molecule', id);
    return id;
  }
  addReaction(name = label('Neues Schema', 'New scheme'), folderId?: string) {
    const id = uid();
    this.change(
      'Schema hinzufügen',
      () => {
        (window as any).StudioLibrary.checkFolder(this.project, folderId);
        this.project.reactions.push({ id, name, objects: [], joints: [], ...(folderId ? { folderId } : {}) });
      },
      false,
    );
    this.select('schema', id);
    return id;
  }
  libraryProject(projectId: string) {
    const p = this.state.document.projects.find(p => p.id === projectId);
    if (!p) throw Error(label('Das Projekt ist nicht mehr vorhanden.', 'The project no longer exists.'));
    return p;
  }
  addFolder(projectId: string, name: string) {
    const id = uid();
    this.change(
      'Ordner hinzufügen',
      () => {
        (window as any).StudioLibrary.createFolder(this.libraryProject(projectId), name, id);
      },
      false,
    );
    return id;
  }
  renameFolder(projectId: string, id: string, name: string) {
    this.change(
      'Ordner umbenennen',
      () => {
        (window as any).StudioLibrary.renameFolder(this.libraryProject(projectId), id, name);
      },
      false,
    );
  }
  renameDrawing(projectId: string, kind: DrawingKind, id: string, name: string) {
    this.change(
      'Zeichnung umbenennen',
      () => {
        (window as any).StudioLibrary.rename(this.libraryProject(projectId), kind, id, name);
      },
      false,
    );
  }
  moveDrawing(projectId: string, kind: DrawingKind, id: string, folderId?: string) {
    this.change(
      folderId ? 'Zeichnung in Ordner verschieben' : 'Zeichnung aus Ordner nehmen',
      () => {
        (window as any).StudioLibrary.move(this.libraryProject(projectId), kind, id, folderId);
      },
      false,
    );
  }
  dissolveFolder(projectId: string, id: string) {
    this.change(
      'Ordner auflösen',
      () => {
        (window as any).StudioLibrary.dissolve(this.libraryProject(projectId), id);
      },
      false,
    );
  }
  removeDrawing(projectId: string, kind: DrawingKind, id: string) {
    this.removeDrawings(
      projectId,
      [{ kind, id }],
      kind === 'molecule' ? 'Molekül löschen' : kind === 'schema' ? 'Schema löschen' : 'Polymer löschen',
    );
  }
  removeFolder(projectId: string, folderId: string) {
    const p = this.libraryProject(projectId);
    (window as any).StudioLibrary.checkFolder(p, folderId);
    const items = drawingsOf(p)
      .filter(x => x.item.folderId === folderId)
      .map(({ kind, id }) => ({ kind, id }));
    this.removeDrawings(projectId, items, 'Ordner und Zeichnungen löschen', folderId);
  }
  removeDrawings(projectId: string, items: { kind: DrawingKind; id: string }[], label: string, folderId?: string) {
    const p = this.libraryProject(projectId),
      removed = (kind: string, id: string) => items.some(x => x.kind === kind && x.id === id);
    for (const x of items)
      if (!(window as any).StudioLibrary.rows(p, x.kind).some((row: any) => row.id === x.id))
        throw Error(ui('Die Zeichnung ist nicht mehr vorhanden.', 'The drawing no longer exists.'));
    const active = projectId === this.state.projectId && removed(this.state.kind, this.state.documentId),
      kind = this.state.kind,
      all = drawingsOf(p).map(({ kind, id }) => ({ kind, id })),
      remaining = all.filter(x => !removed(x.kind, x.id));
    const same = remaining.filter(x => x.kind === kind),
      prior = all.filter(x => x.kind === kind).findIndex(x => x.id === this.state.documentId),
      fallback = same[Math.min(Math.max(0, prior), same.length - 1)] || remaining[0],
      next = { kind: fallback?.kind || ('molecule' as DrawingKind), id: fallback?.id || 'library' };
    this.endHistoryGroup();
    this.change(
      label,
      () => {
        const current = this.libraryProject(projectId);
        current.molecules = current.molecules.filter(m => !removed('molecule', m.id));
        current.reactions = current.reactions.filter(r => !removed('schema', r.id));
        if (current.polymers) current.polymers = current.polymers.filter(x => !removed('polymer', x.id));
        if (folderId) current.folders = current.folders?.filter(f => f.id !== folderId);
        if (this.state.document.analysisResults)
          this.state.document.analysisResults = { ...this.state.document.analysisResults };
        if (this.state.document.analysisResults)
          for (const key of Object.keys(this.state.document.analysisResults))
            if (items.some(x => key.startsWith(projectId + '/' + x.id + '/')))
              delete this.state.document.analysisResults[key];
      },
      false,
      active ? [(window as any).StudioHistory.scope(projectId, next.kind, next.id)] : [],
    );
    if (active) this.select(next.kind, next.id, projectId);
    window.dispatchEvent(
      new CustomEvent('studio-drawings-removed', { detail: { projectId, ids: items.map(x => x.id) } }),
    );
  }
}
export const store = new DocumentStore();
