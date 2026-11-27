import { label as ui } from './app-language';
import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as octet from './vendor/octet-native.mjs';
import { clone, uid } from './core';
import { store } from './store';
import { Action, Field } from './App';
import type { Measurement } from './types';
import { formatNumber } from './number-format';

type Signal = { id: number; shift: number; detail: string; js: number[] };
const MAX_BYTES = 4 * 1024 * 1024;
const labels = () => ({
  nmr: 'NMR',
  ir: 'IR',
  uv: 'UV/Vis',
  ms: ui('Massenspektrum', 'Mass spectrum'),
  other: ui('Messspektrum', 'Measured spectrum'),
});
const digits = (value: number) => (Number.isFinite(value) ? formatNumber(value, { maximumFractionDigits: 3 }) : '—');

function trace(m: any, low: number, high: number) {
  const columns = 700,
    range = Math.max(1e-12, high - low);
  const backwards = octet.reversed(m),
    x = (v: number) => 55 + ((backwards ? high - v : v - low) / range) * columns;
  const level = (v: number) => 215 - (187 * (v - m.lo)) / Math.max(1e-12, m.hi - m.lo);
  const buckets: (number[] | undefined)[] = Array(columns + 1);
  for (let i = 0; i < m.y.length; i++) {
    const v = octet.xAt(m, i),
      h = m.y[i];
    if (v < low || v > high || !Number.isFinite(h)) continue;
    const px = Math.max(0, Math.min(columns, Math.round(x(v) - 55)));
    const b = buckets[px];
    if (b) {
      b[0] = Math.min(b[0], h);
      b[1] = Math.max(b[1], h);
    } else buckets[px] = [h, h];
  }
  let d = '',
    first = true;
  for (let i = 0; i < buckets.length; i++) {
    const bucket = buckets[i];
    if (!bucket) continue;
    const [a, b] = bucket,
      z = 55 + i;
    if (m.sticks) d += `M${z},215V${level(b).toFixed(2)}`;
    else {
      d += `${first ? 'M' : 'L'}${z},${level(a).toFixed(2)}`;
      if (a !== b) d += `V${level(b).toFixed(2)}`;
    }
    first = false;
  }
  return { d, x };
}

