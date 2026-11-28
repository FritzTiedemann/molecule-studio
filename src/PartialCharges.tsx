import { label as ui } from './app-language';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { store } from './store';
import { sourceContext, sourceMatches } from './tasks';
import { clone } from './core';
import { Action, Field } from './App';
import { useJob, Busy, PanelProps } from './ToolPanels';
import { useAssistantStatus, assistantPhase } from './AISettings';
import { covalentLimit } from './structure-limits';
export function PartialCharges(p: PanelProps) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    g = store.graph!,
    chargeLimit = covalentLimit(g, 'charges'),
    policy = g.presentation?.partialCharges || {},
    selected = s.selection.atoms,
    status = useAssistantStatus(p.onError),
    calc = useJob(p.onError, false, undefined, 'partial-charges'),
    ai = useJob(p.onError, false, undefined, 'polarity-review'),
    [value, setValue] = useState('−'),
    [q, setQ] = useState(-0.1);
  useEffect(() => {
    if (store.state.document.settings.analysisSplit === undefined)
      store.change(
        'Zeichnung bei Partialladungen anzeigen',
        doc => {
          doc.settings.analysisSplit = true;
        },
        false,
      );
  }, []);
  const change = (fn: (d: any) => void, label: string) => {
    const graph = clone(g);
    graph.presentation ??= {};
    graph.presentation.partialCharges ??= { visible: true, manual: {} };
    fn(graph.presentation.partialCharges);
    store.replaceGraph(graph, label, false);
  };
  const apply = (result: any, mode: 'delta' | 'number', ids?: string[]) => {
    const source = sourceContext();
    const atoms = result.atoms.filter((a: any) => !a.parentAtom);
    const idsInGraph = new Set(g.atoms.map(a => a.id));
    if (!sourceMatches(source) || atoms.length !== idsInGraph.size || atoms.some((a: any) => !idsInGraph.has(a.id))) {
      p.onError(
        Error(
          ui(
            'Berechne die Werte für die aktuelle Struktur erneut.',
            'Recalculate the values for the current structure.',
          ),
        ),
      );
      return;
    }
    change(d => {
      d.stamp = (window as any).StudioAnnotations.stamp(g);
      d.values = Object.fromEntries(atoms.map((a: any) => [a.id, a.value]));
      d.eligible = ids || result.suggestedAtoms;
      d.hydrogenValues = {};
      for (const a of result.atoms) if (a.parentAtom) (d.hydrogenValues[a.parentAtom] ??= []).push(a.value);
      d.method = result.method;
      d.visible = true;
      d.mode = mode;
    }, 'Berechnete Partialladungen anzeigen');
  };
  return (
    <div className="option-column partial-charges-panel">
      <h2>{ui('Partialladungen', 'Partial charges')}</h2>
      <p>
        {ui(
          'δ+ und δ− beschreiben Polarität. Sie ändern weder die Formalladung noch die Elektronenzahl des Moleküls.',
          'δ+ and δ− describe polarity. They change neither the formal charge nor the electron count of the molecule.',
        )}
      </p>
      <h3>{ui('Selbst setzen', 'Set by hand')}</h3>
      <p className="hint">
        {selected.length
          ? selected.length + ui(' Atome ausgewählt.', ' atoms selected.')
          : ui(
              'Atome in der Zeichnung anklicken · Strg für mehrere.',
              'Click atoms in the drawing · Ctrl for several.',
            )}
      </p>
      <Field label={ui('Partialladung', 'Partial charge')}>
        <select value={value} onChange={e => setValue(e.target.value)}>
          <option value="−">δ−</option>
          <option value="+">δ+</option>
          <option value="number">{ui('Zahlenwert in e', 'Value in e')}</option>
          <option value="remove">{ui('Zeichen ausblenden', 'Hide mark')}</option>
          <option value="auto">{ui('Berechneten Wert verwenden', 'Use calculated value')}</option>
        </select>
      </Field>
      {value === 'number' && (
        <input
          aria-label={ui('Eigener Partialladungswert', 'Own partial charge value')}
          type="number"
          min={-4}
          max={4}
          step={0.01}
          value={q}
          onChange={e => setQ(e.target.valueAsNumber)}
        />
      )}
      <Action
        disabled={!selected.length || (value === 'number' && (!Number.isFinite(q) || Math.abs(q) > 4))}
        onClick={() =>
          change(d => {
            d.manual ??= {};
            for (const id of selected)
              if (value === 'auto') delete d.manual[id];
              else if (value === 'remove') d.manual[id] = 'hidden';
              else d.manual[id] = value === 'number' ? q : value === '−' ? '-' : '+';
            d.visible = true;
          }, 'Partialladung beschriften')
        }
      >
        {ui('Auf Auswahl anwenden', 'Apply to selection')}
      </Action>
      <p className="hint">
        {ui(
          'Ziehe die Partialladung mit dem Auswahlwerkzeug. Ein Rechtsklick auf das Zeichen öffnet die Größenoptionen.',
          'Drag the partial charge with the selection tool. Right-click the mark to open size options.',
        )}
      </p>
      <h3>{ui('Berechnen', 'Calculate')}</h3>
      <p className="hint">
        {ui(
          'Gasteiger–Marsili: schneller Ladungsvergleich für geeignete kovalente Strukturen, einschließlich aller H. Eine Modellnäherung; Zahlenwerte sind methodenabhängig.',
          'Gasteiger–Marsili: a quick charge comparison for suitable covalent structures, including all H. A model approximation; values depend on the method.',
        )}
      </p>
      {chargeLimit && (
        <p className="warning" role="note">
          {chargeLimit}
        </p>
      )}
      <Action
        disabled={calc.busy || !g.atoms.length || !!chargeLimit}
        onClick={() => calc.run('partialCharges', { graph: clone(g) })}
      >
        {ui('Partialladungen berechnen', 'Calculate partial charges')}
      </Action>
      <Busy job={calc} label={ui('Partialladungen berechnen …', 'Calculating partial charges…')} />
      {calc.result && (
        <>
          <p>
            {ui('Summe einschließlich H: ', 'Sum including H: ')}
            {calc.result.sum.toFixed(5)} e · {ui('Gesamtladung ', 'Total charge ')}
            {calc.result.totalCharge}
          </p>
          <div className="partial-table">
            {calc.result.atoms
              .filter((a: any) => !a.parentAtom)
              .map((a: any, i: number) => (
                <button
                  key={a.id}
                  onClick={() => {
                    store.set({ selection: { atoms: [a.id], bonds: [], objects: s.selection.objects } });
                    window.dispatchEvent(new Event('studio-analysis-show'));
                  }}
                >
                  {a.element} {i + 1} <b>{a.value.toFixed(3)} e</b>
                </button>
              ))}
          </div>
          <Action onClick={() => apply(calc.result, 'delta')}>
            {ui('Berechnete δ-Zeichen übernehmen', 'Apply calculated δ marks')}
          </Action>
          <Action onClick={() => apply(calc.result, 'number')}>
            {ui('Berechnete Zahlenwerte übernehmen', 'Apply calculated numerical values')}
          </Action>
          <details>
            <summary>{ui('Implizite H und Rechenmodell', 'Implicit hydrogens and calculation method')}</summary>
            {calc.result.atoms
              .filter((a: any) => a.parentAtom)
              .map((a: any, i: number) => (
                <small key={a.id}>
                  H {i + 1}: {a.value.toFixed(3)} e ·{' '}
                </small>
              ))}
            <p>
              {calc.result.method} · {calc.result.note}
            </p>
          </details>
        </>
      )}
      <h3>{ui('Mit KI prüfen', 'Check with AI')}</h3>
      <p className="hint">
        {ui(
          'Das Modell erhält die ganze Struktur, berechnete Partialladungen und eigene Beschriftungen. Es wählt aussagekräftige δ-Stellen aus; Zahlen stammen aus der Rechnung.',
          'The model receives the whole structure, calculated partial charges and your own labels. It picks meaningful δ positions; numbers come from the calculation.',
        )}
      </p>
      {status?.enabled ? (
        <>
          <Action
            disabled={ai.busy}
            onClick={() => ai.run('assistantRun', { task: 'polarity-review', graph: clone(g) })}
          >
            {ui('Polarität mit KI prüfen', 'Check polarity with AI')}
          </Action>
          <Busy job={ai} label={assistantPhase(status)} />
        </>
      ) : (
        <Action onClick={() => p.onNavigate('settings', { returnPanel: 'partialCharges' })}>
          {ui('Assistenten einrichten', 'Set up assistant')}
        </Action>
      )}
      {ai.result && (
        <>
          <p>{ai.result.summary}</p>
          <Action
            disabled={!ai.result.approvedAtoms.length}
            onClick={() => apply(ai.result.calculation, 'delta', ai.result.approvedAtoms)}
          >
            {ui('Geprüfte δ-Zeichen übernehmen', 'Apply verified δ marks')}
          </Action>
        </>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={policy.visible !== false}
          onChange={e =>
            change(d => {
              d.visible = e.target.checked;
            }, 'Partialladungen einblenden')
          }
        />
        {ui('Partialladungen anzeigen', 'Show partial charges')}
      </label>
      <Field label={ui('Berechnete Darstellung', 'Calculated display')}>
        <select
          value={policy.mode || 'delta'}
          onChange={e =>
            change(d => {
              d.mode = e.target.value;
            }, 'Partialladungsdarstellung')
          }
        >
          <option value="delta">δ+ / δ−</option>
          <option value="number">{ui('Zahlenwerte in e', 'Values in e')}</option>
        </select>
      </Field>
      <Action
        disabled={
          calc.busy ||
          ai.busy ||
          (!calc.result &&
            !ai.result &&
            !Object.keys(policy.manual || {}).length &&
            !Object.keys(policy.values || {}).length)
        }
        onClick={() => {
          change(d => {
            d.manual = {};
            d.values = {};
          }, 'Partialladungen löschen');
          calc.setResult(null);
          ai.setResult(null);
        }}
      >
        {ui('Alle Partialladungen löschen', 'Clear all partial charge marks')}
      </Action>
    </div>
  );
}
