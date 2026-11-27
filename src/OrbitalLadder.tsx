import React, { useState } from 'react';
import { label as ui } from './app-language';
import './vendor/orbital-ui.js';
import { eV as ev } from './number-format';

// The orbitals panel's main control (src/ThreeD.tsx): the energy levels around HOMO and LUMO as a small diagram.
// A click on a level shows that orbital. Degenerate orbitals (the same energy, as benzene's two HOMOs) stand side by
// side on one level, as in textbooks; on their own each looks lopsided, together they have the molecule's symmetry.
// Each level carries its type as in a textbook MO diagram (σ, π, n, π*, σ*; chemistry/orbital_atoms.py). With atoms
// chosen in the model, levels with hardly any share on them fade; with a bond chosen, the lines show the orbital's
// effect there: green bonding, red antibonding (src/OrbitalAtoms.tsx).

/** Orbitals whose energies differ by less than this (eV) count as degenerate. Psi4 converges energies far better. */
export const DEGENERATE_EV = 0.01;

/** The orbitals degenerate with `index` (itself included, in order); [index] when it has no partner. */
export function degenerateWith(rows: any[], index: number): number[] {
  const e = rows[index]?.energyEV;
  if (e == null) return [index];
  let first = index,
    last = index;
  while (first > 0 && rows[first - 1]?.energyEV != null && Math.abs(rows[first - 1].energyEV - e) < DEGENERATE_EV)
    first--;
  while (
    last < rows.length - 1 &&
    rows[last + 1]?.energyEV != null &&
    Math.abs(rows[last + 1].energyEV - e) < DEGENERATE_EV
  )
    last++;
  return Array.from({ length: last - first + 1 }, (_, k) => first + k);
}

/** The levels the diagram shows: degenerate orbitals as one level, four below the HOMO to four above the LUMO, and
 *  always the current orbital; with `more`, all valence levels (no core orbitals) up to eight above the LUMO. */
/** The analysis' effect name (chemistry/orbital_atoms.py) in the interface language. */
const effectName = (effect: string) =>
  ({
    bindend: ui('bindend', 'bonding'),
    antibindend: ui('antibindend', 'antibonding'),
    nichtbindend: ui('nichtbindend', 'nonbonding'),
  })[effect] ?? effect;

export function ladderLevels(rows: any[], homo: number, current: number, more = false): number[][] {
  const levels: number[][] = [];
  for (let i = 0; i < rows.length;) {
    const group = degenerateWith(rows, i);
    levels.push(group);
    i = group[group.length - 1] + 1;
  }
  const lumoLevel = levels.findIndex(g => g.includes(homo + 1)),
    homoLevel = levels.findIndex(g => g.includes(homo)),
    currentLevel = levels.findIndex(g => g.includes(current));
  const valence = Math.max(
    0,
    levels.findIndex(g => !rows[g[0]].core),
  );
  let from = more ? valence : Math.max(0, homoLevel - 4),
    to = Math.min(levels.length - 1, (lumoLevel < 0 ? homoLevel : lumoLevel) + (more ? 8 : 4));
  if (currentLevel >= 0) {
    from = Math.min(from, currentLevel);
    to = Math.max(to, currentLevel);
  }
  return levels.slice(from, to + 1);
}

/** What the atom selection adds to a level: the orbital's share on the chosen atoms (0–1) and, for a chosen bond, its
 *  effect there (bindend, antibindend, nichtbindend, diffus). */
export type LevelMark = { share: number; effect?: string };
/** Below this share on the chosen atoms a level fades. */
export const FAINT = 0.1;

/** A level's name: its member nearest HOMO/LUMO, and the others' offsets ("HOMO/−1", "HOMO−2/−3", "LUMO/+1"). */
export function levelLabel(group: number[], homo: number) {
  const occupied = group[group.length - 1] <= homo,
    ordered = occupied ? [...group].reverse() : group,
    first = label(ordered[0], homo);
  return [
    first,
    ...ordered.slice(1).map(i => {
      const offset = i <= homo ? homo - i : i - homo - 1;
      return (i <= homo ? '−' : '+') + offset;
    }),
  ].join('/');
}

// Columns of the diagram (SVG units): labels end at LABEL_X, levels are centred on LEVEL_X, energies start at
// ENERGY_X, type names end at NAME_X.
const WIDTH = 270,
  LABEL_X = 98,
  LEVEL_X = 136,
  ENERGY_X = 176,
  NAME_X = 264;
const label = (i: number, homo: number) => (window as any).StudioOrbitalUI.label(i, homo);

