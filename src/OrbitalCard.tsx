import React from 'react';
import { label as ui } from './app-language';
import { degenerateWith, type LevelMark } from './OrbitalLadder';
import { pairTitle } from './ElectronPairs';
import './vendor/orbital-ui.js';
import { eV as ev } from './number-format';

// The orbital shown, in words (src/ThreeD.tsx, Orbitals tab, top of the side bar): its name, type (σ, π, n, π*, σ*
// from chemistry/orbital_atoms.py), energy, occupation and effect as a whole; its degenerate partners; and, with
// atoms chosen in the model, its share on them and its effect at a chosen bond. Type and local effect can differ –
// butadiene's HOMO is a bonding π orbital that is antibonding between C2 and C3 – and the card says so.
// Before 5.6.3 three boxes described the orbital shown (the atom card, the degeneracy note, "Angezeigtes Orbital").

const U = () => (window as any).StudioOrbitalUI;
const TYPE: Record<string, string> = {
  σ: 'σ-Orbital',
  π: 'π-Orbital',
  'σ*': 'σ*-Orbital',
  'π*': 'π*-Orbital',
  n: 'Freies Elektronenpaar (n)',
};
// Keyed by the analysis' effect names (chemistry/orbital_atoms.py), shown in the interface language.
const OVERALL = (effect: string): string | undefined =>
  ({
    bindend: ui('insgesamt bindend', 'bonding overall'),
    antibindend: ui('insgesamt antibindend', 'antibonding overall'),
    nichtbindend: ui('insgesamt nichtbindend', 'nonbonding overall'),
    diffus: ui(
      'diffus: ein kaum gebundenes Elektron, kein Valenzorbital',
      'diffuse: a barely bound electron, not a valence orbital',
    ),
    Kern: ui('inneres Orbital (Kernschale)', 'inner orbital (core shell)'),
  })[effect];
const LOCAL = (effect: string): string | undefined =>
  ({
    bindend: ui(
      'bindend – die Phasen stimmen zwischen den beiden Atomen überein.',
      'bonding – the phases agree between the two atoms.',
    ),
    antibindend: ui(
      'antibindend – zwischen den beiden Atomen liegt ein Knoten.',
      'antibonding – there is a node between the two atoms.',
    ),
    nichtbindend: ui(
      'nichtbindend – das Orbital überlappt zwischen den beiden Atomen kaum.',
      'nonbonding – the orbital barely overlaps between the two atoms.',
    ),
    diffus: ui('nicht bewertet (diffuses Orbital).', 'not assessed (diffuse orbital).'),
  })[effect];

/** The bond between the two chosen atoms, when they are bonded and the calculation analysed it. */
export function chosenBond(manifest: any, selection: number[]) {
  if (selection.length !== 2) return null;
  return (manifest?.bondOrbitals || []).find((b: any) => selection.includes(b.a) && selection.includes(b.b)) || null;
}

/** Per orbital: its share on the chosen atoms and, for a chosen bond, its effect there; null without a selection or
 *  without the analysis (a calculation from before 5.6.3). */
export function atomMarks(manifest: any, selection: number[]): Map<number, LevelMark> | null {
  const rows = manifest?.orbitals || [];
  if (!selection.length || !rows[0]?.atomShares || rows[0].effect == null) return null;
  const marks = new Map<number, LevelMark>();
  for (const r of rows)
    marks.set(r.index, { share: r.core ? 0 : selection.reduce((v, a) => v + (r.atomShares[a] || 0), 0) });
  for (const r of chosenBond(manifest, selection)?.rows || [])
    marks.set(r.index, { ...marks.get(r.index)!, effect: r.effect });
  return marks;
}

/** The chosen atoms as text: "C 1 – O 2" for a bond, else "C 1, O 2". */
export function chosenText(manifest: any, selection: number[], atomName: (i: number) => string) {
  const bond = chosenBond(manifest, selection);
  return bond ? atomName(bond.a) + ' – ' + atomName(bond.b) : selection.map(atomName).join(', ');
}

