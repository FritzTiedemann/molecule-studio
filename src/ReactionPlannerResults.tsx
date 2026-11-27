// The list of suggestions in the reaction planner (src/ReactionPlanner.tsx): summary, problems, one card per suggested
// route with what it still needs, by-products of the chosen route and the search scope.
import { Check, Plus } from 'lucide-react';
import { label as ui } from './app-language';
import { ChemDraw } from './core';
import { formatNumber } from './number-format';

export function PlannerResults(p: {
  result: any;
  candidates: any[];
  choice: number;
  candidate: any;
  onChoose: (index: number) => void;
}) {
  const { result, candidates, candidate } = p;
  return (
    <aside className="rp-results">
      <div className="rp-section-title">
        <h3>{ui('Vorschläge', 'Suggestions')}</h3>
        {result && <span>{candidates.length}</span>}
      </div>
      {result && (
        <p className="rp-result-summary" role="status">
          {result.summary}
        </p>
      )}
      {result?.problem?.note && <p className="hint">{result.problem.note}</p>}
      {result?.assistant?.failure && (
        <p className="warning" role="status">
          {result.assistant.failure.message}{' '}
          {ui(
            'Bereits formal geprüfte Wege bleiben als unbewertete Hypothesen verfügbar.',
            'Routes already formally checked remain available as unassessed hypotheses.',
          )}
        </p>
      )}
      {result?.issues?.map((issue: any, i: number) => (
        <p key={i} className="warning">
          {issue.message}
        </p>
      ))}
      {!result && (
        <p className="hint">
          {ui(
            'Hier erscheinen geeignete Ergänzungen mit den jeweils bestandenen Prüfungen.',
            'Suitable additions appear here with the checks each one passed.',
          )}
        </p>
      )}
      {candidates.map((c: any, i: number) => (
        <button
          key={c.id}
          className={'rp-candidate ' + (p.choice === i ? 'selected' : '')}
          onClick={() => p.onChoose(i)}
        >
          <span className="rp-candidate-number">{i + 1}</span>
          <b>{c.label}</b>
          <small>
            {c.checks.electrons
              ? (c.preview.steps?.length || 1) + ui(' geprüfte Schritte', ' checked steps')
              : c.mode === 'net'
                ? ui('Gesamtumwandlung', 'Overall conversion')
                : ui('Vorläufer · Detailweg offen', 'Precursor · detailed route open')}
          </small>
          <span className="rp-card-additions">
            {c.missingReactants.length ? (
              c.missingReactants.map((m: any, j: number) => (
                <span key={j}>
                  <Plus size={12} />
                  {m.name}
                  <em>{m.role === 'reagent' ? ui('Bedingung', 'Reagent') : m.formula}</em>
                </span>
              ))
            ) : c.preview ? (
              <span className="rp-nothing-missing">
                <Check size={12} />
                {ui('Keine weiteren Stoffe benötigt', 'No further substances needed')}
              </span>
            ) : (
              <span className="hint">
                {ui(
                  'Weitere Partner und Bedingungen noch prüfen',
                  'Further partners and conditions still to be checked',
                )}
              </span>
            )}
          </span>
        </button>
      ))}
      {candidate?.missingProducts?.length > 0 && (
        <div className="rp-byproducts">
          <b>{ui('Weitere Produkte dieses Wegs', 'Further products of this route')}</b>
          {candidate.missingProducts.map((m: any, i: number) => (
            <p key={i}>
              {m.count || 1} × {ChemDraw.formulaLabel(m.formula)} <small>{m.name || m.smiles}</small>
            </p>
          ))}
        </div>
      )}
      {result && (
        <details className="rp-search-info">
          <summary>{ui('Suchumfang', 'Search scope')}</summary>
          <p>
            {result.attempts} {ui('Kombinationen', 'combinations')} ·{' '}
            {formatNumber(Number(result.seconds || 0), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s ·{' '}
            {result.model?.available
              ? ui('lokales Vorläufermodell aktiv', 'local precursor model active')
              : ui('lokale Elementarschritte', 'local elementary steps')}
          </p>
          <p>{result.model?.note}</p>
          <p>{result.note}</p>
          <p>
            {result.assistant?.calls || 0} {ui('Modellanfragen', 'model requests')}
          </p>
          {result.assistant?.contextCards?.map((c: any) => (
            <p key={c.id}>
              <b>{c.title}</b>
              <small className="selectable-name"> {c.url}</small>
            </p>
          ))}
        </details>
      )}
    </aside>
  );
}
