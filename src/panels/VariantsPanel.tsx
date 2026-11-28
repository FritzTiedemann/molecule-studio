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
  const job = useJob(p.onError, false, undefined, 'variants'),
    [kind, setKind] = useState<string>(() => job.result?.kind || 'stereo'),
    [limit, setLimit] = useState(32),
    [preserve, setPreserve] = useState(true);
  // A tab only chooses what to calculate next; the saved result stays (audit F19: switching tabs deleted it).
  const shown = job.result && (!job.result.kind || job.result.kind === kind) ? job.result : null;
  const savedLabel: Record<string, string> = {
    stereo: ui('Stereoisomere', 'Stereoisomers'),
    constitutional: ui('Konstitutionsisomere', 'Constitutional isomers'),
    resonance: ui('Mesomerie', 'Resonance'),
    tautomer: ui('Tautomere', 'Tautomers'),
  };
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
          <button key={id} className={id === kind ? 'active' : ''} onClick={() => setKind(id)}>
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
      {job.result && !shown && !job.busy && (
        <p className="hint">
          {ui('Gespeichertes Ergebnis: ', 'Saved result: ')}
          {savedLabel[job.result.kind] || job.result.kind}
          {ui(' – wird bei einer neuen Berechnung ersetzt.', ' – replaced by a new calculation.')}{' '}
          <button className="link-button" onClick={() => setKind(job.result.kind)}>
            {ui('Anzeigen', 'Show')}
          </button>
        </p>
      )}
      {shown && (
        <>
          <div className="result-summary">
            {shown.items?.length || 0}
            {shown.kind === 'constitutional'
              ? ui(' weitere Konstitutionen zur Ausgangsstruktur', ' further constitutions of the starting structure')
              : ui(' Ergebnisse', ' results')}{' '}
            ·{' '}
            {shown.complete
              ? ui(
                  'Aufzählung im beschriebenen Bereich abgeschlossen',
                  'Enumeration complete within the described range',
                )
              : ui('Begrenzt / keine allgemeine Vollständigkeit', 'Limited / not generally complete')}
          </div>
          {shown.notes?.map((n: string, i: number) => (
            <p className="hint" key={i}>
              {n}
            </p>
          ))}
          <div className="structure-grid">
            {shown.items?.map((item: any, i: number) => (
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
