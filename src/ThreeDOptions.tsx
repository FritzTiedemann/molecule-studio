// Option blocks of the 3D panel (src/ThreeD.tsx): model representation, calculation quality and the advanced orbital
// settings. They only show values and report changes; the panel keeps the state and runs the calculations.
import { label as ui } from './app-language';
import { Action, Field } from './App';
import { formatNumber } from './number-format';

/** Model representation and transparency (every tab). */
export function ModelOptions(p: {
  tab: string;
  representation: string;
  onRepresentation: (value: string) => void;
  opacity: number;
  onOpacity: (value: number) => void;
}) {
  return (
    <>
      <Field label={ui('Modelldarstellung', 'Model representation')}>
        <select value={p.representation} onChange={e => p.onRepresentation(e.target.value)}>
          <option value="ballstick">{ui('Kugel-Stab', 'Ball and stick')}</option>
          <option value="sticks">{ui('Stäbe', 'Sticks')}</option>
          <option value="spacefill">{ui('Kalotten', 'Space filling')}</option>
        </select>
      </Field>
      <label className="check">
        <input type="checkbox" checked={p.opacity > 0} onChange={e => p.onOpacity(e.target.checked ? 1 : 0)} />
        {ui('Molekülmodell anzeigen', 'Show molecular model')}
      </label>
      {p.tab !== 'model' && p.representation === 'spacefill' && p.opacity > 0.65 && (
        <div className="model-occlusion">
          <p>
            {ui(
              'Kalotten können die Elektronenfläche verdecken.',
              'Space-filling spheres can hide the electron surface.',
            )}
          </p>
          <button onClick={() => p.onOpacity(0)}>
            {ui('Elektronenfläche freistellen', 'Show only electron surface')}
          </button>
        </div>
      )}
      {p.opacity === 0 && (
        <div className="model-occlusion">
          <p>{ui('Molekülmodell ausgeblendet.', 'Molecular model hidden.')}</p>
          <button onClick={() => p.onOpacity(1)}>
            {ui('Molekülmodell wieder zeigen', 'Show molecular model again')}
          </button>
        </div>
      )}
      <details className="model-transparency">
        <summary>{ui('Modelltransparenz', 'Model transparency')}</summary>
        <Field label={ui('Modelldeckkraft · ', 'Model opacity · ') + Math.round(p.opacity * 100) + ' %'}>
          <input
            aria-label={ui('Modelldeckkraft', 'Model opacity')}
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={p.opacity}
            onChange={e => p.onOpacity(Number(e.target.value))}
          />
        </Field>
      </details>
    </>
  );
}

/** Basis set and recalculation (orbitals and surface potential). */
export function QualityOptions(p: {
  tab: string;
  basis: string;
  onBasis: (value: string) => void;
  busy: boolean;
  canCalculate: boolean;
  onRecalculate: () => void;
  basisNote?: string;
}) {
  if (p.tab === 'model') return null;
  return (
    <details className="orbital-quality">
      <summary>
        {ui('Rechenqualität ·', 'Calculation quality ·')}{' '}
        {p.basis === 'auto' ? ui('automatisch', 'automatic') : p.basis}
      </summary>
      <Field label={ui('Basis', 'Basis set')}>
        <select
          aria-label={ui('Quantenchemie-Basis', 'Quantum chemistry basis set')}
          value={p.basis}
          disabled={p.busy}
          onChange={e => p.onBasis(e.target.value)}
        >
          <option value="auto">
            {ui('Automatisch · passend zu Elementen und Ladung', 'Automatic · suited to elements and charge')}
          </option>
          <option value="sto-3g">{ui('STO-3G · schnelle Anschauung', 'STO-3G · quick illustration')}</option>
          <option value="6-31g(d)">{ui('6-31G(d) · größere Basis', '6-31G(d) · larger basis')}</option>
          <option value="6-31+g(d)">
            6-31+G(d) · {ui('kompakte Basis mit diffusen Funktionen', 'compact diffuse basis')}
          </option>
          <option value="def2-svp">{ui('def2-SVP · auch schwere Elemente', 'def2-SVP · heavy elements too')}</option>
          <option value="def2-svpd">
            {ui('def2-SVPD · diffuse Funktionen, z. B. Anionen', 'def2-SVPD · diffuse functions, e.g. anions')}
          </option>
        </select>
      </Field>
      <p className="hint">
        {ui(
          'Automatisch: Orbitale mit 6-31G(d), bei großen Molekülen STO-3G; Oberflächenpotential mit STO-3G, für Anionen def2-SVPD; schwere Elemente def2-SVP.',
          'Automatic: orbitals in 6-31G(d), STO-3G for large molecules; surface potential in STO-3G, def2-SVPD for anions; heavy elements def2-SVP.',
        )}
      </p>
      <button disabled={p.busy || !p.canCalculate} onClick={p.onRecalculate}>
        {ui('Neu berechnen', 'Recalculate')}
      </button>
      {p.basisNote && <p className="hint">{p.basisNote}</p>}
    </details>
  );
}

