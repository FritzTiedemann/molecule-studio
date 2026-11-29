// Synthetic polymers in the polymer editor: the library of repeat units on the left (one click sets the unit), the
// description on the right – arrangement, units, end groups, n (or n from Mn), tacticity – then what follows from it,
// an assumed or measured molar mass distribution (Mn, Mw, Đ) and measured values with method and source. What the
// drawing alone cannot give (Tg, crystallinity, a real distribution) is never computed, only stored when measured.
import React, { useState } from 'react';
import { Atom, Plus, Trash2 } from 'lucide-react';
import { label as t } from '../app-language';
import {
  LIBRARY,
  newId,
  registerUnits,
  unitById,
  type Arrangement,
  type LibraryUnit,
  type Polymer,
  type Synthetic,
  type Tacticity,
} from './model';
import { store } from '../store';
import { CustomUnitDialog } from './CustomUnitDialog';
import { nFromMn, syntheticFacts } from './chemistry';
import { formulaText, parseFormula } from './formula';
import { syntheticSmiles, MAX_UNITS } from './atoms';
import { NoteList } from './NoteList';

type Commit = (next: Polymer, what: string) => void;
const withSynthetic = (p: Polymer, patch: Partial<Synthetic>): Polymer => ({
  ...p,
  synthetic: { ...p.synthetic!, ...patch },
});

export function SyntheticPalette({
  polymer,
  readonly,
  commit,
  onNotice,
}: {
  polymer: Polymer;
  readonly?: boolean;
  commit: Commit;
  onError?: (e: unknown) => void;
  onNotice?: (text: string) => void;
}) {
  const sy = polymer.synthetic!;
  const [making, setMaking] = useState(false);
  // The user's own units: those of this document, then those of the other plastics in the project.
  const own = sy.custom || [];
  const elsewhere = (store.project.polymers || [])
    .flatMap(x => (x.id !== polymer.id && x.type === 'synthetic' ? x.synthetic?.custom || [] : []))
    .filter((u, i, all) => !own.some(o => o.id === u.id) && all.findIndex(v => v.id === u.id) === i);
  const previous = unitById(sy.units[0]?.unit);
  const namedAfterUnit = !!previous && [previous.de, previous.en].includes(polymer.name);
  const choose = (u: LibraryUnit) => {
    // Homopolymer: the unit replaces the one there; copolymer: it replaces the first slot.
    const units = [...sy.units];
    units[0] = { ...units[0], unit: u.id };
    const ends = u.ends ? { start: u.ends[0], end: u.ends[1] } : {};
    const custom = u.kind === 'custom' && !own.some(o => o.id === u.id) ? [...own, u] : sy.custom;
    commit(
      {
        ...withSynthetic(polymer, {
          units,
          ...(sy.arrangement === 'homo' ? ends : {}),
          tacticity: u.stereo ? sy.tacticity : 'atactic',
          ...(custom ? { custom } : {}),
        }),
        // A name the program gave (new polymer, or the previous unit's name) follows the unit; the user's own stays.
        ...(sy.arrangement === 'homo' && (/^(Neues Polymer|New polymer)/.test(polymer.name) || namedAfterUnit)
          ? { name: t(u.de, u.en) }
          : {}),
      },
      'Wiederholungseinheit wählen',
    );
  };
  const button = (u: LibraryUnit) => {
    const used = sy.units.some(x => x.unit === u.id);
    return (
      <button
        key={u.id}
        className={used ? 'active' : ''}
        disabled={readonly}
        title={
          u.kind === 'custom'
            ? t('Eigene Einheit', 'Own unit')
            : t('Monomer: ', 'Monomer: ') + t(u.monomer.de, u.monomer.en)
        }
        onClick={() => choose(u)}
      >
        <b>{u.abbr}</b>
        <span>{t(u.de, u.en)}</span>
        <small>{formulaText(parseFormula(u.formula))}</small>
      </button>
    );
  };
  return (
    <section className="poly-block">
      <h3>{t('Wiederholungseinheiten', 'Repeat units')}</h3>
      <div className="poly-units">{LIBRARY.units.map(button)}</div>
      <h3 className="poly-subhead">{t('Eigene Einheiten', 'Own units')}</h3>
      {own.length + elsewhere.length > 0 ? (
        <div className="poly-units">{[...own, ...elsewhere].map(button)}</div>
      ) : (
        <p className="hint">{t('Noch keine eigenen Einheiten.', 'No own units yet.')}</p>
      )}
      <button disabled={readonly} onClick={() => setMaking(true)}>
        <Plus size={14} /> {t('Eigene Einheit …', 'Own unit…')}
      </button>
      {making && (
        <CustomUnitDialog
          onClose={() => setMaking(false)}
          onSave={u => {
            registerUnits([u]);
            setMaking(false);
            const units = [...sy.units];
            units[0] = { ...units[0], unit: u.id };
            commit(
              {
                ...withSynthetic(polymer, {
                  custom: [...own, u],
                  units,
                  ...(sy.arrangement === 'homo' ? { start: 'h', end: 'h' } : {}),
                  tacticity: 'unknown',
                }),
                ...(/^(Neues Polymer|New polymer)/.test(polymer.name) || namedAfterUnit ? { name: u.de } : {}),
              },
              'Eigene Einheit anlegen',
            );
            onNotice?.(t(`Einheit „${u.de}“ angelegt und gewählt.`, `Unit “${u.de}” created and chosen.`));
          }}
        />
      )}
    </section>
  );
}

