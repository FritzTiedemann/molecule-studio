// The “Analyse” view of the polymer editor: plots and tables computed from the sequence (analysis.ts). A click on a
// plot or a row selects that place in the chain. Plain SVG in the program's colours; each block names its method.
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { label as t } from '../app-language';
import {
  ENZYMES,
  gcProfile,
  hydrophobicStretches,
  hydropathy,
  openReadingFrames,
  proteinIndices,
  restrictionSites,
} from './analysis';
import { aminoInk, BASE_INK } from './SequenceView';
import type { Strand } from './model';

const num = (x: number, d = 2) =>
  x.toLocaleString(t('de-DE', 'en-US'), { maximumFractionDigits: d, minimumFractionDigits: d });

/** A line plot: x from 0 to n−1, the y range given; a click reports the x under the mouse. */
function LinePlot(p: {
  width: number;
  values: (number | null)[];
  offset?: number;
  n: number;
  y: [number, number];
  yLabel: string;
  xLabel: string;
  lines?: { at: number; text: string; colour: string }[];
  bands?: [number, number][];
  colour: string;
  onPick?: (x: number) => void;
  format?: (y: number) => string;
  xTicks?: number[];
  xFormat?: (x: number) => string;
}) {
  const W = Math.max(320, p.width),
    H = 210,
    L = 48,
    R = 14,
    T = 12,
    B = 34;
  const x = (i: number) => L + ((W - L - R) * i) / Math.max(1, p.n - 1);
  const y = (v: number) => T + ((H - T - B) * (p.y[1] - v)) / (p.y[1] - p.y[0]);
  let path = '',
    pen = false;
  p.values.forEach((v, k) => {
    const i = k + (p.offset ?? 0);
    if (v === null) {
      pen = false;
      return;
    }
    path += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
    pen = true;
  });
  const ticks = 5,
    fmt = p.format ?? ((v: number) => num(v, 1));
  const xTicks = p.xTicks ?? Array.from({ length: 6 }, (_, k) => Math.round(((p.n - 1) * k) / 5));
  return (
    <svg
      width={W}
      height={H}
      className="poly-plot"
      role="img"
      aria-label={p.yLabel}
      onClick={e => {
        if (!p.onPick) return;
        const r = (e.currentTarget as SVGElement).getBoundingClientRect();
        const i = Math.round(((e.clientX - r.left - L) / (W - L - R)) * (p.n - 1));
        if (i >= 0 && i < p.n) p.onPick(i);
      }}
    >
      {p.bands?.map(([a, b], k) => (
        <rect key={k} x={x(a)} y={T} width={Math.max(2, x(b) - x(a))} height={H - T - B} fill="#ffe8cc" />
      ))}
      {Array.from({ length: ticks + 1 }, (_, k) => {
        const v = p.y[0] + ((p.y[1] - p.y[0]) * k) / ticks;
        return (
          <g key={k}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e3e8ee" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="10.5" fill="#66788a">
              {fmt(v)}
            </text>
          </g>
        );
      })}
      {xTicks.map(i => (
        <text key={i} x={x(i)} y={H - B + 15} textAnchor="middle" fontSize="10.5" fill="#66788a">
          {p.xFormat ? p.xFormat(i) : i + 1}
        </text>
      ))}
      {p.lines?.map(l => (
        <g key={l.text}>
          <line x1={L} x2={W - R} y1={y(l.at)} y2={y(l.at)} stroke={l.colour} strokeDasharray="4 3" />
          <text x={W - R - 2} y={y(l.at) - 3} textAnchor="end" fontSize="10.5" fill={l.colour}>
            {l.text}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke={p.colour} strokeWidth="1.8" />
      <text x={L} y={H - 4} fontSize="11" fill="#66788a">
        {p.xLabel}
      </text>
      <text x={12} y={T + 2} fontSize="11" fill="#66788a" transform={`rotate(-90 12 ${T + 2})`} textAnchor="end">
        {p.yLabel}
      </text>
    </svg>
  );
}

export function AnalysisView({
  strand: s,
  onSelect,
  onTranslate,
}: {
  strand: Strand;
  onSelect: (from: number, to: number) => void;
  onTranslate: (protein: string, name: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth - 40);
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const [window_, setWindow] = useState(9);
  const [minOrf, setMinOrf] = useState(30);
  const protein = s.kind === 'peptide';
  const profile = useMemo(() => (protein ? hydropathy(s.codes, window_) : []), [s.codes, window_, protein]);
  const indices = useMemo(() => (protein ? proteinIndices(s) : null), [s, protein]);
  const stretches = useMemo(
    () => (protein && window_ >= 17 ? hydrophobicStretches(profile, 1.6, 1) : []),
    [profile, protein, window_],
  );
  const gcWindow = Math.max(5, Math.min(100, Math.round(s.codes.length / 20)));
  const gc = useMemo(() => (!protein ? gcProfile(s.codes, gcWindow) : []), [s.codes, protein, gcWindow]);
  const orfs = useMemo(() => (!protein ? openReadingFrames(s, minOrf) : []), [s, protein, minOrf]);
  const sites = useMemo(() => (s.kind === 'dna' ? restrictionSites(s) : null), [s]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of s.codes) m.set(c, (m.get(c) || 0) + 1);
    return m;
  }, [s.codes]);
  if (!s.codes.length)
    return (
      <div className="poly-analysis" ref={box}>
        <p className="hint">
          {t('Für Analysen zuerst eine Sequenz eingeben.', 'Enter a sequence first for analyses.')}
        </p>
      </div>
    );
  const order = protein
    ? 'DEKRHSTNQCGPAVILMFWY'.split('')
    : s.kind === 'dna'
      ? ['A', 'T', 'G', 'C']
      : ['A', 'U', 'G', 'C'];
  const maxCount = Math.max(1, ...order.map(c => counts.get(c) || 0));
  return (
    <div className="poly-analysis" ref={box}>
      {protein && indices && (
        <>
          <section>
            <h3>{t('Kennzahlen', 'Key figures')}</h3>
            <dl className="poly-facts poly-facts-wide">
              <dt>GRAVY</dt>
              <dd>
                {num(indices.gravy, 3)}
                <small>
                  {t(
                    'Mittlere Hydropathie (Kyte–Doolittle); positiv: eher wassermeidend.',
                    'Mean hydropathy (Kyte–Doolittle); positive: rather hydrophobic.',
                  )}
                </small>
              </dd>
              <dt>{t('Aliphatischer Index', 'Aliphatic index')}</dt>
              <dd>
                {num(indices.aliphatic, 1)}
                <small>
                  {t(
                    'Ikai 1980: Ala + 2,9·Val + 3,9·(Ile + Leu) in Mol-%; hoch: oft thermostabil.',
                    'Ikai 1980: Ala + 2.9·Val + 3.9·(Ile + Leu) in mol %; high: often thermostable.',
                  )}
                </small>
              </dd>
              <dt>{t('Aromatenanteil', 'Aromaticity')}</dt>
              <dd>
                {num(indices.aromatic * 100, 1)} %<small>{t('Phe + Trp + Tyr', 'Phe + Trp + Tyr')}</small>
              </dd>
              <dt>{t('Saure / basische Reste', 'Acidic / basic residues')}</dt>
              <dd>
                {indices.acidic} / {indices.basic}
                <small>{t('Asp + Glu / Lys + Arg', 'Asp + Glu / Lys + Arg')}</small>
              </dd>
              <dt>{t('Nettoladung bei pH 7', 'Net charge at pH 7')}</dt>
              <dd>
                {indices.charge7 > 0 ? '+' : ''}
                {num(indices.charge7, 1)}
                <small>
                  {t(
                    'Henderson–Hasselbalch mit den pKs-Werten des Programms',
                    'Henderson–Hasselbalch with the program’s pKa values',
                  )}
                </small>
              </dd>
            </dl>
          </section>
          <section>
            <h3>
              {t('Hydropathie entlang der Kette', 'Hydropathy along the chain')}
              <label className="poly-inline-field">
                {t('Fenster', 'Window')}{' '}
                <select value={window_} onChange={e => setWindow(Number(e.target.value))}>
                  {[5, 7, 9, 11, 13, 15, 19, 21].map(w => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </h3>
            <LinePlot
              width={width}
              n={s.codes.length}
              values={profile}
              y={[-4.5, 4.5]}
              yLabel={t('Hydropathie', 'Hydropathy')}
              xLabel={t('Position', 'Position')}
              colour="#1c7ed6"
              lines={[
                { at: 0, text: '0', colour: '#9aa8b5' },
                ...(window_ >= 17
                  ? [
                      {
                        at: 1.6,
                        text: t('1,6: mögliche Membranhelix', '1.6: possible membrane helix'),
                        colour: '#e8590c',
                      },
                    ]
                  : []),
              ]}
              bands={stretches}
              onPick={i =>
                onSelect(
                  Math.max(0, i - Math.floor(window_ / 2)),
                  Math.min(s.codes.length - 1, i + Math.floor(window_ / 2)),
                )
              }
            />
            <p className="hint">
              {t(
                `Kyte–Doolittle, gleitendes Mittel über ${window_} Reste. ` +
                  'Über 0: wassermeidend (oft im Proteininneren oder in Membranen). ',
                `Kyte–Doolittle, moving average over ${window_} residues. ` +
                  'Above 0: hydrophobic (often inside the protein or in membranes). ',
              )}
              {t(
                'Mit Fenster 19 markiert die Linie bei 1,6 mögliche Membranhelices' +
                  (stretches.length ? ` (hier ${stretches.length})` : '') +
                  '. Klick wählt die Stelle aus.',
                'With window 19 the line at 1.6 marks possible membrane helices' +
                  (stretches.length ? ` (here ${stretches.length})` : '') +
                  '. Click selects the place.',
              )}
            </p>
          </section>
          <section>
            <h3>{t('Nettoladung gegen pH', 'Net charge against pH')}</h3>
            <LinePlot
              width={width}
              n={141}
              values={Array.from({ length: 141 }, (_, k) => indices.charge(k / 10))}
              y={[Math.min(-1, Math.floor(indices.charge(14))), Math.max(1, Math.ceil(indices.charge(0)))]}
              yLabel={t('Ladung', 'Charge')}
              xLabel="pH"
              colour="#7048e8"
              xTicks={[0, 20, 40, 60, 80, 100, 120, 140]}
              xFormat={i => String(i / 10)}
              lines={[{ at: 0, text: 'pI ' + num(indices.pI, 2), colour: '#e8590c' }]}
            />
          </section>
        </>
      )}
      {!protein && (
        <section>
          <h3>{t('GC-Gehalt entlang der Kette', 'GC content along the chain')}</h3>
          <LinePlot
            width={width}
            n={s.codes.length}
            offset={Math.floor(gcWindow / 2)}
            values={gc}
            y={[0, 1]}
            format={v => Math.round(v * 100) + ' %'}
            yLabel="GC"
            xLabel={t('Position', 'Position')}
            colour="#2b8a3e"
            lines={[{ at: 0.5, text: '50 %', colour: '#9aa8b5' }]}
            onPick={i =>
              onSelect(
                Math.max(0, i - Math.floor(gcWindow / 2)),
                Math.min(s.codes.length - 1, i + Math.floor(gcWindow / 2)),
              )
            }
          />
          <p className="hint">
            {t(
              `Anteil G + C in einem Fenster von ${gcWindow} Basen. Klick wählt die Stelle aus.`,
              `Share of G + C in a window of ${gcWindow} bases. Click selects the place.`,
            )}
          </p>
        </section>
      )}
      <section>
        <h3>{t('Zusammensetzung', 'Composition')}</h3>
        <div className="poly-bars">
          {order.map(c => {
            const n = counts.get(c) || 0;
            return (
              <div key={c} className="poly-bar" title={`${c}: ${n}`}>
                <span className="poly-bar-value">{n}</span>
                <span
                  className="poly-bar-fill"
                  style={{
                    height: (n / maxCount) * 90,
                    background: (protein ? aminoInk(c) : BASE_INK[c]) || '#7a8794',
                  }}
                />
                <b>{c}</b>
                <small>{num((n / s.codes.length) * 100, 1)} %</small>
              </div>
            );
          })}
        </div>
        {protein && (
          <p className="hint">
            {t(
              'Farben nach Art der Seitenkette: sauer rot, basisch blau, polar grün, aromatisch violett, Cystein gelbbraun, Gly/Pro grau, sonst unpolar.',
              'Colours by side chain: acidic red, basic blue, polar green, aromatic violet, cysteine ochre, Gly/Pro grey, otherwise non-polar.',
            )}
          </p>
        )}
      </section>
      {!protein && (
        <section>
          <h3>
            {t('Offene Leseraster (ORF)', 'Open reading frames (ORF)')}
            <label className="poly-inline-field">
              {t('mindestens', 'at least')}{' '}
              <select value={minOrf} onChange={e => setMinOrf(Number(e.target.value))}>
                {[10, 30, 50, 100, 200].map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>{' '}
              {t('Aminosäuren', 'amino acids')}
            </label>
          </h3>
          {orfs.length ? (
            <table className="poly-table">
              <thead>
                <tr>
                  <th>{t('Rahmen', 'Frame')}</th>
                  <th>{t('Von – bis', 'From – to')}</th>
                  <th>{t('Länge', 'Length')}</th>
                  <th>{t('Anfang des Proteins', 'Start of the protein')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orfs.slice(0, 40).map(o => (
                  <tr key={o.strand + o.frame + o.from}>
                    <td>
                      {o.strand}
                      {o.frame}
                    </td>
                    <td>
                      <button className="poly-list-pick" onClick={() => onSelect(o.from, o.to)}>
                        {o.from + 1}–{o.to + 1}
                      </button>
                    </td>
                    <td>
                      {o.aminoAcids} {t('AS', 'aa')}
                    </td>
                    <td className="poly-mono">
                      {o.protein.slice(0, 18)}
                      {o.protein.length > 18 ? '…' : ''}
                    </td>
                    <td>
                      <button
                        onClick={() => onTranslate(o.protein, `ORF ${o.strand}${o.frame} ${o.from + 1}–${o.to + 1}`)}
                      >
                        {t('Als Protein', 'As protein')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">
              {t(
                'Kein Leseraster dieser Länge (von ATG bis zum Stoppcodon).',
                'No reading frame of this length (from ATG to a stop codon).',
              )}
            </p>
          )}
          <p className="hint">
            {t(
              `Von ATG bis zum ersten Stoppcodon im Standard-Code${s.kind === 'dna' ? ', in den drei Rahmen beider Stränge (+ dieser Strang, − Gegenstrang)' : ', in den drei Rahmen'}.`,
              `From ATG to the first stop codon in the standard code${s.kind === 'dna' ? ', in the three frames of both strands (+ this strand, − complement)' : ', in the three frames'}.`,
            )}
          </p>
        </section>
      )}
      {sites && (
        <section>
          <h3>{t('Schnittstellen von Restriktionsenzymen', 'Restriction enzyme sites')}</h3>
          {sites.sites.length ? (
            <table className="poly-table">
              <thead>
                <tr>
                  <th>{t('Enzym', 'Enzyme')}</th>
                  <th>{t('Erkennung', 'Site')}</th>
                  <th>{t('Position', 'Position')}</th>
                  <th>{t('Schnitt nach Base', 'Cut after base')}</th>
                </tr>
              </thead>
              <tbody>
                {sites.sites.map(x => (
                  <tr key={x.enzyme + x.at}>
                    <td>{x.enzyme}</td>
                    <td className="poly-mono">{x.site}</td>
                    <td>
                      <button
                        className="poly-list-pick"
                        onClick={() => onSelect(x.at, Math.min(s.codes.length - 1, x.at + x.site.length - 1))}
                      >
                        {x.at + 1}–{x.at + x.site.length}
                      </button>
                    </td>
                    <td>{x.cut}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">
              {t(
                'Keines der gängigen Enzyme schneidet diese Sequenz.',
                'None of the common enzymes cuts this sequence.',
              )}
            </p>
          )}
          <p className="hint">
            {t('Schneiden nicht: ', 'Do not cut: ')}
            {sites.none.join(', ') || '–'}.{' '}
            {t(
              `Geprüft: ${ENZYMES.length} gängige Typ-II-Enzyme.`,
              `Checked: ${ENZYMES.length} common type II enzymes.`,
            )}
          </p>
        </section>
      )}
    </div>
  );
}
