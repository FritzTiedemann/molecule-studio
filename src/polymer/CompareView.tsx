// Two structures of a polymer compared (user's test 28.11.2026: “compare tabs side by side and on top of each other,
// with structurally different places highlighted”): residues paired by a sequence alignment, B laid onto A by the best
// rigid fit (structure3d.ts), then either both in one view (A blue, B orange) or each in its own view with the views
// turning together. Residues further apart than the chosen limit, or without a partner, are marked (in A crimson, in B
// violet; as sticks too, which can be switched off). The numbers
// (RMSD, paired residues, identity) say how alike the two are; different sequences are allowed.
import { useMemo, useRef, useState } from 'react';
import { label as t } from '../app-language';
import { Viewer3D } from './Viewer3D';
import { apply, compare, residuesOf, type Residue } from './structure3d';
import { structureLabel, type Coordinates } from './model';

const A_COLOUR = '#3b7dd8',
  B_COLOUR = '#e8890c',
  SAME = '#c9d3dc',
  // The different places of A and of B each in a colour of their own (user's test of 29.11.2026), darker than
  // the structure's own colour so that they stand out: crimson for A, violet for B.
  DIFFERENT_A = '#c2255c',
  DIFFERENT_B = '#7048e8';
const num = (x: number, d = 1) =>
  x.toLocaleString(t('de-DE', 'en-US'), { maximumFractionDigits: d, minimumFractionDigits: d });

/** Runs of residue indices as “10–14, 52”. */
function stretches(set: Set<number>, residues: Residue[]): string[] {
  const idx = [...set].sort((a, b) => a - b),
    out: string[] = [];
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    const a = residues[idx[i]].resi,
      b = residues[idx[j]].resi;
    out.push(i === j ? a : `${a}–${b}`);
    i = j + 1;
  }
  return out;
}

