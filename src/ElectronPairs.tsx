import React from 'react';
import { label as ui } from './app-language';
import { eV as ev } from './number-format';

// The electron pairs at the atoms chosen in the 3D model, as an energy diagram beside the picture (src/ThreeD.tsx,
// Orbitals tab, "Elektronenpaare"): the atom's lone pairs (n) and its bond pairs, each with ↑↓ at its energy. A click
// shows the orbital the pair is in. In the MO picture a lone pair is spread over several molecular orbitals; the
// localized orbitals (Pipek–Mezey, valence only; chemistry/orbital_atoms.py, electron_pairs) put each pair at one
// atom or bond. Their energy is the expectation value ⟨φ|F|φ⟩, the share-weighted mean of the MO energies – a
// localized orbital has no eigenvalue of its own. The card (src/OrbitalCard.tsx) names the MOs a pair lies in.

/** Pairs whose energies differ by less than this (eV) stand side by side, as equivalent C–H bonds. */
const EQUAL_EV = 0.03;
const WIDTH = 270,
  LABEL_X = 104,
  LEVEL_X = 142,
  ENERGY_X = 184;

/** The pairs at the chosen atoms (lone pairs there, bonds with one of them), lowest energy first. */
export function pairsAt(rows: any[], selection: number[]) {
  return rows
    .filter(r => r.pair && r.pair.kind !== 'core' && r.pair.atoms.some((a: number) => selection.includes(a)))
    .sort((a, b) => a.pair.fockEV - b.pair.fockEV);
}

/** A pair's short name in the diagram: "freies Paar" (n) or the bond to the partner atom ("σ – C 1"). */
export function pairLabel(pair: any, selection: number[], atomName: (i: number) => string) {
  if (pair.kind === 'n')
    return selection.length === 1 ? ui('freies Paar', 'lone pair') : 'n ' + atomName(pair.atoms[0]);
  const others = pair.atoms.filter((a: number) => !selection.includes(a)),
    type = pair.type || 'σ';
  return others.length === 1 && selection.length === 1
    ? type + ' – ' + atomName(others[0])
    : type + ' ' + pair.atoms.map(atomName).join('–');
}

/** A pair's full name: "Freies Elektronenpaar an O 2", "π-Bindung C 1–O 2". */
export function pairTitle(pair: any, atomName: (i: number) => string) {
  if (pair.kind === 'n') return ui('Freies Elektronenpaar an ', 'Lone pair at ') + atomName(pair.atoms[0]);
  if (pair.kind === 'core') return ui('Kernelektronen an ', 'Core electrons at ') + atomName(pair.atoms[0]);
  return (pair.type || 'σ') + ui('-Bindung ', ' bond ') + pair.atoms.map(atomName).join('–');
}

