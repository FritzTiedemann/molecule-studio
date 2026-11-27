import { label as ui } from './app-language';
import React, { useState } from 'react';
import { store } from './store';
import { clone, chem, ChemDraw, fullSVG } from './core';
import { Action } from './App';
import type { PanelProps } from './ToolPanels';
export function StructureHints(p: PanelProps) {
  const [proposal, setProposal] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<any>(null),
    validation = result || p.validation,
    issues = validation?.issues || [];
  const focus = (issue: any) => {
    store.set({ selection: { atoms: issue.atoms || [], bonds: issue.bonds || [], objects: [] } });
    p.onClose();
    requestAnimationFrame(() =>
      window.dispatchEvent(new CustomEvent('studio-focus-atoms', { detail: issue.atoms || [] })),
    );
  };
  const offer = (issue: any) => {
    const g = clone(store.graph!),
      a = g.atoms.find(a => (issue.atoms || []).includes(a.id));
    if (!a) return;
    const covalent = g.bonds.filter(b => b.a === a.id || b.b === a.id).filter(b => !b.kind || b.kind === 'covalent'),
      sum = covalent.reduce((n, b) => n + b.order, 0) + (a.explicitHs || 0);
    if (!a.radicals && ((a.element === 'N' && sum === 4) || (a.element === 'O' && sum === 3)) && !a.charge) {
      a.charge = 1;
      return {
        graph: g,
        atom: a.id,
        text: a.element + ': positive Formalladung vorschlagen',
        revision: store.state.revision,
        source: store.state.documentId,
      };
    }
    return null;
  };
  return (
    <div className="structure-hints">
      <p>
        {ui(
          'Formale Hinweise betreffen Valenz, Ladung und unterstützte Stereochemie. Sie sind keine Aussage über experimentelle Stabilität.',
          'Formal hints concern valence, charge and supported stereochemistry. They say nothing about experimental stability.',
        )}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={store.state.document.settings.showValidationHints !== false}
          onChange={e =>
            store.change('Prüfmarkierungen umschalten', d => (d.settings.showValidationHints = e.target.checked), false)
          }
        />
        {ui('Prüfmarkierungen in der Zeichnung anzeigen', 'Show check marks in the drawing')}
      </label>
      {!validation ? (
        <p>{ui('Die lokale Prüfung wird vorbereitet …', 'Preparing the local check …')}</p>
      ) : !issues.length ? (
        <p>
          {ui(
            'Keine formalen Probleme im unterstützten Bereich gefunden.',
            'No formal problems found in the supported range.',
          )}
        </p>
      ) : (
        issues.map((issue: any, i: number) => (
          <article key={i} className={'hint-card ' + issue.severity}>
            <b>
              {issue.severity === 'error' ? 'Bitte prüfen' : issue.severity === 'warning' ? 'Hinweis' : 'Information'}
            </b>
            <p>{issue.message}</p>
            <div className="button-row">
              {issue.atoms?.length > 0 && (
                <button onClick={() => focus(issue)}>{ui('Betroffene Atome zeigen', 'Show affected atoms')}</button>
              )}
              {store.graph && offer(issue) && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const candidate = offer(issue);
                      if (!candidate) return;
                      const check = await chem('validate', { graph: candidate.graph });
                      if (check.valid) setProposal(candidate);
                      else
                        p.onError(
                          Error(
                            ui(
                              'Diese Ladungsänderung behebt die Struktur nicht vollständig. Eigenschaften einzeln prüfen.',
                              'This charge change does not fully fix the structure. Check the properties one by one.',
                            ),
                          ),
                        );
                    } catch (e) {
                      p.onError(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {ui('Ladungsvorschlag prüfen', 'Review charge suggestion')}
                </button>
              )}
            </div>
          </article>
        ))
      )}
      {proposal && (
        <div className="hint-proposal">
          <b>{proposal.text}</b>
          <div dangerouslySetInnerHTML={{ __html: fullSVG(proposal.graph, store.state.document.settings, 500, 220) }} />
          <p>
            {ui(
              'Die formale Prüfung ist bestanden. Die chemische Entscheidung bleibt bei dir.',
              'The formal check is passed. The chemical decision is yours.',
            )}
          </p>
          <Action
            primary
            onClick={() => {
              try {
                if (proposal.revision !== store.state.revision || proposal.source !== store.state.documentId)
                  throw Error(
                    ui(
                      'Die Zeichnung wurde geändert. Vorschlag erneut prüfen.',
                      'The drawing has changed. Check the suggestion again.',
                    ),
                  );
                store.replaceGraph(proposal.graph, 'Geprüften Ladungsvorschlag übernehmen');
                setProposal(null);
                p.onClose();
              } catch (e) {
                p.onError(e);
              }
            }}
          >
            {ui('Vorschlag übernehmen', 'Apply suggestion')}
          </Action>
          <button onClick={() => setProposal(null)}>{ui('Vorschlag verwerfen', 'Dismiss suggestion')}</button>
        </div>
      )}
      <div className="button-row">
        <button
          disabled={busy || !store.graph}
          onClick={async () => {
            setBusy(true);
            try {
              setResult(await chem('validate', { graph: clone(store.graph) }));
            } catch (e) {
              p.onError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {ui('Erneut prüfen', 'Check again')}
        </button>
        <button onClick={() => p.onNavigate('validation')}>
          {ui('Ausführliche Strukturprüfung', 'Full structure check')}
        </button>
      </div>
    </div>
  );
}
