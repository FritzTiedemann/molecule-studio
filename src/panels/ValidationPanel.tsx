// Analyse → Prüfung: formal check of valence, charge and stereochemistry, with the AI review.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { appLanguage } from '../app-language';
import { formulaText } from '../status-info';
import { StructureReview } from '../StructureReview';
import { useState } from 'react';
import { store } from '../store';
import { clone } from '../core';
import { Action } from '../App';
import { Check } from 'lucide-react';
import { useJob, Busy } from './shared';
import type { PanelProps } from './shared';

const warningLabels = (): Record<string, string> => ({
  valence: ui('Valenz oder Ladung', 'Valence or charge'),
  parens: ui('Klammerung', 'Brackets'),
  near: ui('Abstand zu einer Bindung', 'Distance to a bond'),
  unspecified: ui('Stereochemie offen', 'Unspecified stereochemistry'),
  ambiguous: ui('Stereochemie mehrdeutig', 'Ambiguous stereochemistry'),
  enhanced: ui('Stereogruppe', 'Stereo group'),
  between: ui('Keil zwischen Stereozentren', 'Wedge between stereocentres'),
  linear: ui('Bindungswinkel', 'Bond angle'),
  hbonds: ui('Wasserstoffbrücke', 'Hydrogen bond'),
  isolated: ui('Isolierte Bindung', 'Isolated bond'),
  isotopes: 'Isotop',
  misc: ui('Zeichenkonvention', 'Drawing convention'),
  backwards: ui('Keilrichtung', 'Wedge direction'),
});

export function ValidationPanel(p: PanelProps) {
  const job = useJob(p.onError, false, undefined, 'validation'),
    data = job.result || p.validation;
  const [showDetails, setShowDetails] = useState<number>();
  const problems = p.drawingProblems || [];
  const errorAtoms = new Set<string>(
    (data?.issues || []).filter((issue: any) => issue.severity === 'error').flatMap((issue: any) => issue.atoms || []),
  );
  const drawing = problems.filter(
    problem =>
      problem.type !== 'valence' ||
      problem.atom === undefined ||
      !errorAtoms.has(store.graph?.atoms[problem.atom]?.id || ''),
  );
  return (
    <>
      {store.graph?.atoms.length ? (
        <>
          <div className="validation-summary">
            <h2>
              {!data
                ? ui('Struktur wird geprüft …', 'Checking structure…')
                : data.formulaOnly
                  ? ui('Summenformel geprüft', 'Formula checked')
                  : data.valid
                    ? ui('Formale Prüfung bestanden', 'Formal check passed')
                    : ui('Formale Prüfung mit Fehlern', 'Formal check found errors')}
            </h2>
            <Action icon={Check} onClick={() => job.run('validate', { graph: clone(store.graph) })} disabled={job.busy}>
              {ui('Erneut prüfen', 'Check again')}
            </Action>
          </div>
          <Busy job={job} />
          {data?.formula && (
            <div className="facts">
              <span>{ui('Summenformel', 'Molecular formula')}</span>
              <b>{formulaText(String(data.formula))}</b>
              <span>{ui('Molmasse', 'Molar mass')}</span>
              <b>
                {data.mass
                  ? new Intl.NumberFormat(appLanguage() === 'en' ? 'en-GB' : 'de-DE', {
                      maximumFractionDigits: 3,
                    }).format(data.mass) + ' g/mol'
                  : '—'}
              </b>
            </div>
          )}
          {data?.formulaOnly && (
            <p className="hint">
              {ui(
                'Für eine Bindungs- oder Stereoprüfung zeichne die Atome und ihre Bindungen einzeln.',
                'To check bonds or stereochemistry, draw the individual atoms and their bonds.',
              )}
            </p>
          )}
          {data?.issues?.map((issue: any, i: number) => (
            <button
              className={'issue ' + issue.severity}
              key={i}
              onClick={() => {
                store.set({ selection: { atoms: issue.atoms || [], bonds: issue.bonds || [], objects: [] } });
                window.dispatchEvent(new Event('studio-analysis-show'));
              }}
            >
              {issue.message}
            </button>
          ))}
        </>
      ) : (
        <p className="hint">
          {store.reaction
            ? ui(
                'Wähle für die formale Prüfung im Schema ein Molekül aus.',
                'Select a molecule in the scheme to run the formal check.',
              )
            : ui('Zeichne eine Struktur, um sie zu prüfen.', 'Draw a structure to check it.')}
        </p>
      )}
      {drawing.length > 0 && (
        <section className="drawing-findings">
          <h3>{ui('Hinweise an der Zeichnung', 'Drawing warnings')}</h3>
          {drawing.map((problem, i) => (
            <div className="drawing-finding" key={i}>
              <button
                aria-expanded={showDetails === i}
                onClick={() => {
                  p.octet?.current?.focusProblem(problem);
                  setShowDetails(showDetails === i ? undefined : i);
                }}
              >
                {warningLabels()[problem.type] || ui('Zeichenhinweis', 'Drawing warning')}{' '}
                {problem.atom !== undefined
                  ? ' · Atom ' + (problem.atom + 1)
                  : problem.bond !== undefined
                    ? ' · Bindung ' + (problem.bond + 1)
                    : ''}
              </button>
              {showDetails === i && (
                <div>
                  <p>{problem.message}</p>
                  {problem.fix && (
                    <button
                      disabled={store.state.readonly}
                      onClick={() => p.octet?.current?.focusProblem(problem, true)}
                    >
                      {problem.fix.label}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {!!store.graph?.atoms.length && !data?.formulaOnly && (
        <details className="structure-second-opinion">
          <summary>{ui('KI-Zweitmeinung', 'AI second opinion')}</summary>
          <StructureReview {...p} valid={!!data?.valid} />
        </details>
      )}
    </>
  );
}
