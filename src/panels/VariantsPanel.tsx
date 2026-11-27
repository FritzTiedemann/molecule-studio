// Analyse → Mehr → Varianten und Mesomerie: tautomers, resonance structures and stereo variants.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { useState } from 'react';
import { store } from '../store';
import { clone, ChemDraw } from '../core';
import { Action, Field } from '../App';
import { Play } from 'lucide-react';
import { useJob, Busy, StructureCard } from './shared';
import type { PanelProps } from './shared';

export function VariantsPanel(p: PanelProps) {
  const [kind, setKind] = useState('stereo'),
    [limit, setLimit] = useState(32),
    [preserve, setPreserve] = useState(true),
    job = useJob(p.onError, false, undefined, 'variants');
  const run = () => job.run('variants', { graph: clone(store.graph), kind, limit, preserveSpecified: preserve });
  return (
    <>
      <div className="tabs">
        {[
          ['stereo', ui('Stereoisomere', 'Stereoisomers')],
          ['constitutional', ui('Konstitutionsisomere', 'Constitutional isomers')],
          ['resonance', ui('Mesomerie', 'Resonance')],
          ['tautomer', ui('Tautomere', 'Tautomers')],
        ].map(([id, label]) => (
          <button
            key={id}
            className={id === kind ? 'active' : ''}
            onClick={() => {
              setKind(id);
              job.setResult(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="button-row">
        <Field label={ui('Maximale Ergebniszahl', 'Maximum results')}>
          <select value={limit} onChange={e => setLimit(Number(e.target.value))}>
            {[8, 16, 32, 64].map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
        {kind === 'stereo' && (
          <label className="check">
            <input type="checkbox" checked={preserve} onChange={e => setPreserve(e.target.checked)} />
            {ui('Festgelegte Zentren erhalten', 'Preserve specified stereocentres')}
          </label>
        )}
        <Action icon={Play} primary onClick={run} disabled={job.busy || !store.graph?.atoms.length}>
          {ui('Lokal berechnen', 'Calculate locally')}
        </Action>
      </div>
      <Busy job={job} />
      {job.result && (
        <>
          <div className="result-summary">
            {job.result.items?.length || 0}
            {job.result.kind === 'constitutional'
              ? ui(' weitere Konstitutionen zur Ausgangsstruktur', ' further constitutions of the starting structure')
              : ui(' Ergebnisse', ' results')}{' '}
            ·{' '}
            {job.result.complete
              ? ui(
                  'Aufzählung im beschriebenen Bereich abgeschlossen',
                  'Enumeration complete within the described range',
                )
              : ui('Begrenzt / keine allgemeine Vollständigkeit', 'Limited / not generally complete')}
          </div>
          {job.result.notes?.map((n: string, i: number) => (
            <p className="hint" key={i}>
              {n}
            </p>
          ))}
          <div className="structure-grid">
            {job.result.items?.map((item: any, i: number) => (
              <StructureCard
                key={i}
                item={item}
                label={ui('Als neues Molekül speichern', 'Save as new molecule')}
                onClick={() => {
                  store.addMolecule(item.name || item.label || 'Variante ' + (i + 1), ChemDraw.freshGraph(item.graph));
                  p.onClose();
                }}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