export function CompareView(p: {
  a: Coordinates;
  b: Coordinates;
  textA: string;
  textB: string;
  layout: 'side' | 'overlay';
  onClose: () => void;
}) {
  const [limit, setLimit] = useState(2);
  const [sticks, setSticks] = useState(true);
  const chainA = p.a.chains[0]?.chain,
    chainB = p.b.chains[0]?.chain;
  const A = useMemo(() => residuesOf(p.textA, chainA), [p.textA, chainA]);
  const B = useMemo(() => residuesOf(p.textB, chainB), [p.textB, chainB]);
  const cmp = useMemo(() => compare(A, B, limit), [A, B, limit]);
  const one = useRef<any>(null),
    two = useRef<any>(null),
    lone = useRef<any>(null);
  const fmt = (c: Coordinates) => (c.format === 'cif' ? 'mmcif' : 'pdb');
  const key = (r: { chain: string; resi: string }) => r.chain + ':' + r.resi;
  const diffA = useMemo(() => new Set(cmp ? [...cmp.differentA].map(i => key(A[i])) : []), [cmp]);
  const diffB = useMemo(() => new Set(cmp ? [...cmp.differentB].map(i => key(B[i])) : []), [cmp]);
  const atomKey = (atom: any) => atom.chain + ':' + atom.resi + (atom.inscode || '').trim();
  const paint = (v: any, model: any, chain: string, colour: string, diff: Set<string>, marked: string) => {
    v.setStyle({ model }, {});
    v.setStyle(
      { model, chain, hetflag: false },
      { cartoon: { colorfunc: (atom: any) => (diff.has(atomKey(atom)) ? marked : colour) } },
    );
    // The different residues also as sticks (can be switched off), so that small changes show.
    if (sticks)
      v.addStyle(
        { model, chain, hetflag: false, predicate: (atom: any) => diff.has(atomKey(atom)) },
        { stick: { radius: 0.15, color: marked } },
      );
  };
  if (!cmp)
    return (
      <div className="poly-finder">
        <div className="poly-finder-head">
          <h3>{t('Vergleich nicht möglich', 'No comparison possible')}</h3>
          <button onClick={p.onClose}>{t('Zurück', 'Back')}</button>
        </div>
        <p className="warning poly-note">
          {t(
            'Die beiden Strukturen haben zu wenige gemeinsame Reste (weniger als drei lassen sich einander zuordnen).',
            'The two structures share too few residues (fewer than three can be paired).',
          )}
        </p>
      </div>
    );
  const sceneKey = [p.a.key, p.b.key, p.layout, limit].join('|');
  const overlay = (v: any) => {
    v.addModel(p.textA, fmt(p.a));
    const mb = v.addModel(p.textB, fmt(p.b));
    // B moved onto A.
    for (const atom of mb.selectedAtoms({})) {
      const [x, y, z] = apply(cmp.fit, [atom.x, atom.y, atom.z]);
      atom.x = x;
      atom.y = y;
      atom.z = z;
    }
  };
  const single = (text: string, c: Coordinates, moved: boolean) => (v: any) => {
    const m = v.addModel(text, fmt(c));
    if (moved)
      for (const atom of m.selectedAtoms({})) {
        const [x, y, z] = apply(cmp.fit, [atom.x, atom.y, atom.z]);
        atom.x = x;
        atom.y = y;
        atom.z = z;
      }
  };
  // Colours and sticks as a style of their own: switching the sticks keeps the view as it is.
  const styleKey = sceneKey + '|' + sticks;
  const overlayStyle = (v: any) => {
    paint(v, v.getModel(0), chainA, A_COLOUR, diffA, DIFFERENT_A);
    paint(v, v.getModel(1), chainB, B_COLOUR, diffB, DIFFERENT_B);
  };
  const singleStyle = (chain: string, diff: Set<string>, marked: string) => (v: any) =>
    paint(v, v.getModel(0), chain, SAME, diff, marked);
  // The two side views turn together.
  const link = () => {
    if (one.current && two.current) {
      one.current.linkViewer?.(two.current);
      two.current.linkViewer?.(one.current);
    }
  };
  const differentA = stretches(cmp.differentA, A),
    differentB = stretches(cmp.differentB, B);
  return (
    <div className="poly-helix poly-3d poly-compare">
      <div className="poly-3d-bar">
        <b className="poly-3d-kind">
          {p.layout === 'overlay' ? t('Überlagert', 'Superposed') : t('Nebeneinander', 'Side by side')}:{' '}
          <span style={{ color: A_COLOUR }}>{structureLabel(p.a)}</span> ·{' '}
          <span style={{ color: B_COLOUR }}>{structureLabel(p.b)}</span>
        </b>
        <label className="poly-3d-field">
          <span>{t('Abweichend ab', 'Different from')}</span>
          <select value={limit} onChange={e => setLimit(Number(e.target.value))}>
            {[1, 1.5, 2, 3, 4].map(x => (
              <option key={x} value={x}>
                {num(x)} Å
              </option>
            ))}
          </select>
        </label>
        <label
          className="check poly-3d-check"
          title={t(
            'Die abweichenden Reste zusätzlich als Stäbchen zeigen (mit Seitenketten)',
            'Also show the different residues as sticks (with side chains)',
          )}
        >
          <input type="checkbox" checked={sticks} onChange={e => setSticks(e.target.checked)} />
          {t('Stäbchen der Abweichungen', 'Sticks of the differences')}
        </label>
        <span className="poly-3d-actions">
          <button onClick={p.onClose}>{t('Vergleich beenden', 'End comparison')}</button>
        </span>
      </div>
      <div className="poly-legend">
        {p.layout === 'overlay' ? (
          <>
            <span>
              <i style={{ background: A_COLOUR }} />
              {structureLabel(p.a)}
            </span>
            <span>
              <i style={{ background: B_COLOUR }} />
              {structureLabel(p.b)} {t('(aufgelegt)', '(superposed)')}
            </span>
          </>
        ) : (
          <span>
            <i style={{ background: SAME }} />
            {t('übereinstimmend', 'matching')}
          </span>
        )}
        <span>
          <i style={{ background: DIFFERENT_A }} />
          {t('abweichend in ', 'different in ')}
          {structureLabel(p.a)}
        </span>
        <span>
          <i style={{ background: DIFFERENT_B }} />
          {t('abweichend in ', 'different in ')}
          {structureLabel(p.b)}
        </span>
        <small>
          {t(
            `(mehr als ${num(limit)} Å verschoben oder ohne Partner)`,
            `(moved more than ${num(limit)} Å or without partner)`,
          )}
        </small>
      </div>
      {p.layout === 'overlay' ? (
        <Viewer3D viewerRef={lone} sceneKey={sceneKey} scene={overlay} styleKey={styleKey} restyle={overlayStyle} />
      ) : (
        <div className="poly-compare-pair">
          <div>
            <small style={{ color: A_COLOUR }}>{structureLabel(p.a)}</small>
            <Viewer3D
              viewerRef={one}
              sceneKey={sceneKey}
              scene={single(p.textA, p.a, false)}
              styleKey={styleKey}
              restyle={singleStyle(chainA, diffA, DIFFERENT_A)}
              onScene={link}
            />
          </div>
          <div>
            <small style={{ color: B_COLOUR }}>{structureLabel(p.b)}</small>
            <Viewer3D
              viewerRef={two}
              sceneKey={sceneKey}
              scene={single(p.textB, p.b, true)}
              styleKey={styleKey}
              restyle={singleStyle(chainB, diffB, DIFFERENT_B)}
              onScene={link}
            />
          </div>
        </div>
      )}
      <small className="poly-3d-note">
        {t(
          `RMSD ${num(cmp.rmsd, 2)} Å über ${cmp.pairs.length} zugeordnete Reste (Cα bzw. C1′), ${Math.round(cmp.identity * 100)} ` +
            `% davon gleich, ${Math.round(Math.min(1, cmp.coverage) * 100)} % von ${structureLabel(p.a)} zugeordnet. `,
          `RMSD ${num(cmp.rmsd, 2)} Å over ${cmp.pairs.length} paired residues (Cα or C1′), ${Math.round(cmp.identity * 100)} ` +
            `% of them identical, ${Math.round(Math.min(1, cmp.coverage) * 100)} % of ${structureLabel(p.a)} paired. `,
        )}
        {cmp.identity < 0.95
          ? t(
              'Die Sequenzen unterscheiden sich: Zugeordnet wird über ein Sequenz-Alignment. ',
              'The sequences differ: residues are paired by a sequence alignment. ',
            )
          : ''}
        {t('Abweichend in ', 'Different in ')}
        {structureLabel(p.a)}:{' '}
        {differentA.length ? differentA.slice(0, 24).join(', ') + (differentA.length > 24 ? ' …' : '') : '–'}
        {' · '}
        {structureLabel(p.b)}:{' '}
        {differentB.length ? differentB.slice(0, 24).join(', ') + (differentB.length > 24 ? ' …' : '') : '–'}
        {t(
          ' (Restnummern der Dateien). Überlagert nach der kleinsten quadratischen Abweichung (Kabsch), ein ' +
            'zweiter Durchgang nur mit Resten unter 4 Å, damit eine bewegliche Schleife nicht alles verkippt.',
          ' (residue numbers of the files). Superposed by least squares (Kabsch), a second pass with residues closer than 4 Å only, so that a mobile loop does not tilt the whole fit.',
        )}
      </small>
    </div>
  );
}
