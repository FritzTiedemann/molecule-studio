import React, { useEffect, useState } from 'react';
import { label as ui } from './app-language';
export function ElectronStatus({ graph }: { graph: any }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const update = () => redraw(n => n + 1);
    window.addEventListener('studio-electrons', update);
    return () => window.removeEventListener('studio-electrons', update);
  }, []);
  const api = window.ElectronView;
  if (!api?.wanted(graph)) return null;
  api.data(graph);
  const state = api.status(graph);
  if (state?.error)
    return (
      <p className="warning" role="status">
        {ui('Elektronenbelegung nicht verfügbar: ', 'Electron occupation not available: ')}
        {state.error}
      </p>
    );
  if (state?.pending)
    return (
      <p className="hint" role="status">
        {ui('Elektronenbelegung wird geprüft …', 'Checking electron occupation …')}
      </p>
    );
  const unsupported = Object.entries(state?.data || {}).filter(([, q]: any) => !q.supported),
    donated = Object.values(state?.data || {}).reduce((n: number, q: any) => n + (q.donatedPairs || 0), 0) as number;
  return (
    <>
      {unsupported.length > 0 && (
        <details className="electron-notices">
          <summary>
            {unsupported.length} Atom{unsupported.length === 1 ? '' : 'e'} ohne sichere Lewis-Zuordnung
          </summary>
          {unsupported.map(([id, q]: any) => (
            <p className="hint" key={id}>
              {graph.atoms.find((a: any) => a.id === id)?.element}: {q.reason}
            </p>
          ))}
        </details>
      )}
      {donated > 0 && (
        <p className="hint">
          {ui(
            'Koordinativ abgegebene Paare werden nicht zusätzlich als freie Elektronenpaare gezeigt.',
            'Pairs donated in coordinate bonds are not also shown as lone pairs.',
          )}
        </p>
      )}
    </>
  );
}