export function ElectronPairs({
  rows,
  selection,
  atomName,
  current,
  onSelect,
  disabled,
  status,
}: {
  /** The localized calculation's orbitals (with `pair`); null while it is computed. */
  rows: any[] | null;
  selection: number[];
  atomName: (i: number) => string;
  /** The pair shown (its localized orbital index), −1 for none. */
  current: number;
  onSelect: (i: number) => void;
  disabled: boolean;
  /** '' when ready, 'loading', or an error message. */
  status: string;
}) {
  const title = (
    <b className="pairs-title">
      {ui('Elektronenpaare an ', 'Electron pairs at ')}
      {selection.map(atomName).join(', ')}
    </b>
  );
  if (!rows)
    return (
      <div className="electron-pairs">
        {title}
        <p className="hint">
          {status && status !== 'loading'
            ? status
            : ui('Elektronenpaare werden berechnet …', 'Calculating electron pairs …')}
        </p>
      </div>
    );
  const pairs = pairsAt(rows, selection);
  // Equivalent pairs (the same energy) side by side on one level.
  const levels: any[][] = [];
  for (const r of pairs) {
    const last = levels[levels.length - 1];
    if (
      last &&
      last[0].pair.kind === r.pair.kind &&
      Math.abs(last[0].pair.fockEV - r.pair.fockEV) < EQUAL_EV &&
      last.length < 4
    )
      last.push(r);
    else levels.push([r]);
  }
  const lone = pairs.some(r => r.pair.kind === 'n');
  const height = 300,
    top = 22,
    bottom = height - 16,
    energies = levels.map(g => g[0].pair.fockEV as number),
    min = Math.min(...energies),
    span = Math.max(...energies) - min || 1;
  const ys = energies.map(e => bottom - ((e - min) / span) * (bottom - top));
  for (let k = 1; k < ys.length; k++) ys[k] = Math.min(ys[k], ys[k - 1] - 26);
  const shift = Math.max(0, top - Math.min(...ys, top)),
    y = ys.map(v => v + shift),
    total = Math.max(height, Math.max(...y, 0) + 16);
  return (
    <div className="electron-pairs">
      {title}
      {!pairs.length ? (
        <p className="hint">{ui('Keine Elektronenpaare an dieser Auswahl.', 'No electron pairs here.')}</p>
      ) : (
        <div className="orbital-ladder">
          <svg
            viewBox={`0 0 ${WIDTH} ${total}`}
            preserveAspectRatio="xMidYMin meet"
            role="group"
            aria-label={ui('Elektronenpaare nach Energie', 'Electron pairs by energy')}
          >
            {levels.map((group, k) => {
              const width = group.length > 1 ? 24 : 40,
                start = LEVEL_X - (group.length * width + (group.length - 1) * 6) / 2,
                first = group[0].pair,
                name =
                  group.length > 1 && first.kind === 'bond'
                    ? (first.type || 'σ') +
                      ' – ' +
                      group
                        .map(r =>
                          r.pair.atoms
                            .filter((a: number) => !selection.includes(a))
                            .map(atomName)
                            .join(''),
                        )
                        .join('/')
                    : pairLabel(first, selection, atomName);
              return (
                <g key={group[0].index} className={first.kind === 'n' ? 'lone' : ''}>
                  <text x={LABEL_X} y={y[k] + 4} textAnchor="end" className={first.kind === 'n' ? 'frontier' : ''}>
                    {name}
                  </text>
                  {group.map((r, n) => {
                    const x = start + n * (width + 6),
                      active = r.index === current;
                    return (
                      <g
                        key={r.index}
                        role="button"
                        tabIndex={disabled ? -1 : 0}
                        aria-pressed={active}
                        aria-label={
                          pairLabel(r.pair, selection, atomName) + ', ' + ev(r.pair.fockEV) + ', 2 Elektronen'
                        }
                        className={'level occupied' + (active ? ' active' : '')}
                        onClick={() => !disabled && onSelect(r.index)}
                        onKeyDown={e => {
                          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
                            e.preventDefault();
                            onSelect(r.index);
                          }
                        }}
                      >
                        <rect x={x - 3} y={y[k] - 15} width={width + 6} height={21} rx={4} />
                        <path d={`M${x} ${y[k]} H${x + width}`} />
                        <text x={x + width / 2} y={y[k] - 7} textAnchor="middle" className="electrons">
                          ↑↓
                        </text>
                      </g>
                    );
                  })}
                  <text x={ENERGY_X} y={y[k] + 4} className="energy">
                    {ev(first.fockEV)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {selection.length === 1 && !lone && pairs.length > 0 && (
        <p className="ladder-legend">
          {atomName(selection[0])}{' '}
          {ui(
            'hat keine freien Elektronenpaare; gezeigt sind seine Bindungspaare.',
            'has no lone pairs; its bond pairs are shown.',
          )}
        </p>
      )}
      <p className="ladder-legend">
        {ui(
          'Lokalisierte Orbitale; Energie als Mittelwert über die Molekülorbitale, in denen das Paar steckt.',
          'Localised orbitals; energy as the mean over the molecular orbitals the pair lies in.',
        )}
      </p>
    </div>
  );
}