export function OrbitalLadder({
  rows,
  homo,
  current,
  onSelect,
  disabled,
  marks,
}: {
  rows: any[];
  homo: number;
  current: number;
  onSelect: (i: number) => void;
  disabled: boolean;
  /** Set while atoms are chosen in the 3D model: by orbital index. */
  marks?: Map<number, LevelMark> | null;
}) {
  if (homo < 0 || !rows.length) return null;
  const [more, setMore] = useState(false),
    shown = ladderLevels(rows, homo, current, more);
  // Energy to height, highest at the top; at least 22 px between levels so labels never overlap.
  const height = 300,
    top = 22,
    bottom = height - 16,
    energies = shown.map(g => rows[g[0]].energyEV as number),
    min = Math.min(...energies),
    max = Math.max(...energies),
    span = max - min || 1;
  const ys = energies.map(e => bottom - ((e - min) / span) * (bottom - top));
  // The HOMO–LUMO gap keeps room for its arrow and value.
  for (let k = 1; k < ys.length; k++)
    ys[k] = Math.min(ys[k], ys[k - 1] - (shown[k].includes(homo + 1) && shown[k - 1].includes(homo) ? 60 : 24));
  const shift = Math.max(0, top - Math.min(...ys));
  const y = ys.map(v => v + shift),
    total = Math.max(height, Math.max(...y) + 16);
  const gapIndex = shown.findIndex(g => g.includes(homo + 1));
  return (
    <div className={'orbital-ladder' + (more ? ' more' : '')}>
      <svg
        style={more ? { height: total + 'px' } : undefined}
        viewBox={`0 0 ${WIDTH} ${total}`}
        preserveAspectRatio="xMidYMin meet"
        role="group"
        aria-label={ui('Energieniveaus um HOMO und LUMO', 'Energy levels around HOMO and LUMO')}
      >
        {gapIndex > 0 && (
          <path
            className="gap"
            d={`M${LEVEL_X} ${y[gapIndex] + 8} V${y[gapIndex - 1] - 14}`}
            aria-hidden
            markerStart="url(#gap-arrow)"
            markerEnd="url(#gap-arrow)"
          />
        )}
        <defs>
          <marker
            id="gap-arrow"
            viewBox="0 0 6 6"
            refX="3"
            refY="3"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0 0 L6 3 L0 6 z" fill="currentColor" />
          </marker>
        </defs>
        {gapIndex > 0 && (
          <text x={ENERGY_X} y={(y[gapIndex] + y[gapIndex - 1]) / 2 + 4} className="gap-label">
            {ev(rows[shown[gapIndex][0]].energyEV - rows[shown[gapIndex - 1][0]].energyEV).replace('−', '')}
          </text>
        )}
        {shown.map((group, k) => {
          const occupied = rows[group[0]].occupancy > 0,
            width = group.length > 1 ? 24 : 40,
            start = LEVEL_X - (group.length * width + (group.length - 1) * 6) / 2,
            // Degenerate orbitals carry the same type and mark (orbital_atoms.py analyses them as one set).
            mark = marks?.get(group[0]),
            name = rows[group[0]].name;
          return (
            <g
              key={group[0]}
              className={
                (marks && (mark?.share ?? 0) < FAINT ? 'faint ' : '') + (mark?.effect ? 'bond-' + mark.effect : '')
              }
            >
              {name && (
                <text x={NAME_X} y={y[k] + 4} textAnchor="end" className="type-name">
                  {name}
                </text>
              )}
              <text
                x={LABEL_X}
                y={y[k] + 4}
                textAnchor="end"
                className={group.some(i => i === homo || i === homo + 1) ? 'frontier' : ''}
              >
                {levelLabel(group, homo)}
              </text>
              {group.map((i, n) => {
                const x = start + n * (width + 6),
                  active = i === current;
                return (
                  <g
                    key={i}
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    aria-pressed={active}
                    aria-label={
                      label(i, homo) +
                      ', ' +
                      ev(rows[i].energyEV) +
                      (occupied ? ui(', besetzt', ', occupied') : ui(', unbesetzt', ', unoccupied')) +
                      (group.length > 1 ? ', ' + ui('entartet', 'degenerate') : '') +
                      (name ? ', ' + name : '') +
                      (mark
                        ? ', ' + Math.round(mark.share * 100) + ui(' % an der Auswahl', ' % on the selection')
                        : '') +
                      (mark?.effect ? ui(', an der Bindung ', ', at the bond ') + effectName(mark.effect) : '')
                    }
                    className={'level' + (active ? ' active' : '') + (occupied ? ' occupied' : '')}
                    onClick={() => !disabled && onSelect(i)}
                    onKeyDown={e => {
                      if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
                        e.preventDefault();
                        onSelect(i);
                      }
                    }}
                  >
                    <rect x={x - 3} y={y[k] - 15} width={width + 6} height={21} rx={4} />
                    <path d={`M${x} ${y[k]} H${x + width}`} />
                    {occupied && (
                      <text x={x + width / 2} y={y[k] - 7} textAnchor="middle" className="electrons">
                        ↑↓
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={ENERGY_X} y={y[k] + 4} className="energy">
                {ev(rows[group[0]].energyEV)}
              </text>
            </g>
          );
        })}
      </svg>
      <button className="ladder-more" onClick={() => setMore(!more)}>
        {more ? ui('Weniger Niveaus', 'Fewer levels') : ui('Mehr Niveaus', 'More levels')}
      </button>
      {marks && (
        <p className="ladder-legend">
          {[...marks.values()].some(m => m.effect) ? (
            <>
              {ui('An der gewählten Bindung: ', 'At the chosen bond: ')}
              <span className="bindend">{ui('grün bindend', 'green bonding')}</span>,{' '}
              <span className="antibindend">{ui('rot antibindend', 'red antibonding')}</span>.{' '}
            </>
          ) : null}
          {ui('Blass: kaum Anteil an der Auswahl.', 'Faded: hardly any share on the selection.')}
        </p>
      )}
    </div>
  );
}