export function OrbitalCard({
  manifest,
  orbitals,
  current,
  selection,
  atomName,
  busy,
  onRecalculate,
  pairWanted,
  onPair,
  pair,
  onShowOrbital,
}: {
  manifest: any;
  /** The orbital rows, localized ones with their display label. */
  orbitals: any[];
  current: number;
  selection: number[];
  atomName: (i: number) => string;
  busy: boolean;
  onRecalculate: () => void;
  /** The degenerate orbitals shown as one density, and the switch for it. */
  pairWanted: boolean;
  onPair: (on: boolean) => void;
  /** The electron pair shown instead of a molecular orbital (a localized orbital with `pair`), or null. */
  pair?: any;
  /** Shows canonical orbital i (from a pair's list of the MOs it lies in). */
  onShowOrbital: (i: number) => void;
}) {
  const localized = manifest.orbitalSet === 'localized',
    homo = manifest.homo ?? -1,
    row = orbitals[current];
  if (pair) return <PairCard row={pair} homo={homo} atomName={atomName} busy={busy} onShowOrbital={onShowOrbital} />;
  if (!row) return null;
  const group = localized ? [current] : degenerateWith(orbitals, current),
    partners = group.filter(i => i !== current),
    analysed = row.effect != null,
    marks = atomMarks(manifest, selection),
    bond = chosenBond(manifest, selection),
    chosen = chosenText(manifest, selection, atomName),
    mark = marks?.get(current),
    local = mark?.effect,
    // The orbital as a whole and at this bond pull different ways (butadiene's HOMO at C2–C3).
    differs =
      !!local &&
      ((row.effect === 'bindend' && local === 'antibindend') || (row.effect === 'antibindend' && local === 'bindend'));
  return (
    <section className="orbital-card" aria-label={ui('Angezeigtes Orbital', 'Displayed orbital')} aria-live="polite">
      <span className="eyebrow">{ui('Angezeigtes Orbital', 'Displayed orbital')}</span>
      <h3>
        {localized ? row.displayLabel : U().label(current, homo)}
        {row.name ? <span className="type"> · {row.name}</span> : null}
      </h3>
      <p className="facts">
        {localized ? 'LO' : 'MO'} {current + 1} / {orbitals.length}
        {row.energyEV != null && <> · {ev(row.energyEV)}</>} ·{' '}
        {row.occupancy ? ui('besetzt (2 e⁻)', 'occupied (2 e⁻)') : ui('leer', 'empty')}
      </p>
      {analysed && (
        <p className="overall">
          {[TYPE[row.name], OVERALL(row.effect)].filter(Boolean).join(', ') || ui('ohne Einordnung', 'not classified')}
        </p>
      )}
      {partners.length > 0 && (
        <div className="degenerate">
          <p>
            {ui('Entartet mit ', 'Degenerate with ')}
            {partners.map(i => U().label(i, homo)).join(', ')}
            {ui(': gleiche Energie, einzeln wirkt jedes Orbital unsymmetrisch.', ': same energy, each lopsided alone.')}
          </p>
          <label className="check">
            <input type="checkbox" checked={pairWanted} disabled={busy} onChange={e => onPair(e.target.checked)} />
            {ui('Gemeinsame Dichte zeigen', 'Show their joint density')}
          </label>
        </div>
      )}
      {selection.length > 0 &&
        (!marks ? (
          <div className="selection">
            <p className="hint">
              {ui(
                'Diese Rechnung stammt aus einer älteren Version und enthält die Atomanalyse noch nicht.',
                'This calculation is from an older version without the atom analysis.',
              )}
            </p>
            <button disabled={busy} onClick={onRecalculate}>
              {ui('Atomanalyse ergänzen', 'Add atom analysis')}
            </button>
          </div>
        ) : (
          <div className="selection">
            <b>{chosen}</b>
            <dl>
              <dt>{ui('Anteil', 'Share')}</dt>
              <dd>
                <span className="share-bar" aria-hidden>
                  <i style={{ width: Math.min(100, (mark?.share ?? 0) * 100) + '%' }} />
                </span>
                {Math.round((mark?.share ?? 0) * 100)} %
              </dd>
              {bond && (
                <>
                  <dt>{ui('Bindung', 'Bond')}</dt>
                  <dd className={'bond-effect ' + (local || '')}>
                    {local ? LOCAL(local) : ui('kaum beteiligt.', 'hardly involved.')}
                  </dd>
                </>
              )}
            </dl>
            {differs && (
              <p className="hint">
                {row.effect === 'bindend'
                  ? ui(
                      'Insgesamt bindend, hier aber antibindend: Die bindenden Anteile an anderen Bindungen überwiegen.',
                      'Bonding overall but antibonding here: the bonding parts at other bonds outweigh it.',
                    )
                  : ui(
                      'Insgesamt antibindend, hier aber bindend: Die antibindenden Anteile an anderen Bindungen ' +
                        'überwiegen.',
                      'Antibonding overall but bonding here: the antibonding parts at other bonds outweigh it.',
                    )}
              </p>
            )}
            {selection.length === 1 && (
              <small>
                {ui(
                  'Strg+Klick auf ein Nachbaratom zeigt die Wirkung auf diese Bindung.',
                  'Ctrl+click a neighbouring atom to see the effect on that bond.',
                )}
              </small>
            )}
            {selection.length === 2 && !bond && (
              <small>{ui('Nicht direkt verbunden: nur der gemeinsame Anteil.', 'Not bonded: shares only.')}</small>
            )}
          </div>
        ))}
      {!selection.length && (
        <small className="tip">
          {ui(
            'Tipp: Ein Atom im 3D-Bild anklicken – neben dem Bild erscheinen dann seine Elektronenpaare (freie ' +
              'Paare und Bindungen). Unter „Molekülorbitale“ zeigt Strg+Klick auf ein Nachbaratom, wo ein Orbital an ' +
              'der Bindung bindet (grün) oder antibindet (rot). Ein erneuter Klick wählt ein Atom ab.',
            'Tip: click an atom in the 3D picture to see its electron pairs beside it. Under "Molecular orbitals", ' +
              'Ctrl+click a neighbour to see where an orbital bonds (green) or antibonds (red). Click again to deselect.',
          )}
        </small>
      )}
    </section>
  );
}

