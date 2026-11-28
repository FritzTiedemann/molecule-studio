import { label as ui } from './app-language';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { store } from './store';
import { drawingBesidePanels } from './analysis-layout';
import { ANALYSIS_KINDS, REACTION_KINDS } from './AnalysisOverview';
import { analysisSource, analysisRecords, getAnalysis, loadAnalyses, clearAnalyses } from './analysis-results';
import { tasks, cancelTask, sessionKey, taskResultKey } from './tasks';
export const resultKeys: any = {
  partialCharges: ['partial-charges', 'polarity-review'],
  names: ['names', 'name-review'],
  validation: ['validation', 'structure-review'],
  structureSearch: ['structure-search'],
  variants: ['variants'],
  mapping: ['mapping'],
  balance: ['balance'],
  amounts: ['amounts'],
  projections: ['projection'],
  '3d': ['3d'],
  analysis: ['reaction'],
  mechanism: ['reaction'],
  search: ['search'],
  insert: ['search'],
};
export function AnalysisWorkspace({ kind, children }: { kind: string; children: React.ReactNode }) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    source = analysisSource(),
    [ready, setReady] = useState(() =>
      (resultKeys[kind] || []).every(
        (key: string) =>
          !analysisRecords(source)[key] ||
          analysisRecords(source)[key].stamp !== source.stamp ||
          !!getAnalysis(source, key),
      ),
    ),
    [version, setVersion] = useState(0),
    [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    loadAnalyses(source, resultKeys[kind] || []).then(errors => {
      if (alive) {
        setError(errors.join(' '));
        setReady(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [version, source.stamp]);
  useEffect(() => {
    const show = () => {
      if (!store.state.readonly && store.state.document.settings.analysisSplit === false)
        store.change(
          ui('Zeichnung daneben anzeigen', 'Show drawing alongside'),
          doc => (doc.settings.analysisSplit = true),
          false,
        );
    };
    window.addEventListener('studio-analysis-show', show);
    return () => window.removeEventListener('studio-analysis-show', show);
  }, []);
  const keys = resultKeys[kind] || [],
    records = analysisRecords(source),
    saved = keys.filter((key: string) => records[key]),
    stale = saved.some((key: string) => records[key].stamp !== source.stamp);
  const clear = () => {
    try {
      // Only calculations for the results being cleared stop (audit F18: clearing names also stopped orbitals).
      for (const row of tasks.rows.filter(
        (r: any) =>
          ['running', 'queued'].includes(r.status) &&
          sessionKey(r.source) === sessionKey(source) &&
          keys.includes(taskResultKey[r.action]),
      ))
        cancelTask(row.id);
      clearAnalyses(source, keys);
      setVersion(n => n + 1);
      setReady(false);
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <div className="analysis-workspace">
      <div className="analysis-controls">
        {drawingBesidePanels.has(kind) && !ANALYSIS_KINDS.has(kind) && !REACTION_KINDS.has(kind) && (
          <label className="check">
            <input
              type="checkbox"
              checked={s.document.settings.analysisSplit !== false}
              onChange={e =>
                store.change(
                  'Zeichenfläche daneben umschalten',
                  doc => (doc.settings.analysisSplit = e.target.checked),
                  false,
                )
              }
            />
            {ui('Zeichnung daneben anzeigen', 'Show drawing alongside')}
          </label>
        )}
        {saved.length > 0 && (
          <>
            <small>
              {stale
                ? ui(
                    'Gespeicherte Ergebnisse gehören zu einer früheren Struktur.',
                    'Saved results belong to an earlier structure.',
                  )
                : ui('Ergebnisse im Projekt gespeichert', 'Results saved in the project')}
            </small>
            <button disabled={s.readonly} onClick={clear}>
              {ui('Gespeicherte Ergebnisse löschen', 'Clear saved results')}
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      <div className="analysis-layout">
        <div
          className="analysis-content"
          key={
            version +
            '|' +
            source.editObjectId +
            '|' +
            (!resultKeys[kind] ||
            ['names', 'mapping', 'validation', 'search', 'insert', 'structureSearch', 'amounts'].includes(kind)
              ? source.documentId
              : source.stamp)
          }
        >
          {ready ? (
            children
          ) : (
            <p role="status">{ui('Gespeicherte Ergebnisse werden geladen …', 'Loading saved results…')}</p>
          )}
        </div>
      </div>
    </div>
  );
}