export function MeasuredSpectra({ onError }: { onError: (error: unknown) => void }) {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    source = store.graph || store.reaction;
  const [key, setKey] = useState(''),
    [active, setActive] = useState(-1),
    [zoom, setZoom] = useState(1);
  const [open, setOpen] = useState(() => !!source?.spectra?.length),
    svg = useRef<SVGSVGElement>(null);
  const rows = source?.spectra || [],
    row = rows.find(r => r.id === key) || rows[0];
  const m = useMemo(() => {
    try {
      return row ? octet.readMeasured(row.data) : null;
    } catch {
      return null;
    }
  }, [row?.data]);
  const analyzed = useMemo(() => (m?.kind === 'nmr' ? octet.analyse(m) : null), [m]);
  const peaks = useMemo<Signal[]>(
    () =>
      m
        ? (
            analyzed?.groups.map((g: { id: number; shift: number; name: string; js: number[] }) => ({
              id: g.id,
              shift: g.shift,
              detail: g.name,
              js: g.js,
            })) || octet.pickPeaks(m).map((p, i) => ({ id: i + 1, shift: p.x, detail: 'Maximum', js: [] }))
          ).slice(0, 120)
        : [],
    [m, analyzed],
  );
  const keep = (items: Measurement[]) => {
    if (JSON.stringify(items).length > MAX_BYTES)
      throw Error(
        ui('Messdaten dieser Zeichnung überschreiten 4 MB.', 'The measured data of this drawing exceed 4 MB.'),
      );
    if (store.graph) {
      const graph = clone(store.graph);
      graph.spectra = items;
      store.replaceGraph(graph, 'Messdaten ändern', false);
    } else if (store.reaction) {
      const r = clone(store.reaction);
      r.spectra = items;
      store.replaceReaction(r, 'Messdaten ändern', false);
    }
  };
  const load = async () => {
    try {
      const file = await window.studio.readSpectrum();
      if (!file) return;
      if ((store.graph || store.reaction) !== source)
        throw Error(ui('Die aktuelle Zeichnung hat sich geändert.', 'The current drawing has changed.'));
      const blocks =
        file.extension === '.spc'
          ? octet.readSpc(
              Uint8Array.from(atob(file.text), c => c.charCodeAt(0)),
              file.name,
            )
          : octet.readJcamp(file.text);
      if (blocks.length > 8)
        throw Error(
          ui('Bitte höchstens acht Spektren je Datei öffnen.', 'Please open at most eight spectra per file.'),
        );
      const fresh = blocks.map(spectrum => {
        const data = octet.writeMeasured(octet.fromJcamp(spectrum, 1));
        return { id: uid(), data };
      });
      if (!fresh.length)
        throw Error(
          ui('Die Datei enthält kein darstellbares Spektrum.', 'The file contains no spectrum that can be shown.'),
        );
      keep([...rows, ...fresh]);
      setKey(fresh[0].id);
      setActive(-1);
      setZoom(1);
      setOpen(true);
    } catch (error) {
      onError(error);
    }
  };
  const updateLinks = (id: number, clear = false) => {
    if (!row) return;
    try {
      const links = { ...row.links };
      if (clear) delete links[id];
      else links[id] = [...s.selection.atoms];
      keep(rows.map(item => (item.id === row.id ? { ...item, links } : item)));
    } catch (error) {
      onError(error);
    }
  };
  const highlight = (id: number) => {
    setActive(id);
    const selected = row?.links?.[id]?.filter(a => store.graph?.atoms.some(item => item.id === a)) || [];
    if (selected.length) {
      store.set({ selection: { atoms: selected, bonds: [], objects: [] } });
      window.dispatchEvent(new Event('studio-analysis-show'));
    }
  };
  const selected = peaks.find(p => p.id === active);
  const min = m ? Math.min(m.first, m.last) : 0,
    max = m ? Math.max(m.first, m.last) : 1;
  const span = Math.max(1e-6, max - min) / zoom,
    center = Math.max(min + span / 2, Math.min(max - span / 2, selected?.shift ?? (max + min) / 2));
  const chart = m ? trace(m, center - span / 2, center + span / 2) : null;
  const save = async () => {
    try {
      if (svg.current)
        await window.studio.export({
          format: 'svg',
          name: row?.data.title || 'Messspektrum',
          svg: new XMLSerializer().serializeToString(svg.current),
        });
    } catch (error) {
      onError(error);
    }
  };
  return (
    <details className="measured-spectrum" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        {ui('Messspektren', 'Measured spectra')} {rows.length ? '· ' + rows.length : ''}
      </summary>
      <div className="button-row">
        <Action onClick={() => void load()}>{ui('JCAMP-DX oder SPC öffnen …', 'Open JCAMP-DX or SPC…')}</Action>
        {m && (
          <Action onClick={() => void save()}>
            {ui('Messkurve als SVG exportieren', 'Export measured trace as SVG')}
          </Action>
        )}
      </div>
      {rows.length > 0 && (
        <Field label={ui('Messdatei', 'Measurement file')}>
          <select
            value={row?.id}
            onChange={e => {
              setKey(e.target.value);
              setActive(-1);
              setZoom(1);
            }}
          >
            {rows.map(o => (
              <option value={o.id} key={o.id}>
                {String(o.data.title || 'Messspektrum')}
              </option>
            ))}
          </select>
        </Field>
      )}
      {row && !m && (
        <p>
          {ui(
            'Das gespeicherte Messspektrum konnte nicht gelesen werden.',
            'The saved measured spectrum could not be read.',
          )}
        </p>
      )}
      {m && chart && (
        <>
          <p>
            <b>{labels()[m.kind as keyof ReturnType<typeof labels>]}</b>
            {m.nucleus ? ' · ' + m.nucleus : ''}
            {m.mhz ? ' · ' + digits(m.mhz) + ' MHz' : ''}
            {m.solvent ? ' · ' + m.solvent : ''}
          </p>
          <Field label={ui('Messkurve vergrößern', 'Enlarge measured curve')}>
            <input type="range" min={1} max={20} value={zoom} onChange={e => setZoom(Number(e.target.value))} />
          </Field>
          <svg
            ref={svg}
            xmlns="http://www.w3.org/2000/svg"
            width="800"
            height="260"
            viewBox="0 0 800 260"
            style={{ width: '100%', height: 'auto' }}
            role="img"
            aria-label={ui('Gemessene Spektralkurve', 'Measured spectral curve')}
          >
            <path d="M55 25V215H755" stroke="#405963" fill="none" />
            <path data-testid="measured-trace" d={chart.d} fill="none" stroke="#087d81" strokeWidth="1.4" />
            {Array.from({ length: 8 }, (_, i) => {
              const x = center - span / 2 + (span * i) / 7,
                px = chart.x(x);
              return (
                <g key={i}>
                  <path d={`M${px} 215v6`} stroke="#405963" />
                  <text x={px} y={240} textAnchor="middle" fontSize="13">
                    {digits(x)}
                  </text>
                </g>
              );
            })}
            {selected && <path d={`M${chart.x(selected.shift)} 26V215`} stroke="#ae611d" strokeDasharray="4 3" />}
            <text x="760" y="254" textAnchor="end" fontSize="12">
              {m.xUnit}
            </text>
          </svg>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Position / {m.xUnit}</th>
                  <th>Signal</th>
                  <th>{ui('Zuordnung', 'Assignment')}</th>
                </tr>
              </thead>
              <tbody>
                {peaks.map(p => (
                  <tr key={p.id} className={p.id === active ? 'selected-signal' : ''}>
                    <td>
                      <button onClick={() => highlight(p.id)}>{digits(p.shift)}</button>
                    </td>
                    <td>
                      {p.detail}
                      {p.js.length ? ' · J ' + p.js.map(digits).join(', ') + ' Hz' : ''}
                    </td>
                    <td>
                      {(row?.links?.[p.id] || [])
                        .map(id => {
                          const i = store.graph?.atoms.findIndex(a => a.id === id) ?? -1;
                          return i >= 0 ? store.graph!.atoms[i].element + (i + 1) : '';
                        })
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="button-row">
            {store.graph && (
              <>
                <Action disabled={active < 0 || !s.selection.atoms.length} onClick={() => updateLinks(active)}>
                  {ui('Ausgewählte Atome zuordnen', 'Assign selected atoms')}
                </Action>
                <Action
                  disabled={active < 0 || !row?.links?.[active]?.length}
                  onClick={() => updateLinks(active, true)}
                >
                  {ui('Zuordnung entfernen', 'Remove assignment')}
                </Action>
              </>
            )}
            <Action
              onClick={() => {
                try {
                  keep(rows.filter(item => item.id !== row?.id));
                  setActive(-1);
                  setZoom(1);
                } catch (error) {
                  onError(error);
                }
              }}
            >
              {ui('Messspektrum entfernen', 'Remove measured spectrum')}
            </Action>
          </div>
        </>
      )}
    </details>
  );
}
