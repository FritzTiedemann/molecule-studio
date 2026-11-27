import { label as ui } from './app-language';
import React, { useEffect, useState } from 'react';
import { store } from './store';
import { clone, chem } from './core';
import type { PanelProps } from './ToolPanels';
export function CoordinationPanel(p: PanelProps) {
  const [result, setResult] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    chem('coordinationAnalysis', { graph: clone(store.graph) })
      .then(r => {
        if (alive) setResult(r);
      })
      .catch(p.onError);
    return () => {
      alive = false;
    };
  }, []);
  const show = (ids: string[]) => {
    store.set({ selection: { atoms: ids, bonds: [], objects: [] } });
    p.onClose();
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('studio-focus-atoms', { detail: ids })));
  };
  return (
    <div className="coordination-panel">
      <p>
        {ui(
          'Koordinative Bindungen im Datenmodell laufen vom Donor zum Akzeptor. Donor-H und kovalente Valenz werden getrennt berücksichtigt.',
          'Draw coordinate bonds from donor to acceptor. Donor hydrogens and covalent valence are counted separately.',
        )}
      </p>
      {!result ? (
        <p>{ui('Koordination wird geprüft …', 'Checking coordination…')}</p>
      ) : (
        <>
          {!result.centres.length ? (
            <p>
              {ui(
                'Noch keine koordinative Bindung gezeichnet. Bindungsart wählen und vom Liganden zum Zentralatom ziehen.',
                'Choose the coordinate bond tool and drag from the ligand to the central atom.',
              )}
            </p>
          ) : (
            result.centres.map((c: any) => (
              <article key={c.atom} className="coordination-card">
                <h2>
                  {c.element} · Koordinationszahl {c.coordinationNumber}
                </h2>
                <div className="facts">
                  <span>{ui('Liganden / Donorgruppen', 'Ligands / donor groups')}</span>
                  <b>{c.ligandCount}</b>
                  <span>{ui('Formalladung am Zentrum', 'Formal charge at centre')}</span>
                  <b>
                    {c.formalCharge > 0 ? '+' : ''}
                    {c.formalCharge}
                  </b>
                  <span>{ui('Geometrie', 'Geometry')}</span>
                  <b>{c.geometry}</b>
                </div>
                <div className="button-row">
                  <button onClick={() => show([c.atom])}>{ui('Zentrum zeigen', 'Show central atom')}</button>
                  <button onClick={() => show(c.donorAtoms)}>{ui('Donoratome zeigen', 'Show donor atoms')}</button>
                </div>
                {c.ligands.map((l: any, i: number) => (
                  <p key={i}>
                    Ligand {i + 1}:{' '}
                    {l.denticity === 1 ? ui('einzähnig', 'monodentate') : l.denticity + ui('-zähnig', '-dentate')} ·{' '}
                    {l.atoms.length} Donoratom{l.atoms.length === 1 ? '' : 'e'}
                  </p>
                ))}
              </article>
            ))
          )}
          <p>
            {ui('Gesamtladung der Zeichnung:', 'Total charge of drawing:')} {result.totalCharge > 0 ? '+' : ''}
            {result.totalCharge}
          </p>
          <p className="hint">{result.note}</p>
          <button onClick={() => p.onNavigate('complexes')}>
            {ui('Komplexbausteine öffnen', 'Open coordination templates')}
          </button>
        </>
      )}
    </div>
  );
}
