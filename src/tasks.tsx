import { appLanguage, label } from './app-language';
import { analysisSource, getAnalysis, queueAnalysis, saveAnalysisPreferences } from './analysis-results';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import './vendor/task-queue.js';
import './vendor/document-history.js';
import { store } from './store';
import { clone, chemicalStamp } from './core';
export const backgroundActions = new Set([
  'conformer',
  'molecularOrbitals',
  'orbitalSurface',
  'potentialSurface',
  'assistantRun',
]);
const reactionStamp = (r: any) =>
  r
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
export const sourceContext = analysisSource;
export function sourceGraph(source: any) {
  const p = store.state.document.projects.find(p => p.id === source.projectId);
  return source.editObjectId
    ? p?.reactions.find(r => r.id === source.documentId)?.objects.find(o => o.id === source.editObjectId)?.graph
    : source.kind === 'molecule'
      ? p?.molecules.find(m => m.id === source.documentId)?.graph
      : undefined;
}
export function sourceMatches(source: any) {
  const g = sourceGraph(source),
    r = store.state.document.projects
      .find(p => p.id === source.projectId)
      ?.reactions.find(r => r.id === source.documentId);
  return source.stamp === (g ? chemicalStamp(g) : reactionStamp(r));
}
const taskLabel = (action: string) =>
  (
    ({
      conformer: label('3D-Modell', '3D model'),
      molecularOrbitals: label('Orbitale', 'Orbitals'),
      orbitalSurface: label('Orbitalfläche', 'Orbital surface'),
      potentialSurface: label('Oberflächenpotential', 'Surface potential'),
      assistantRun: label('Reaktionssuche', 'Mechanism search'),
    }) as Record<string, string>
  )[action];
export const tasks = new (window as any).StudioTaskQueue.Queue(
  (row: any) =>
    row.action === 'assistantRun'
      ? window.studio.aiRun(row.payload)
      : window.studio.chem({ action: row.action, ...row.payload }),
  {
    matches: sourceMatches,
    maxConcurrent: 2,
    lane: (row: any) => (row.action === 'assistantRun' ? 'assistant' : 'chemistry'),
  },
);
/** The saved result each background calculation belongs to (see resultKeys in AnalysisWorkspace). */
export const taskResultKey: Record<string, string> = {
  conformer: '3d',
  molecularOrbitals: '3d',
  orbitalSurface: '3d',
  potentialSurface: '3d',
  assistantRun: 'reaction',
};
export const cancelTask = (id: string) => tasks.cancel(id, (id: string) => window.studio.cancelJob(id).catch(() => {}));
const sessions = new Map<string, any>();
export function sessionKey(source: any) {
  return source.projectId + '/' + source.documentId + '/' + (source.editObjectId || '');
}
export function get3DSession(source: any) {
  const value = sessions.get(sessionKey(source));
  if (value?.stamp === source.stamp) return value;
  return getAnalysis(source, '3d');
}
export function save3DSession(source: any, patch: any) {
  if (!sourceMatches(source)) return;
  const key = sessionKey(source),
    old = get3DSession(source) || {},
    value = { ...old, ...patch, stamp: source.stamp };
  if (!old._bytes || ['model', 'manifest', 'surface', 'potential'].some(k => k in patch)) {
    value._bytes =
      1024 +
      JSON.stringify(value.model || {}).length * 2 +
      JSON.stringify(value.manifest || {}).length * 2 +
      (value.surface?.cube?.length || 0) * 2 +
      ((value.potential?.potentialCube?.length || 0) + (value.potential?.densityCube?.length || 0)) * 2;
  }
  sessions.delete(key);
  sessions.set(key, value);
  let bytes = 0,
    count = 0;
  for (const [id, value] of [...sessions.entries()].reverse()) {
    bytes += value._bytes || 0;
    count++;
    if (bytes > 96 * 1024 * 1024 || count > 6) sessions.delete(id);
  }
  const { model, manifest, surface, potential, _bytes, stamp, ...preferences } = value;
  if (['model', 'manifest', 'surface', 'potential'].some(k => k in patch))
    queueAnalysis(source, '3d', { model, manifest, surface, potential }, preferences);
  else saveAnalysisPreferences(source, '3d', preferences);
  window.dispatchEvent(new CustomEvent('studio-3d-session', { detail: { key, updated: Object.keys(patch) } }));
}
window.addEventListener('studio-project-loaded', () => sessions.clear());
window.addEventListener('studio-analysis-cleared', (e: Event) => {
  const d = (e as CustomEvent).detail;
  if (d.keys.includes('3d')) sessions.delete(d.key);
});
const reactionSessions = new Map<string, any>();
export function getReactionSession(source: any) {
  const value = reactionSessions.get(sessionKey(source));
  return value?.stamp === source.stamp ? value : getAnalysis(source, 'reaction');
}
export function saveReactionSession(source: any, patch: any) {
  if (!sourceMatches(source)) return;
  const key = sessionKey(source),
    old = getReactionSession(source) || {},
    value = { ...old, ...patch, stamp: source.stamp };
  if ('result' in patch) value._bytes = JSON.stringify(value.result || {}).length * 2;
  reactionSessions.delete(key);
  reactionSessions.set(key, value);
  let bytes = 0,
    count = 0;
  for (const [id, value] of [...reactionSessions.entries()].reverse()) {
    bytes += (value._bytes || 0) + 20000;
    count++;
    if (bytes > 32 * 1024 * 1024 || count > 6) reactionSessions.delete(id);
  }
  if ('result' in patch && value.result) queueAnalysis(source, 'reaction', value);
  window.dispatchEvent(new CustomEvent('studio-reaction-session', { detail: { key, updated: Object.keys(patch) } }));
}
window.addEventListener('studio-project-loaded', () => reactionSessions.clear());
window.addEventListener('studio-analysis-cleared', (e: Event) => {
  const d = (e as CustomEvent).detail;
  if (d.keys.includes('reaction')) reactionSessions.delete(d.key);
});
const statusOf = (r: any) => (r.status === 'done' && !sourceMatches(r.source) ? 'stale' : r.status);

