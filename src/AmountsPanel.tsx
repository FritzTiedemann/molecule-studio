import { label as ui } from './app-language';
import React, { useState, useSyncExternalStore } from 'react';
import { store } from './store';
import { clone } from './core';
import { Action, Field } from './App';
import { Busy, useJob, PanelProps } from './ToolPanels';
import { ReactionRole } from './ReactionRole';
import { formatNumber } from './number-format';

// Keep unfinished decimals as text while typing. Validation belongs to calculation.
function NumberEntry({ label, value, onChange }: { label: string; value: any; onChange: (s: string) => void }) {
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      type="text"
      value={value ?? ''}
      onFocus={() => store.beginHistoryGroup()}
      onBlur={() => store.endHistoryGroup()}
      onChange={e => onChange(e.target.value)}
    />
  );
}
export function AmountsPanel(p: PanelProps) {
  useSyncExternalStore(store.subscribe, store.snapshot);
  const job = useJob(p.onError, false, undefined, 'amounts'),
    [reference, setReference] = useState('');
  const items = store.reaction?.objects.filter(o => o.kind === 'molecule') || [];
  const unassigned = items.some(o => !o.role);
  const edit = (id: string, key: string, value: any) => {
    const r = clone(store.reaction!);
    const o = r.objects.find(o => o.id === id)!;
    o.quantity ??= { mode: 'amount', unit: 'mmol', purity: 100 };
    o.quantity[key] = value;
    if (key === 'mode')
      o.quantity.unit = value === 'amount' ? 'mmol' : value === 'mass' ? 'mg' : value === 'equivalents' ? 'eq' : 'mL';
    store.replaceReaction(r, 'Mengenangabe ändern', false);
  };
  const calculate = () => {
    const rows = clone(items);
    for (const o of rows)
      if (o.quantity)
        for (const key of ['value', 'purity', 'concentration', 'density']) {
          const value = o.quantity[key];
          if (typeof value === 'string' && value.trim()) o.quantity[key] = value.trim().replace(',', '.');
        }
    return job.run('reactionQuantities', {
      items: rows,
      reference: items.some(o => o.id === reference && o.role === 'reactant') ? reference : '',
    });
  };
  return (
    <div className="amounts-panel">
      <p>
        {ui(
          'Mengen werden mit der Schemakopie gespeichert. Komma und Punkt sind als Dezimalzeichen möglich.',
          'Amounts are saved with the scheme copy. Comma and point both work as decimal separators.',
        )}
      </p>
      {!items.length ? (
        <p className="hint">
          {ui(
            'Zuerst Moleküle in das Schema einsetzen und ihre Rollen festlegen.',
            'First insert molecules into the scheme and set their roles.',
          )}
        </p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="quantity-table">
              <thead>
                <tr>
                  <th>{ui('Stoff / Rolle', 'Compound / role')}</th>
                  <th>{ui('Mengenart', 'Quantity type')}</th>
                  <th>{ui('Wert', 'Value')}</th>
                  <th>{ui('Einheit', 'Unit')}</th>
                  <th>{ui('Reinheit %', 'Purity %')}</th>
                  <th>{ui('Zusatzangabe', 'Additional data')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map(o => (
                  <tr key={o.id}>
                    <td>
                      {o.name || ui('Struktur', 'Structure')}
                      <ReactionRole row={o} />
                    </td>
                    <td>
                      <select
                        aria-label={ui('Mengenart ', 'Quantity type ') + o.name}
                        value={o.quantity?.mode || 'amount'}
                        onChange={e => edit(o.id, 'mode', e.target.value)}
                      >
                        {[
                          ['amount', ui('Stoffmenge', 'Amount of substance')],
                          ['mass', ui('Masse', 'Mass')],
                          ['solution', ui('Lösung', 'Solution')],
                          ['liquid', ui('Reine Flüssigkeit', 'Pure liquid')],
                          ['equivalents', ui('Äquivalente', 'Equivalents')],
                        ].map(([v, label]) => (
                          <option value={v} key={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <NumberEntry
                        label={ui('Menge ', 'Quantity ') + o.name}
                        value={o.quantity?.value}
                        onChange={v => edit(o.id, 'value', v)}
                      />
                    </td>
                    <td>
                      <select
                        aria-label={ui('Einheit ', 'Unit ') + o.name}
                        value={o.quantity?.unit || 'mmol'}
                        onChange={e => edit(o.id, 'unit', e.target.value)}
                      >
                        {(o.quantity?.mode === 'mass'
                          ? ['mg', 'g', 'µg']
                          : ['solution', 'liquid'].includes(o.quantity?.mode)
                            ? ['mL', 'L', 'µL']
                            : o.quantity?.mode === 'equivalents'
                              ? ['eq']
                              : ['mmol', 'mol', 'µmol']
                        ).map(unit => (
                          <option key={unit}>{unit}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <NumberEntry
                        label={ui('Reinheit ', 'Purity ') + o.name}
                        value={o.quantity?.purity ?? 100}
                        onChange={v => edit(o.id, 'purity', v)}
                      />
                    </td>
                    <td>
                      {o.quantity?.mode === 'solution' ? (
                        <NumberEntry
                          label={ui('Konzentration in mol/L ', 'Concentration in mol/L ') + o.name}
                          value={o.quantity?.concentration}
                          onChange={v => edit(o.id, 'concentration', v)}
                        />
                      ) : o.quantity?.mode === 'liquid' ? (
                        <NumberEntry
                          label={ui('Dichte in g/mL ', 'Density in g/mL ') + o.name}
                          value={o.quantity?.density}
                          onChange={v => edit(o.id, 'density', v)}
                        />
                      ) : (
                        <span className="hint">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {unassigned && (
            <p className="hint">
              {ui(
                'Für die Berechnung brauchen alle Strukturen eine Reaktionsrolle.',
                'Assign a reaction role to each structure before calculating.',
              )}
            </p>
          )}
          <div className="button-row">
            <Field label={ui('Bezug für Äquivalente', 'Reference for equivalents')}>
              <select value={reference} onChange={e => setReference(e.target.value)}>
                <option value="">{ui('Kein Bezug', 'No reference')}</option>
                {items
                  .filter(o => o.role === 'reactant')
                  .map(o => (
                    <option value={o.id} key={o.id}>
                      {o.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Action primary disabled={job.busy || unassigned} onClick={calculate}>
              {ui('Mengen berechnen', 'Calculate quantities')}
            </Action>
          </div>
        </>
      )}
      <Busy job={job} />
      {job.result && (
        <>
          <h2>
            {job.result.complete
              ? ui('Stoffmengen berechnet', 'Quantities calculated')
              : ui('Angaben noch unvollständig', 'More information needed')}
          </h2>
          {job.result.warnings?.map((w: string, i: number) => (
            <p className="warning" key={i}>
              {w}
            </p>
          ))}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{ui('Stoff', 'Compound')}</th>
                  <th>g/mol</th>
                  <th>mmol</th>
                  <th>mg</th>
                  <th>{ui('Theoretisch mg', 'Theoretical mg')}</th>
                  <th>{ui('Ausbeute', 'Yield')}</th>
                </tr>
              </thead>
              <tbody>
                {job.result.rows.map((row: any) => (
                  <tr key={row.id}>
                    <td>
                      {items.find(o => o.id === row.id)?.name}
                      {job.result.limiting.includes(row.id) && <small>{ui('limitierend', 'limiting')}</small>}
                    </td>
                    {['molarMass', 'mmol', 'mg', 'theoreticalMg', 'yieldPercent'].map(k => (
                      <td key={k}>
                        {row[k] == null ? '—' : formatNumber(Number(row[k]), { maximumSignificantDigits: 6 })}
                        {k === 'yieldPercent' && row[k] != null ? ' %' : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
