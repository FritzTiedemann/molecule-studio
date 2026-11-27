import { label as ui } from './app-language';
import React, { useEffect, useState, useRef } from 'react';
import { sourceContext, save3DSession } from './tasks';
import { getAnalysis, analysisSource } from './analysis-results';
import { store } from './store';
import { chem, clone, fullSVG, opts, uid, ChemDraw } from './core';
import { Action, Field } from './App';
import { useJob, Busy, PanelProps } from './ToolPanels';
export function ProjectionPanel(p: PanelProps) {
  const manualKind = useRef(false);
  const saved = getAnalysis(analysisSource(), 'projection');
  const [extended, setExtended] = useState(saved?.extended !== false);
  const [ringFlip, setRingFlip] = useState(!!saved?.ringFlip);
  const [kind, setKind] = useState(saved?.kind || 'fischer'),
    [options, setOptions] = useState<any>(null),
    [atom, setAtom] = useState(''),
    [bond, setBond] = useState(''),
    [top, setTop] = useState<any>(''),
    [bottom, setBottom] = useState<any>(''),
    [torsion, setTorsion] = useState(180),
    [reverse, setReverse] = useState(false),
    [geometry, setGeometry] = useState('idealized'),
    [frontReference, setFrontReference] = useState<any>(''),
    [backReference, setBackReference] = useState<any>(''),
    job = useJob(p.onError, false, undefined, 'projection');
  const center = options?.centers.find((c: any) => c.atom === atom),
    baseAxis = options?.bonds.find((b: any) => b.bond === bond),
    axis =
      baseAxis &&
      (reverse ? { ...baseAxis, frontLigands: baseAxis.backLigands, backLigands: baseAxis.frontLigands } : baseAxis);
  useEffect(() => {
    let active = true;
    chem('specialProjection', { graph: clone(store.graph), kind: 'options' })
      .then(value => {
        if (!active) return;
        setOptions(value);
        const c = value.centers.find((c: any) => c.atom === saved?.atom) || value.centers.find((c: any) => c.eligible);
        if (c) {
          setAtom(c.atom);
          setTop(saved?.top ?? c.top);
          setBottom(saved?.bottom ?? c.bottom);
        }
        const b = value.bonds.find((b: any) => b.bond === saved?.bond) || value.bonds[0];
        if (b) {
          setBond(b.bond);
          setFrontReference(b.frontLigands[0]?.index ?? '');
          setBackReference(b.backLigands[0]?.index ?? '');
        }
        if (!saved && !manualKind.current) {
          if (!c && value.ringAvailable) setKind('chair');
          else if (!c && b) setKind('newman');
          else if (!c && value.haworthAvailable) setKind('haworth');
        }
      })
      .catch(p.onError);
    return () => {
      active = false;
    };
  }, []);
  const resultPane = useRef<HTMLDivElement>(null);
  const revealResult = useRef(false);
  useEffect(() => {
    if (job.result && revealResult.current) {
      revealResult.current = false;
      resultPane.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [job.result]);
  const changeLigand = (side: 'above' | 'below', value: number) => {
    if (side === 'above') {
      if (value === bottom) setBottom(top);
      setTop(value);
    } else {
      if (value === top) setTop(bottom);
      setBottom(value);
    }
    job.setResult(null);
  };
  const calculate = async () => {
    revealResult.current = true;
    const graph = clone(store.graph),
      model = geometry === 'conformer' && kind === 'newman' ? await chem('conformer', { graph }) : undefined;
    await job.run('specialProjection', {
      graph,
      kind,
      ringFlip,
      extended,
      atom,
      bond,
      top: top === '' ? undefined : Number(top),
      bottom: bottom === '' ? undefined : Number(bottom),
      torsionDegrees: torsion,
      reverse,
      geometry,
      frontLigand: frontReference === '' ? undefined : Number(frontReference),
      backLigand: backReference === '' ? undefined : Number(backReference),
      model,
    });
  };
  return (
    <>
      <div className="tabs">
        {[
          ['fischer', 'Fischer'],
          ['newman', 'Newman'],
          ['chair', ui('Sessel', 'Chair')],
          ['boat', ui('Boot', 'Boat')],
          ['haworth', 'Haworth'],
        ].map(([id, label]) => (
          <button
            key={id}
            className={kind === id ? 'active' : ''}
            onClick={() => {
              manualKind.current = true;
              setKind(id);
              job.setResult(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={'projection-grid' + (['chair', 'boat'].includes(kind) ? ' ring-projection' : '')}>
        <div className="option-column">
          <div className="source-preview projection-source">
            <svg
              aria-label={ui('Molekül zur Zentrum- oder Achsenwahl', 'Molecule for choosing a centre or axis')}
              viewBox={(() => {
                const b = ChemDraw.bounds(store.graph, opts(store.state.document.settings));
                return [b.x - 24, b.y - 24, b.w + 48, b.h + 48].join(' ');
              })()}
              onClick={e => {
                if (!options) return;
                const svg = e.currentTarget,
                  pt = svg.createSVGPoint();
                pt.x = e.clientX;
                pt.y = e.clientY;
                const hit = ChemDraw.pickGraph(
                  store.graph,
                  pt.matrixTransform(svg.getScreenCTM()!.inverse()),
                  12,
                  opts(store.state.document.settings),
                );
                if (kind === 'fischer' && hit.atom) {
                  const c = options?.centers.find((c: any) => c.atom === hit.atom);
                  if (c?.eligible) {
                    setAtom(c.atom);
                    setTop(c.top);
                    setBottom(c.bottom);
                    job.setResult(null);
                  } else
                    p.onNotice(
                      ui(
                        'Hier ein festgelegtes unterstütztes Stereozentrum wählen.',
                        'Choose a defined, supported stereocentre here.',
                      ),
                    );
                } else if (kind === 'newman' && hit.bond) {
                  const b = options?.bonds.find((b: any) => b.bond === hit.bond);
                  if (b) {
                    setBond(b.bond);
                    setReverse(false);
                    setFrontReference(b.frontLigands[0]?.index ?? '');
                    setBackReference(b.backLigands[0]?.index ?? '');
                    job.setResult(null);
                  } else
                    p.onNotice(
                      ui(
                        'Eine unterstützte C–C-Einfachbindung als Achse wählen.',
                        'Choose a supported C–C single bond as the axis.',
                      ),
                    );
                }
              }}
              dangerouslySetInnerHTML={{
                __html: store.graph
                  ? ChemDraw.graphSVG(store.graph, {
                      ...opts(store.state.document.settings),
                      selectedAtoms: kind === 'fischer' && atom ? [atom] : [],
                      selectedBonds: kind === 'newman' && bond ? [bond] : [],
                    })
                  : '',
              }}
            />
            <small>
              {kind === 'fischer'
                ? ui(
                    'Stereozentrum direkt in der Struktur anklicken.',
                    'Click the stereocentre directly in the structure.',
                  )
                : kind === 'newman'
                  ? ui('Bindung als Betrachtungsachse anklicken.', 'Click a bond as the viewing axis.')
                  : 'Ausgangsstruktur'}
            </small>
          </div>
          {kind === 'fischer' ? (
            <>
              <Field label={ui('Stereozentrum', 'Stereocentre')}>
                <select
                  value={atom}
                  onChange={e => {
                    const c = options?.centers.find((c: any) => c.atom === e.target.value);
                    setAtom(c?.atom || '');
                    setTop(c?.top ?? '');
                    setBottom(c?.bottom ?? '');
                    job.setResult(null);
                  }}
                >
                  <option value="">{ui('Zentrum wählen …', 'Choose centre …')}</option>
                  {options?.centers.map((c: any) => (
                    <option key={c.atom} value={c.atom} disabled={!c.eligible}>
                      {c.eligible ? 'C' + c.locant : 'Atom ' + c.number} · {c.element} · {c.cip}
                      {c.eligible ? '' : ui(' · nicht unterstützt', ' · not supported')}
                    </option>
                  ))}
                </select>
              </Field>
              {center && (
                <>
                  <Field label={ui('Ligand oben', 'Ligand at the top')}>
                    <select value={top} onChange={e => changeLigand('above', Number(e.target.value))}>
                      {center.ligands.map((l: any) => (
                        <option key={l.index} value={l.index}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={ui('Ligand unten', 'Ligand at the bottom')}>
                    <select value={bottom} onChange={e => changeLigand('below', Number(e.target.value))}>
                      {center.ligands.map((l: any) => (
                        <option key={l.index} value={l.index}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={extended}
                  onChange={e => {
                    setExtended(e.target.checked);
                    job.setResult(null);
                  }}
                />
                {ui('Kette und Reste vollständig anzeigen', 'Show full chain and side groups')}
              </label>
              <p className="hint">
                {ui(
                  'Horizontale Bindungen zeigen nach vorn, vertikale nach hinten.',
                  'Horizontal bonds point forward and vertical bonds point back.',
                )}
              </p>
            </>
          ) : kind === 'newman' ? (
            <>
              <Field label={ui('Betrachtete Bindungsachse', 'Bond axis viewed')}>
                <select
                  value={bond}
                  onChange={e => {
                    setBond(e.target.value);
                    const b = options?.bonds.find((b: any) => b.bond === e.target.value);
                    setFrontReference(b?.frontLigands[0]?.index ?? '');
                    setBackReference(b?.backLigands[0]?.index ?? '');
                    job.setResult(null);
                  }}
                >
                  <option value="">{ui('Achse wählen …', 'Choose axis …')}</option>
                  {options?.bonds.map((b: any) => (
                    <option value={b.bond} key={b.bond}>
                      C{b.frontLocant} → C{b.backLocant}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="check">
                <input
                  type="checkbox"
                  checked={reverse}
                  onChange={e => {
                    setReverse(e.target.checked);
                    setFrontReference(backReference);
                    setBackReference(frontReference);
                    job.setResult(null);
                  }}
                />
                Blickrichtung umkehren
              </label>
              <Field label={ui('Winkeldarstellung', 'Angle display')}>
                <select value={geometry} onChange={e => setGeometry(e.target.value)}>
                  <option value="idealized">{ui('Idealisiertes 120°-Schema', 'Idealised 120° scheme')}</option>
                  <option value="conformer">{ui('Tatsächlicher Konformer', 'Actual conformer')}</option>
                </select>
              </Field>
              {geometry === 'idealized' && (
                <Field label={ui('Torsionswinkel in Grad', 'Torsion angle in degrees')}>
                  <input type="number" value={torsion} onChange={e => setTorsion(Number(e.target.value))} />
                </Field>
              )}
              {axis && (
                <>
                  <Field label={ui('Referenzgruppe vorn', 'Front reference group')}>
                    <select value={frontReference} onChange={e => setFrontReference(Number(e.target.value))}>
                      {axis.frontLigands.map((l: any) => (
                        <option key={l.index} value={l.index}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={ui('Referenzgruppe hinten', 'Back reference group')}>
                    <select value={backReference} onChange={e => setBackReference(Number(e.target.value))}>
                      {axis.backLigands.map((l: any) => (
                        <option key={l.index} value={l.index}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
            </>
          ) : kind === 'haworth' ? (
            <p className="hint">
              {ui(
                'Haworth-Projektion für einen einzelnen gesättigten Fünf- oder Sechsring, vor allem Furanosen und Pyranosen: Ring flach, Substituenten oben oder unten, mit D/L und α/β.',
                'Haworth projection for a single saturated five- or six-membered ring, mainly furanoses and pyranoses: flat ring, substituents up or down, with D/L and α/β.',
              )}
            </p>
          ) : (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ringFlip}
                  disabled={kind !== 'chair'}
                  onChange={e => {
                    setRingFlip(e.target.checked);
                    job.setResult(null);
                  }}
                />
                {ui('Ringflip anzeigen', 'Show ring flip')}
              </label>
              <p className="hint">
                {ui(
                  'Eine idealisierte Ringdarstellung für einen einzelnen gesättigten Sechsring aus Kohlenstoff, auch mit O, ' +
                    'N oder S im Ring (z. B. Pyranosen). Keine allgemeine Energievorhersage. Festgelegte Konfigurationen bleiben erhalten.',
                  'An idealised ring view for a single saturated six-membered carbon ring, also with O, N or S in the ring ' +
                    '(e.g. pyranoses). No general energy prediction. Defined configurations are kept.',
                )}
              </p>
            </>
          )}
          <Action
            primary
            disabled={
              job.busy ||
              !options ||
              (kind === 'fischer' && !center?.eligible) ||
              (kind === 'newman' && !axis) ||
              (['chair', 'boat'].includes(kind) && !options?.ringAvailable) ||
              (kind === 'haworth' && !options?.haworthAvailable)
            }
            onClick={() => calculate().catch(p.onError)}
          >
            {ui('Projektion berechnen', 'Calculate projection')}
          </Action>
          <Busy job={job} />
        </div>
        <div className="projection-result" ref={resultPane}>
          {job.result ? (
            <>
              <div
                className="projection-image"
                dangerouslySetInnerHTML={{
                  __html: window.ProjectionDrawing.svg(job.result, {
                    graphOptions: opts(store.state.document.settings),
                  }),
                }}
              />
              <p className="hint">{job.result.note}</p>
              {!!job.result.substituents?.length && (
                <ul className="chair-substituents">
                  {job.result.substituents.map((site: any) => {
                    const atoms = store.graph?.atoms ?? [],
                      ring = atoms.findIndex(a => a.id === site.ringAtom),
                      group = atoms.findIndex(a => a.id === site.atom);
                    return (
                      <li key={site.atom}>
                        {atoms[ring]?.element}
                        {ring + 1} → {atoms[group]?.element}
                        {group + 1} ·{' '}
                        {site.position === 'axial' ? ui('axial', 'axial') : ui('äquatorial', 'equatorial')} ·{' '}
                        {site.face === 'up' ? ui('oben', 'up') : ui('unten', 'down')}
                      </li>
                    );
                  })}
                </ul>
              )}
              {job.result.stereochemistry?.length > 0 && (
                <p>
                  Konfiguration:{' '}
                  {job.result.stereochemistry.map((s: any) => 'C' + s.number + ' (' + s.cip + ')').join(', ')}
                </p>
              )}
              <div className="button-row">
                {job.result.model && (
                  <Action
                    onClick={() => {
                      save3DSession(sourceContext(), {
                        model: job.result.model,
                        manifest: null,
                        surface: null,
                        potential: null,
                        tab: 'model',
                      });
                      p.onNavigate('3d');
                    }}
                  >
                    {ui('Diese Konformation in 3D ansehen', 'View this conformation in 3D')}
                  </Action>
                )}
                {job.result.graph && (
                  <Action
                    primary
                    onClick={() => {
                      store.replaceGraph(job.result.graph, 'Projektion übernehmen', false);
                      p.onClose();
                    }}
                  >
                    {ui('Als Zeichnung übernehmen', 'Use as drawing')}
                  </Action>
                )}
                <Action
                  onClick={async () => {
                    try {
                      const file = await window.studio.export({
                        format: 'svg',
                        name: kind + '-Projektion',
                        svg: window.ProjectionDrawing.svg(job.result, {
                          graphOptions: opts(store.state.document.settings),
                        }),
                      });
                      if (file) p.onNotice('Projektion exportiert.');
                    } catch (e) {
                      p.onError(e);
                    }
                  }}
                >
                  {ui('Als SVG exportieren', 'Export as SVG')}
                </Action>
                <Action
                  onClick={async () => {
                    try {
                      await window.studio.export({
                        format: 'pdf',
                        width: 900,
                        height: 720,
                        name: kind + '-Projektion',
                        svg: window.ProjectionDrawing.svg(job.result, {
                          graphOptions: opts(store.state.document.settings),
                        }),
                      });
                    } catch (e) {
                      p.onError(e);
                    }
                  }}
                >
                  {ui('Als PDF exportieren', 'Export as PDF')}
                </Action>
              </div>
            </>
          ) : (
            <p className="empty-hint">
              {ui(
                'Zentrum oder Achse wählen und die Projektion berechnen.',
                'Choose a centre or axis and calculate the projection.',
              )}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