export function TaskIndicator({
  onOpen,
  onError,
}: {
  onOpen: (name: string, data?: any) => void;
  onError: (e: any) => void;
}) {
  useSyncExternalStore(tasks.subscribe, tasks.snapshot);
  const [open, setOpen] = useState(false),
    [tick, setTick] = useState(0),
    active = tasks.rows.filter((r: any) => ['queued', 'running'].includes(r.status));
  useEffect(() => {
    if (!active.length) return;
    const t = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, [active.length]);
  const english = appLanguage() === 'en';
  const count = active.length;
  const title = count
    ? english
      ? count + (count === 1 ? ' calculation running' : ' calculations running')
      : count + ' Berechnung' + (count === 1 ? ' läuft' : 'en laufen')
    : label('Berechnungen', 'Calculations');
  const status: Record<string, string> = {
    queued: label('Wartet', 'Queued'),
    running: label('Wird berechnet', 'Calculating'),
    done: label('Fertig', 'Done'),
    cancelled: label('Abgebrochen', 'Cancelled'),
    stale: label('Quelle verändert', 'Drawing changed'),
    error: label('Fehlgeschlagen', 'Failed'),
  };
  return (
    <div className="task-indicator">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}
        {tasks.rows.some((r: any) => r.status === 'error') ? ' · ' + label('Hinweis', 'Notice') : ''}
      </button>
      {open && (
        <div className="task-popover">
          <div className="button-row">
            <b>{label('Berechnungen', 'Calculations')}</b>
            <button onClick={() => setOpen(false)}>{label('Schließen', 'Close')}</button>
          </div>
          {!tasks.rows.length && (
            <p>
              {label(
                'Noch keine Berechnungen. Aufträge können beim Wechsel der Zeichnung weiterlaufen.',
                'No calculations yet. Jobs can continue when you switch drawings.',
              )}
            </p>
          )}
          <div className="task-list">
            {[...tasks.rows].reverse().map((r: any) => (
              <article key={r.id}>
                <b>
                  {taskLabel(r.action) || r.label} · {r.source.name}
                </b>
                <small>
                  {status[statusOf(r)]}
                  {r.status === 'running' ? ' · ' + Math.floor((Date.now() - r.started) / 1000) + ' s' : ''}
                </small>
                {r.message && <p>{r.message.replace(/^Error invoking remote method '[^']+': Error: /, '')}</p>}
                {['queued', 'running'].includes(r.status) ? (
                  <button onClick={() => cancelTask(r.id)}>{label('Auftrag abbrechen', 'Cancel job')}</button>
                ) : (
                  r.status === 'done' &&
                  sourceMatches(r.source) && (
                    <button
                      onClick={() => {
                        try {
                          if (!sourceMatches(r.source))
                            throw Error(
                              label(
                                'Die Zeichnung wurde seit dieser Rechnung verändert. Bitte erneut berechnen.',
                                'The drawing has changed since this calculation. Please calculate again.',
                              ),
                            );
                          store.select(r.source.kind, r.source.documentId, r.source.projectId);
                          if (r.source.editObjectId) store.set({ editObjectId: r.source.editObjectId });
                          setOpen(false);
                          onOpen(r.action === 'assistantRun' ? 'analysis' : '3d', {
                            targetObjectId: r.source.editObjectId,
                          });
                        } catch (e) {
                          onError(e);
                        }
                      }}
                    >
                      {(r.action === 'assistantRun' ? getReactionSession(r.source)?.result : get3DSession(r.source))
                        ? label('Ergebnis öffnen', 'Open result')
                        : label('Zeichnung öffnen', 'Open drawing')}
                    </button>
                  )
                )}
              </article>
            ))}
          </div>
          <button
            disabled={!tasks.rows.some((row: any) => !['running', 'queued'].includes(row.status))}
            onClick={() => tasks.clear()}
          >
            {label('Abgeschlossene Einträge entfernen', 'Clear completed jobs')}
          </button>
          <small>
            {label(
              'Berechnete Ergebnisse können in der Projektdatei erhalten bleiben.',
              'Calculated results can be kept in the project file.',
            )}
          </small>
        </div>
      )}
    </div>
  );
}

window.addEventListener('studio-drawings-removed', (event: Event) => {
  const { projectId, ids } = (event as CustomEvent).detail;
  for (const row of tasks.rows)
    if (
      row.source.projectId === projectId &&
      ids.includes(row.source.documentId) &&
      ['running', 'queued'].includes(row.status)
    )
      cancelTask(row.id);
  for (const cache of [sessions, reactionSessions])
    for (const key of cache.keys())
      if (ids.some((id: string) => key.startsWith(projectId + '/' + id + '/'))) cache.delete(key);
});