/** Orbital opacity, surface on/off, numerical details and clearing the orbital data. */
export function OrbitalAdvanced(p: {
  manifest: any;
  gridIntegral?: number;
  opacity: number;
  onOpacity: (value: number) => void;
  showSurface: boolean;
  onShowSurface: (on: boolean) => void;
  busy: boolean;
  onClear: () => void;
}) {
  const m = p.manifest;
  return (
    <details className="orbital-advanced">
      <summary>{ui('Erweitert', 'Advanced')}</summary>
      <Field label={ui('Deckkraft · ', 'Opacity · ') + Math.round(p.opacity * 100) + ' %'}>
        <input
          aria-label={ui('Deckkraft des Orbitals', 'Orbital opacity')}
          type="range"
          min={0.15}
          max={1}
          step={0.05}
          value={p.opacity}
          onChange={e => p.onOpacity(Number(e.target.value))}
        />
      </Field>
      <label className="check">
        <input type="checkbox" checked={p.showSurface} onChange={e => p.onShowSurface(e.target.checked)} />
        {ui('Orbitalfläche zeigen', 'Show orbital surface')}
      </label>
      <details>
        <summary>{ui('Numerische Rechendetails', 'Numerical details')}</summary>
        <p className="hint">
          {ui('SCF konvergiert', 'SCF converged')} · {m.electrons} {ui('Elektronen', 'electrons')}
          <br />
          {ui('Gesamtenergie', 'Total energy')}: {m.totalEnergyHartree.toFixed(9)} Hartree
          <br />
          {ui('Normierungsfehler', 'Normalisation error')}: {m.orthonormalityError.toExponential(2)}
          <br />
          {ui('Gitterintegral', 'Grid integral')} ∫|ψ|²dV: {p.gridIntegral?.toFixed(4)}
        </p>
        <p className="hint">
          {ui(
            'Die Phase hat ein beliebiges globales Vorzeichen. Prozentflächen gelten für das endliche Rechengitter; Volumenwolken sind eine anschauliche Darstellung.',
            'The phase has an arbitrary global sign. Percentage surfaces apply to the finite calculation grid; volume clouds are an illustrative display.',
          )}
        </p>
      </details>
      <button disabled={p.busy} onClick={p.onClear}>
        {ui('Orbitaldaten löschen', 'Clear orbital data')}
      </button>
    </details>
  );
}

