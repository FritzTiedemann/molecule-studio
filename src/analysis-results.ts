import { report } from './error-report';
import { store } from './store';
import './vendor/saved-analyses.js';
import { chemicalStamp } from './core';
import { label } from './app-language';
const cache = new Map<string, any>(),
  pending = new Map<string, any>(),
  versions = new Map<string, number>();
let generation = 0;
const keyOf = (source: any) => source.projectId + '/' + source.documentId + '/' + (source.editObjectId || '');
const cacheKey = (s: any, key: string) => keyOf(s) + '|' + key;
const MAX_TOTAL = 24 * 1024 * 1024;
function check3D(value: any) {
  if (!value || typeof value !== 'object') throw Error(label('Ungültige 3D-Ergebnisdaten.', 'Invalid 3D result data.'));
  if (value.model) {
    const m = value.model;
    if (
      !Array.isArray(m.atoms) ||
      !m.atoms.length ||
      m.atoms.length > 512 ||
      !Array.isArray(m.bonds) ||
      m.bonds.length > 2048 ||
      m.atoms.some((a: any) => !['x', 'y', 'z'].every(k => Number.isFinite(a[k])))
    )
      throw Error(label('Ungültiges gespeichertes Molekülmodell.', 'Invalid saved molecular model.'));
    for (const b of m.bonds)
      if (![b.a, b.b].every(i => Number.isInteger(i) && i >= 0 && i < m.atoms.length))
        throw Error(label('Ungültige gespeicherte Modellbindung.', 'Invalid saved model bond.'));
  }
  for (const cube of [value.surface?.cube, value.potential?.densityCube, value.potential?.potentialCube]) {
    if (cube == null) continue;
    if (typeof cube !== 'string' || cube.length > 32 * 1024 * 1024)
      throw Error(label('Ungültiges gespeichertes Rechengitter.', 'Invalid saved calculation grid.'));
    const header = cube.split('\n', 6),
      dims = header.slice(3, 6).map(line => Math.abs(Number(line.trim().split(/\s+/)[0])));
    if (
      dims.length !== 3 ||
      dims.some(n => !Number.isInteger(n) || n < 1 || n > 1000) ||
      dims.reduce((a, b) => a * b, 1) > 1000000
    )
      throw Error(
        label(
          'Das gespeicherte Gitter überschreitet die unterstützte Größe.',
          'The saved grid exceeds the supported size.',
        ),
      );
  }
}
export function analysisSource() {
  const s = store.state,
    g = store.graph,
    r = store.reaction;
  return {
    projectId: s.projectId,
    documentId: s.documentId,
    kind: s.kind,
    editObjectId: s.editObjectId,
    stamp: g
      ? chemicalStamp(g)
      : r
        ? JSON.stringify(
            r.objects.map((o: any) => [
              o.id,
              o.kind,
              o.role,
              o.roleMode,
              o.coefficient,
              o.graph ? chemicalStamp(o.graph) : null,
              o.x,
              o.y,
              o.type,
              o.x2,
              o.y2,
              o.text,
              o.below,
              o.quantity,
            ]),
          )
        : undefined,
    name: store.molecule?.name || r?.name || label('Zeichnung', 'Drawing'),
  };
}
function matches(source: any) {
  const p = store.state.document.projects.find(p => p.id === source.projectId),
    r = p?.reactions.find(r => r.id === source.documentId),
    g = source.editObjectId
      ? r?.objects.find(o => o.id === source.editObjectId)?.graph
      : source.kind === 'molecule'
        ? p?.molecules.find(m => m.id === source.documentId)?.graph
        : undefined;
  const stamp = g
    ? chemicalStamp(g)
    : r
      ? JSON.stringify(
          r.objects.map((o: any) => [
            o.id,
            o.kind,
            o.role,
            o.roleMode,
            o.coefficient,
            o.graph ? chemicalStamp(o.graph) : null,
            o.x,
            o.y,
            o.type,
            o.x2,
            o.y2,
            o.text,
            o.below,
            o.quantity,
          ]),
        )
      : undefined;
  return stamp === source.stamp && stamp !== undefined;
}
export function analysisRecords(source: any) {
  return store.state.document.analysisResults?.[keyOf(source)] || {};
}
function touch() {
  store.set({ dirty: true, revision: store.state.revision + 1, saveState: 'Ungespeicherte Änderungen' });
}
function commit(source: any, key: string, record: any) {
  if (store.state.readonly) throw Error(label('Dieses Projekt ist schreibgeschützt.', 'This project is read-only.'));
  const all = { ...(window as any).StudioSavedAnalyses.pruneMissing(store.state.document) },
    rows = { ...(all[keyOf(source)] || {}) };
  if (record) rows[key] = record;
  else delete rows[key];
  if (Object.keys(rows).length) all[keyOf(source)] = rows;
  else delete all[keyOf(source)];
  if (JSON.stringify(all).length > MAX_TOTAL)
    throw Error(
      label(
        'Gespeicherte Ergebnisse belegen bereits 24 MB. Bitte nicht mehr benötigte Ergebnisbereiche löschen; die Zeichnungen bleiben erhalten.',
        'Saved results already take up 24 MB. Please delete result areas you no longer need; the drawings are kept.',
      ),
    );
  store.state.document.analysisResults = all;
  touch();
}
function remember(id: string, value: any, stamp: string, bytes = 1000) {
  cache.delete(id);
  cache.set(id, { value, stamp, bytes });
  let total = 0;
  for (const [id, v] of [...cache.entries()].reverse()) {
    total += v.bytes;
    if (total > 96 * 1024 * 1024) cache.delete(id);
  }
}
export function getAnalysisPreferences(source: any, key: string) {
  return pending.get(cacheKey(source, key))?.preferences || analysisRecords(source)[key]?.preferences || {};
}
export function getAnalysis(source: any, key: string) {
  const value = cache.get(cacheKey(source, key));
  return value?.stamp === source.stamp
    ? key === '3d'
      ? { ...value.value, ...getAnalysisPreferences(source, key) }
      : value.value
    : null;
}
export async function loadAnalyses(source: any, keys?: string[]) {
  const epoch = generation,
    errors: string[] = [];
  for (const [key, row] of Object.entries(analysisRecords(source)) as any) {
    if ((keys && !keys.includes(key)) || row.stamp !== source.stamp || getAnalysis(source, key)) continue;
    try {
      const value = await window.studio.unpackAnalysis(row);
      if (key === '3d') check3D(value);
      if (epoch !== generation || !matches(source)) return errors;
      remember(cacheKey(source, key), key === '3d' ? { ...value, ...row.preferences } : value, row.stamp, row.bytes);
    } catch (e: any) {
      errors.push(
        label('Gespeicherte Ergebnisse konnten nicht geladen werden: ', 'Saved results could not be loaded: ') +
          (e?.message || e),
      );
    }
  }
  return errors;
}
export function queueAnalysis(source: any, key: string, value: any, preferences?: any) {
  if (!matches(source) || store.state.readonly) return;
  const id = cacheKey(source, key),
    epoch = generation,
    version = (versions.get(id) || 0) + 1;
  versions.set(id, version);
  remember(id, key === '3d' ? { ...value, ...preferences } : value, source.stamp, JSON.stringify(value).length * 2);
  const previous = pending.get(id);
  if (previous?.timer) clearTimeout(previous.timer);
  const job: any = { source, key, value, preferences, version, epoch };
  job.run = () => {
    if (job.promise) return job.promise;
    clearTimeout(job.timer);
    job.promise = (async () => {
      try {
        const record = await window.studio.packAnalysis(value);
        if (generation !== epoch || versions.get(id) !== version || !matches(source)) return;
        commit(source, key, { ...record, stamp: source.stamp, created: Date.now(), preferences: job.preferences });
      } catch (e: any) {
        if (generation === epoch && versions.get(id) === version)
          window.dispatchEvent(new CustomEvent('studio-analysis-error', { detail: e?.message || String(e) }));
        throw e;
      } finally {
        if (pending.get(id) === job) pending.delete(id);
      }
    })();
    return job.promise;
  };
  job.timer = setTimeout(() => job.run().catch(report('Analyseergebnisse speichern')), 500);
  pending.set(id, job);
}
export function saveAnalysisPreferences(source: any, key: string, preferences: any) {
  if (store.state.readonly || !matches(source)) return;
  const id = cacheKey(source, key),
    job = pending.get(id);
  if (job) {
    job.preferences = { ...job.preferences, ...preferences };
    return;
  }
  const row = analysisRecords(source)[key];
  if (row?.stamp === source.stamp && JSON.stringify(row.preferences || {}) !== JSON.stringify(preferences))
    commit(source, key, { ...row, preferences });
}
export async function flushAnalyses() {
  await Promise.all([...pending.values()].map(j => j.run()));
  if (!store.state.readonly) {
    const before = store.state.document.analysisResults;
    if (before) {
      const after = (window as any).StudioSavedAnalyses.pruneMissing(store.state.document);
      if (before !== after) {
        store.state.document.analysisResults = after;
        touch();
      }
    }
  }
}
export function clearAnalyses(source: any, keys: string[]) {
  for (const key of keys) {
    const id = cacheKey(source, key),
      job = pending.get(id);
    if (job) clearTimeout(job.timer);
    pending.delete(id);
    versions.set(id, (versions.get(id) || 0) + 1);
    cache.delete(id);
    if (analysisRecords(source)[key]) commit(source, key, null);
  }
  window.dispatchEvent(new CustomEvent('studio-analysis-cleared', { detail: { source, key: keyOf(source), keys } }));
}
window.addEventListener('studio-project-loaded', () => {
  generation++;
  for (const j of pending.values()) clearTimeout(j.timer);
  pending.clear();
  versions.clear();
  cache.clear();
});
window.addEventListener('studio-drawings-removed', (event: Event) => {
  const { projectId, ids } = (event as CustomEvent).detail;
  for (const [id, job] of pending)
    if (job.source.projectId === projectId && ids.includes(job.source.documentId)) {
      clearTimeout(job.timer);
      pending.delete(id);
      versions.set(id, (versions.get(id) || 0) + 1);
    }
  for (const id of cache.keys())
    if (ids.some((doc: string) => id.startsWith(projectId + '/' + doc + '/'))) cache.delete(id);
});