export function SyntheticPanel(p: {
  polymer: Polymer;
  readonly?: boolean;
  commit: Commit;
  onError: (e: unknown) => void;
  onOpenMolecule: (name: string, smiles: string) => Promise<void>;
}) {
  const pol = p.polymer,
    sy = pol.synthetic!,
    facts = syntheticFacts(pol);
  const set = (patch: Partial<Synthetic>, what: string) => p.commit(withSynthetic(pol, patch), what);
  const [mn, setMn] = useState('');
  const [excerpt, setExcerpt] = useState(3);
  const [busy, setBusy] = useState(false);
  const stereo = sy.units.some(u => unitById(u.unit)?.stereo);
  const arrangement = (a: Arrangement) => {
    const units =
      a === 'homo'
        ? [sy.units[0]]
        : sy.units.length >= 2
          ? sy.units
          : [sy.units[0], { unit: sy.units[0].unit === 'ps' ? 'pmma' : 'ps' }];
    set(
      {
        arrangement: a,
        units: units.map(u => ({
          unit: u.unit,
          ...(a === 'block' ? { count: u.count ?? null } : {}),
          ...(a === 'statistical' ? { fraction: u.fraction ?? 1 / units.length } : {}),
        })),
      },
      'Aufbau ändern',
    );
  };
  const dist = sy.distribution;
  return (
    <div className="poly-props">
      <h2>{t('Aufbau und Eigenschaften', 'Structure and properties')}</h2>
      <section>
        <label className="field">
          <span>{t('Aufbau', 'Arrangement')}</span>
          <select
            value={sy.arrangement}
            disabled={p.readonly}
            onChange={e => arrangement(e.target.value as Arrangement)}
          >
            <option value="homo">{t('Homopolymer', 'Homopolymer')}</option>
            <option value="alternating">{t('Alternierendes Copolymer', 'Alternating copolymer')}</option>
            <option value="block">{t('Blockcopolymer', 'Block copolymer')}</option>
            <option value="statistical">{t('Statistisches Copolymer', 'Statistical copolymer')}</option>
          </select>
        </label>
        {sy.units.map((u, i) => (
          <div className="poly-unit-row" key={i}>
            <select
              aria-label={t('Einheit ', 'Unit ') + (i + 1)}
              value={u.unit}
              disabled={p.readonly}
              onChange={e =>
                set(
                  { units: sy.units.map((x, k) => (k === i ? { ...x, unit: e.target.value } : x)) },
                  'Wiederholungseinheit wählen',
                )
              }
            >
              {[...LIBRARY.units, ...(sy.custom || [])].map(x => (
                <option key={x.id} value={x.id}>
                  {x.abbr} – {t(x.de, x.en)}
                </option>
              ))}
            </select>
            {sy.arrangement === 'block' && (
              <input
                type="number"
                min={1}
                aria-label={t('Einheiten im Block ', 'Units in block ') + (i + 1)}
                placeholder={t('Anzahl', 'Count')}
                value={u.count ?? ''}
                disabled={p.readonly}
                onChange={e =>
                  set(
                    {
                      units: sy.units.map((x, k) =>
                        k === i
                          ? { ...x, count: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null }
                          : x,
                      ),
                    },
                    'Blocklänge ändern',
                  )
                }
              />
            )}
            {sy.arrangement === 'statistical' && (
              <input
                type="number"
                min={0}
                max={1}
                step={0.01}
                aria-label={t('Stoffmengenanteil ', 'Mole fraction ') + (i + 1)}
                value={u.fraction ?? ''}
                disabled={p.readonly}
                onChange={e =>
                  set(
                    {
                      units: sy.units.map((x, k) =>
                        k === i ? { ...x, fraction: e.target.value === '' ? null : Number(e.target.value) } : x,
                      ),
                    },
                    'Anteil ändern',
                  )
                }
              />
            )}
            {sy.arrangement !== 'homo' && sy.units.length > 2 && (
              <button
                aria-label={t('Einheit entfernen', 'Remove unit')}
                disabled={p.readonly}
                onClick={() => set({ units: sy.units.filter((_, k) => k !== i) }, 'Einheit entfernen')}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
        {(sy.arrangement === 'block' || sy.arrangement === 'statistical') && sy.units.length < 4 && (
          <button
            disabled={p.readonly}
            onClick={() =>
              set(
                {
                  units: [
                    ...sy.units,
                    { unit: 'pe', ...(sy.arrangement === 'block' ? { count: null } : { fraction: null }) },
                  ],
                },
                'Einheit hinzufügen',
              )
            }
          >
            <Plus size={14} /> {t('Einheit', 'Unit')}
          </button>
        )}
        <div className="poly-two">
          {(['start', 'end'] as const).map(side => (
            <label className="field" key={side}>
              <span>{side === 'start' ? t('Anfangsgruppe', 'Start group') : t('Endgruppe', 'End group')}</span>
              <select
                value={sy[side]}
                disabled={p.readonly}
                onChange={e => set({ [side]: e.target.value }, 'Endgruppe ändern')}
              >
                <option value="unknown">{t('unbekannt', 'unknown')}</option>
                {LIBRARY.ends.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {sy.arrangement !== 'block' && (
          <div className="poly-two">
            <label className="field">
              <span>
                {sy.arrangement === 'alternating' ? t('n (Paare)', 'n (pairs)') : t('Wiederholungen n', 'Repeats n')}
              </span>
              <input
                type="number"
                min={1}
                placeholder={t('unbekannt', 'unknown')}
                value={sy.n ?? ''}
                disabled={p.readonly}
                onChange={e =>
                  set(
                    { n: e.target.value ? Math.min(1e7, Math.max(1, Math.round(Number(e.target.value)))) : null },
                    'n ändern',
                  )
                }
              />
            </label>
            <form
              className="field"
              onSubmit={e => {
                e.preventDefault();
                const n = nFromMn(pol, Number(mn.replace(',', '.')));
                if (!n)
                  p.onError(
                    Error(t('Aus diesem Mn lässt sich kein n berechnen.', 'No n can be worked out from this Mn.')),
                  );
                else {
                  set({ n }, 'n aus Mn');
                  setMn('');
                }
              }}
            >
              <span>{t('n aus Mn (g/mol)', 'n from Mn (g/mol)')}</span>
              <div className="poly-inline">
                <input
                  inputMode="decimal"
                  value={mn}
                  disabled={p.readonly}
                  onChange={e => setMn(e.target.value)}
                  placeholder="z. B. 28000"
                />
                <button type="submit" disabled={p.readonly || !mn}>
                  =
                </button>
              </div>
            </form>
          </div>
        )}
        {stereo && (
          <label className="field">
            <span>{t('Taktizität', 'Tacticity')}</span>
            <select
              value={sy.tacticity}
              disabled={p.readonly}
              onChange={e => set({ tacticity: e.target.value as Tacticity }, 'Taktizität ändern')}
            >
              <option value="unknown">{t('nicht angegeben', 'not given')}</option>
              <option value="atactic">{t('ataktisch', 'atactic')}</option>
              <option value="isotactic">{t('isotaktisch', 'isotactic')}</option>
              <option value="syndiotactic">{t('syndiotaktisch', 'syndiotactic')}</option>
            </select>
          </label>
        )}
      </section>
      <section>
        <h3>{t('Ergebnis', 'Result')}</h3>
        {facts.symbolic && <p className="poly-mono">{facts.symbolic}</p>}
        <dl className="poly-facts">
          {facts.facts.map(f => (
            <React.Fragment key={f.key}>
              <dt>{f.label}</dt>
              <dd>
                {f.value}
                {f.method && <small>{f.method}</small>}
              </dd>
            </React.Fragment>
          ))}
        </dl>
        <NoteList notes={facts.notes} />
        {/* Only a stretch opens as a molecule (user's test 28.11.2026: never the whole polymer). */}
        <div className="poly-inline">
          <button
            disabled={busy}
            onClick={async () => {
              const a = syntheticSmiles(pol, excerpt);
              if ('problem' in a) {
                p.onError(Error(a.problem));
                return;
              }
              setBusy(true);
              try {
                await p.onOpenMolecule(a.name, a.smiles);
              } catch (e) {
                p.onError(e);
              } finally {
                setBusy(false);
              }
            }}
            title={t(
              'Ein Kettenstück als normales Molekül anlegen (Kopie); Änderungen daran ändern das Polymer nicht.',
              'Creates a stretch of chain as an ordinary molecule (copy); editing it does not change the polymer.',
            )}
          >
            <Atom size={15} />{' '}
            {busy ? t('Wird gezeichnet …', 'Drawing…') : t('Ausschnitt als Molekül öffnen', 'Open stretch as molecule')}
          </button>
          <select
            aria-label={t('Einheiten im Ausschnitt', 'Units in the stretch')}
            value={excerpt}
            onChange={e => setExcerpt(Number(e.target.value))}
          >
            {Array.from({ length: MAX_UNITS - 1 }, (_, k) => k + 2).map(k => (
              <option key={k} value={k}>
                {k} {t('Einheiten', 'units')}
              </option>
            ))}
          </select>
        </div>
      </section>
      <section>
        <h3>{t('Molmassenverteilung', 'Molar mass distribution')}</h3>
        {!dist ? (
          <button
            disabled={p.readonly}
            onClick={() =>
              set(
                {
                  distribution: {
                    basis: 'number',
                    source: 'assumed',
                    rows: [
                      { M: 100, amount: 1 },
                      { M: 200, amount: 1 },
                    ],
                  },
                },
                'Verteilung anlegen',
              )
            }
          >
            <Plus size={14} /> {t('Verteilung eintragen', 'Enter a distribution')}
          </button>
        ) : (
          <>
            <div className="poly-two">
              <label className="field">
                <span>{t('Mengen sind', 'Amounts are')}</span>
                <select
                  value={dist.basis}
                  disabled={p.readonly}
                  onChange={e =>
                    set({ distribution: { ...dist, basis: e.target.value as 'number' | 'mass' } }, 'Verteilung ändern')
                  }
                >
                  <option value="number">{t('Anzahl Ketten (Nᵢ)', 'numbers of chains (Nᵢ)')}</option>
                  <option value="mass">{t('Massen (wᵢ)', 'masses (wᵢ)')}</option>
                </select>
              </label>
              <label className="field">
                <span>{t('Herkunft', 'Source')}</span>
                <select
                  value={dist.source}
                  disabled={p.readonly}
                  onChange={e =>
                    set(
                      { distribution: { ...dist, source: e.target.value as 'assumed' | 'measured' } },
                      'Verteilung ändern',
                    )
                  }
                >
                  <option value="assumed">{t('angenommen (Beispiel)', 'assumed (example)')}</option>
                  <option value="measured">{t('gemessen', 'measured')}</option>
                </select>
              </label>
            </div>
            <table className="poly-table">
              <thead>
                <tr>
                  <th>Mᵢ (g/mol)</th>
                  <th>{dist.basis === 'number' ? 'Nᵢ' : 'wᵢ'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {dist.rows.map((r, i) => (
                  <tr key={i}>
                    {(['M', 'amount'] as const).map(k => (
                      <td key={k}>
                        <input
                          type="number"
                          min={0}
                          aria-label={(k === 'M' ? 'M' : dist.basis === 'number' ? 'N' : 'w') + (i + 1)}
                          value={r[k]}
                          disabled={p.readonly}
                          onChange={e =>
                            set(
                              {
                                distribution: {
                                  ...dist,
                                  rows: dist.rows.map((x, j) => (j === i ? { ...x, [k]: Number(e.target.value) } : x)),
                                },
                              },
                              'Verteilung ändern',
                            )
                          }
                        />
                      </td>
                    ))}
                    <td>
                      <button
                        aria-label={t('Zeile entfernen', 'Remove row')}
                        disabled={p.readonly || dist.rows.length < 2}
                        onClick={() =>
                          set(
                            { distribution: { ...dist, rows: dist.rows.filter((_, j) => j !== i) } },
                            'Verteilung ändern',
                          )
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="button-row">
              <button
                disabled={p.readonly || dist.rows.length >= 200}
                onClick={() =>
                  set({ distribution: { ...dist, rows: [...dist.rows, { M: 0, amount: 0 }] } }, 'Verteilung ändern')
                }
              >
                <Plus size={14} /> {t('Zeile', 'Row')}
              </button>
              <button disabled={p.readonly} onClick={() => set({ distribution: undefined }, 'Verteilung entfernen')}>
                {t('Verteilung entfernen', 'Remove distribution')}
              </button>
            </div>
            {dist.source === 'measured' && (
              <label className="field">
                <span>{t('Verfahren und Bedingungen', 'Method and conditions')}</span>
                <input
                  key={dist.note}
                  defaultValue={dist.note || ''}
                  placeholder={t('z. B. GPC in THF, PS-Standards, 35 °C', 'e.g. GPC in THF, PS standards, 35 °C')}
                  disabled={p.readonly}
                  onBlur={e =>
                    e.target.value !== (dist.note || '') &&
                    set({ distribution: { ...dist, note: e.target.value.slice(0, 200) } }, 'Verteilung ändern')
                  }
                />
              </label>
            )}
          </>
        )}
      </section>
      <section>
        <h3>{t('Messwerte', 'Measured values')}</h3>
        <p className="hint">
          {t(
            'Mit Verfahren, Bedingungen und Quelle – das Programm berechnet sie nicht.',
            'With method, conditions and source – the program does not calculate them.',
          )}
        </p>
        {(sy.measurements || []).map(m => (
          <div className="poly-measure" key={m.id}>
            {(['property', 'value', 'unit', 'method', 'conditions', 'source'] as const).map(k => (
              <input
                key={k}
                aria-label={k}
                placeholder={
                  {
                    property: t('Größe, z. B. Tg', 'Property, e.g. Tg'),
                    value: t('Wert', 'Value'),
                    unit: t('Einheit', 'Unit'),
                    method: t('Verfahren, z. B. DSC', 'Method, e.g. DSC'),
                    conditions: t('Bedingungen', 'Conditions'),
                    source: t('Quelle', 'Source'),
                  }[k]
                }
                defaultValue={m[k]}
                disabled={p.readonly}
                onBlur={e =>
                  e.target.value !== m[k] &&
                  set(
                    {
                      measurements: sy.measurements!.map(x =>
                        x.id === m.id ? { ...x, [k]: e.target.value.slice(0, 200) } : x,
                      ),
                    },
                    'Messwert ändern',
                  )
                }
              />
            ))}
            <button
              aria-label={t('Messwert entfernen', 'Remove value')}
              disabled={p.readonly}
              onClick={() => set({ measurements: sy.measurements!.filter(x => x.id !== m.id) }, 'Messwert entfernen')}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <button
          disabled={p.readonly || (sy.measurements || []).length >= 50}
          onClick={() =>
            set(
              {
                measurements: [
                  ...(sy.measurements || []),
                  { id: newId(), property: '', value: '', unit: '', method: '', conditions: '', source: '' },
                ],
              },
              'Messwert hinzufügen',
            )
          }
        >
          <Plus size={14} /> {t('Messwert', 'Measured value')}
        </button>
      </section>
    </div>
  );
}