/** Settings and legend of a calculated surface potential. */
export function PotentialOptions(p: {
  potential: any;
  stats: any;
  palettes: { id: string; name: string; en?: string }[];
  paletteId: string;
  onPalette: (id: string) => void;
  scale: string;
  onScale: (value: string) => void;
  gradientCss: string;
  limits: [number, number];
  zeroAtWhite: boolean;
  visible: boolean;
  onVisible: (on: boolean) => void;
  opacity: number;
  onOpacity: (value: number) => void;
  level: number;
  onLevel: (value: number) => void;
  range: number;
  onRange: (value: number) => void;
  busy: boolean;
  onRecalculate: () => void;
  onClear: () => void;
}) {
  const pot = p.potential,
    [low, high] = p.limits,
    value = (v: number) => formatNumber(v, { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
    palette = p.palettes.find(c => c.id === p.paletteId) || p.palettes[0];
  return (
    <>
      <span className="tag">{ui('Potential berechnet · SCF konvergiert', 'Potential calculated · SCF converged')}</span>
      {!pot.surfaceStatistics && (
        <p className="hint">
          {ui(
            'Für eine an diese Oberfläche angepasste Skala bitte das gespeicherte Potential unter „Rechenergebnis“ neu berechnen.',
            'For a scale adapted to this surface, please recalculate the saved potential under “Calculation result”.',
          )}
        </p>
      )}
      <Field label={ui('Farbpalette', 'Colour palette')}>
        <select value={p.paletteId} onChange={e => p.onPalette(e.target.value)}>
          {p.palettes.map(c => (
            <option key={c.id} value={c.id}>
              {ui(c.name, c.en || c.name)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={ui('Potentialskala', 'Potential scale')}>
        <select value={p.scale} onChange={e => p.onScale(e.target.value)}>
          <option value="surface">{ui('Kontrast dieser Oberfläche', 'Contrast for this surface')}</option>
          <option value="fixed">
            {ui('Fester Bereich · Moleküle vergleichen', 'Fixed scale · compare molecules')}
          </option>
        </select>
      </Field>
      <div
        className="potential-legend"
        aria-label={ui('Potentialskala ', 'Potential scale ') + ui(palette.name, palette.en || palette.name)}
        style={{ background: p.gradientCss }}
      >
        <span>{value(low)}</span>
        <span
          style={{
            left: Math.max(17, Math.min(83, p.zeroAtWhite ? (-low / (high - low)) * 100 : 50)) + '%',
          }}
        >
          {value(p.zeroAtWhite ? 0 : (low + high) / 2)}
        </span>
        <span>{value(high)}</span>
      </div>
      <p className="legend-caption">{ui('niedriger ← Hartree/e → höher', 'lower ← Hartree/e → higher')}</p>
      <p className="hint">
        {ui('Gesamtladung: ', 'Total charge: ')}
        {pot.charge > 0 ? '+' : ''}
        {pot.charge} e.
        {p.stats?.minimum > 0
          ? ui(' Das erfasste Potential ist überall positiv.', ' The sampled potential is positive across the surface.')
          : p.stats?.maximum < 0
            ? ui(
                ' Das erfasste Potential ist überall negativ.',
                ' The sampled potential is negative across the surface.',
              )
            : ''}
        {p.stats?.nearlyUniform
          ? ui(
              ' Die Rechnung ergibt nur geringe Unterschiede auf dieser Fläche.',
              ' The calculation shows only small differences on this surface.',
            )
          : ''}
      </p>
      <label className="check">
        <input type="checkbox" checked={p.visible} onChange={e => p.onVisible(e.target.checked)} />
        {ui('Potentialfläche zeigen', 'Show potential surface')}
      </label>
      <Field label={ui('Deckkraft · ', 'Opacity · ') + Math.round(p.opacity * 100) + ' %'}>
        <input
          aria-label={ui('Deckkraft der Potentialwolke', 'Opacity of the potential cloud')}
          type="range"
          min={0.15}
          max={1}
          step={0.05}
          value={p.opacity}
          onChange={e => p.onOpacity(Number(e.target.value))}
        />
      </Field>
      <details>
        <summary>{ui('Fläche und Skalenbereich', 'Surface and scale range')}</summary>
        <Field label={ui('Größe der Dichtewolke', 'Size of the density cloud')}>
          <input
            aria-label={ui('Dichtefläche', 'Density surface')}
            type="range"
            min={0.002}
            max={0.008}
            step={0.0005}
            value={p.level}
            onChange={e => p.onLevel(Number(e.target.value))}
          />
        </Field>
        <p className="hint">
          {ui('Dichtefläche: ', 'Density surface: ')}
          {formatNumber(p.level)} e/bohr³
        </p>
        <Field label={ui('Farbskala ± Hartree/e', 'Colour scale ± Hartree/e')}>
          <input
            type="number"
            min={0.005}
            max={1}
            step={0.005}
            value={p.range}
            onChange={e => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) p.onRange(Math.min(1, Math.max(0.005, n)));
            }}
          />
        </Field>
      </details>
      <details>
        <summary>{ui('Rechenergebnis', 'Calculation result')}</summary>
        <p className="hint">
          {ui('Explizit berechnete Elektronen: ', 'Explicitly calculated electrons: ')}
          {formatNumber(pot.integratedElectrons, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} /{' '}
          {pot.electrons}
          {pot.coreElectrons > 0
            ? ' · ' +
              pot.coreElectrons +
              ui(' innere Elektronen im Kernpotential', ' inner electrons in the core potential')
            : ''}
          <br />
          {ui('Anzeigegitter: ', 'Display grid: ')}
          {pot.gridPoints != null ? formatNumber(pot.gridPoints) : ''} {ui('Punkte', 'points')} ·{' '}
          {pot.gridSpacingBohr != null
            ? formatNumber(pot.gridSpacingBohr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : ''}{' '}
          Bohr
        </p>
        <p className="hint">{pot.note}</p>
        <Action disabled={p.busy} onClick={p.onRecalculate}>
          {ui('Potential neu berechnen', 'Recalculate potential')}
        </Action>
        <button disabled={p.busy} onClick={p.onClear}>
          {ui('Potentialdaten löschen', 'Clear potential data')}
        </button>
      </details>
    </>
  );
}