/** An electron pair (a localized orbital, src/ElectronPairs.tsx) in words, and the molecular orbitals it lies in. */
function PairCard({
  row,
  homo,
  atomName,
  busy,
  onShowOrbital,
}: {
  row: any;
  homo: number;
  atomName: (i: number) => string;
  busy: boolean;
  onShowOrbital: (i: number) => void;
}) {
  const pair = row.pair;
  return (
    <section
      className="orbital-card"
      aria-label={ui('Angezeigtes Elektronenpaar', 'Displayed electron pair')}
      aria-live="polite"
    >
      <span className="eyebrow">{ui('Angezeigtes Elektronenpaar', 'Displayed electron pair')}</span>
      <h3>{pairTitle(pair, atomName)}</h3>
      <p className="facts">
        {ui('Lokalisiertes Orbital', 'Localised orbital')} · {ui('Mittelwert ', 'mean ')}
        {ev(pair.fockEV)} · {ui('besetzt (2 e⁻)', 'occupied (2 e⁻)')}
      </p>
      <p className="overall">
        {pair.kind === 'n'
          ? ui(
              'Nichtbindend: Das Paar gehört allein zu diesem Atom.',
              'Nonbonding: the pair belongs to this atom alone.',
            )
          : ui('Bindend: Das Paar hält die beiden Atome zusammen.', 'Bonding: the pair holds the two atoms together.')}
      </p>
      <div className="selection">
        <b>{ui('Steckt in den Molekülorbitalen', 'Lies in the molecular orbitals')}</b>
        <div className="pair-orbitals">
          {pair.canonical.map((c: any) => {
            const shown =
              c.indices.length > 1 && c.indices[c.indices.length - 1] <= homo
                ? c.indices[c.indices.length - 1]
                : c.indices[0];
            return (
              <button key={c.indices[0]} disabled={busy} onClick={() => onShowOrbital(shown)}>
                {c.indices
                  .slice()
                  .reverse()
                  .map((i: number) => (window as any).StudioOrbitalUI.label(i, homo))
                  .join(' / ')}{' '}
                <span>{Math.round(c.weight * 100)} %</span>
              </button>
            );
          })}
        </div>
        <small>
          {ui(
            'Im MO-Bild ist ein Elektronenpaar über mehrere Molekülorbitale verteilt; das lokalisierte Orbital ' +
              '(Pipek–Mezey) fasst es an einem Atom oder einer Bindung zusammen. Seine Energie ist der Mittelwert ' +
              'der Energien dieser Molekülorbitale, gewichtet mit den Anteilen.',
            'In the MO picture an electron pair is spread over several molecular orbitals; the localised orbital ' +
              '(Pipek–Mezey) gathers it at one atom or bond. Its energy is the mean of those orbitals’ energies, ' +
              'weighted by the shares.',
          )}
        </small>
      </div>
    </section>
  );
}
