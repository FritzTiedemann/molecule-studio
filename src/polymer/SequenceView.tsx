// The editable sequence. Rows break at the width of the view, always after whole blocks of ten; above each block its
// last position (as UniProt and GenBank print sequences), left of a row its first position and right its last – so
// every row says where it starts and ends. The view zooms (Ctrl+wheel or the zoom in the toolbar). A caret sits
// between residues; typing inserts there, Backspace and Delete remove, Shift with the arrows, a drag or Shift+click
// select. Only the rows in view are drawn, so a chain of tens of thousands of residues scrolls and types without delay.
// (Rewritten 28.11.2026 after the user's test: fixed rows of 50 were hard to read, the text too small and the caret
// was gone after a click at the end of the chain.)
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { label as t } from '../app-language';
import { endTexts } from './svg';
import { residueName, type Polymer, type Strand } from './model';

/** A caret (anchor = focus) or a selection between two caret positions of one chain. */
export type Caret = { strand: string; anchor: number; focus: number };
export const selRange = (c: Caret | null) =>
  c && c.anchor !== c.focus
    ? { strand: c.strand, from: Math.min(c.anchor, c.focus), to: Math.max(c.anchor, c.focus) - 1 }
    : null;

const REGION_COLOURS = ['#2f855a', '#b7791f', '#2b6cb0', '#9b2c2c', '#6b46c1', '#2c7a7b'];
/** Letters coloured by base (A green, T/U red, G amber, C blue) and amino acids by the kind of side chain. */
export const BASE_INK: Record<string, string> = {
  A: '#2b8a3e',
  T: '#c92a2a',
  U: '#c92a2a',
  G: '#b35c00',
  C: '#1864ab',
};
export function aminoInk(c: string): string | undefined {
  if ('DE'.includes(c)) return '#c92a2a';
  if ('KRH'.includes(c)) return '#1864ab';
  if ('STNQ'.includes(c)) return '#2b8a3e';
  if ('FWY'.includes(c)) return '#6741d9';
  if (c === 'C') return '#a16207';
  if ('GP'.includes(c)) return '#5c6670';
  return undefined;
}

/** The measures of the view at a zoom (1 = 100 %). */
export function sequenceMetrics(zoom: number) {
  const font = Math.round(17 * zoom),
    cell = Math.round(font * 0.66 + 2),
    gap = Math.round(font * 0.8),
    pos = Math.round(Math.max(54, 46 * zoom)),
    ruler = Math.round(Math.max(13, 13 * zoom)),
    line = Math.round(font * 1.55),
    track = Math.round(Math.max(19, 19 * zoom));
  return { font, cell, gap, pos, ruler, line, track, head: Math.round(30 + 6 * zoom) };
}

type Row = { kind: 'head'; strand: number } | { kind: 'row'; strand: number; start: number };

type Props = {
  polymer: Polymer;
  caret: Caret | null;
  readonly?: boolean;
  zoom: number;
  coloured: boolean;
  onZoom: (z: number) => void;
  onCaret: (c: Caret) => void;
  onType: (text: string) => void;
  onDelete: (forward: boolean) => void;
  onPaste: (text: string) => void;
  onCopy: () => string;
  /** Set from outside (search, a warning's link): scroll the caret into view. */
  revealKey?: number;
};

export function SequenceView(p: Props) {
  const box = useRef<HTMLDivElement>(null),
    [scroll, setScroll] = useState({ top: 0, height: 600, width: 800 });
  const m = sequenceMetrics(p.zoom);
  // Residues per row: as many whole blocks of ten as fit between the two position columns.
  const block = 10 * m.cell + m.gap;
  const perRow = Math.max(10, Math.floor((scroll.width - 2 * m.pos - 16 + m.gap) / block) * 10);
  const xOf = (k: number) => m.pos + k * m.cell + Math.floor(k / 10) * m.gap;
  const rows = useMemo(() => {
    const out: Row[] = [];
    p.polymer.strands.forEach((s, k) => {
      if (p.polymer.strands.length > 1) out.push({ kind: 'head', strand: k });
      for (let start = 0; start < Math.max(1, s.codes.length); start += perRow)
        out.push({ kind: 'row', strand: k, start });
    });
    return out;
  }, [p.polymer, perRow]);
  // Marked regions and disulfide bridges, shown in the sequence itself. Each residue gets the shortest region it lies
  // in; a chain with regions has a track under its letters for coloured bars and the region's name where it starts.
  const marks = useMemo(() => {
    const out = new Map<string, { region: Int16Array; bridged: Map<number, string>; tall: boolean }>();
    p.polymer.strands.forEach(s => {
      const region = new Int16Array(s.codes.length).fill(-1),
        span = new Int32Array(s.codes.length).fill(1 << 30);
      p.polymer.features.forEach((f, k) => {
        if (f.strand !== s.id) return;
        const a = s.ids.indexOf(f.from),
          b = s.ids.indexOf(f.to);
        for (let i = a; i >= 0 && i <= b; i++)
          if (b - a < span[i]) {
            span[i] = b - a;
            region[i] = k;
          }
      });
      const bridged = new Map<number, string>();
      for (const l of p.polymer.links) {
        const name = (r: { strand: string; residue: number }) => {
          const x = p.polymer.strands.find(y => y.id === r.strand)!;
          return (x.id !== s.id ? x.name + ':' : '') + 'C' + (x.ids.indexOf(r.residue) + 1);
        };
        if (l.a.strand === s.id) bridged.set(s.ids.indexOf(l.a.residue), name(l.b));
        if (l.b.strand === s.id) bridged.set(s.ids.indexOf(l.b.residue), name(l.a));
      }
      out.set(s.id, { region, bridged, tall: p.polymer.features.some(f => f.strand === s.id) });
    });
    return out;
  }, [p.polymer]);
  const rowHeight = (s: Strand) => m.ruler + m.line + (marks.get(s.id)?.tall ? m.track : 0) + Math.round(8 * p.zoom);
  const heights = useMemo(
    () => rows.map(r => (r.kind === 'head' ? m.head : rowHeight(p.polymer.strands[r.strand]))),
    [rows, marks, p.zoom],
  );
  const tops = useMemo(() => {
    let y = 8;
    return heights.map(h => {
      const top = y;
      y += h;
      return top;
    });
  }, [heights]);
  const total = rows.length ? tops[tops.length - 1] + heights[heights.length - 1] + 12 : 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScroll({ top: el.scrollTop, height: el.clientHeight, width: el.clientWidth });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Ctrl+wheel zooms (a native listener: React's wheel events cannot prevent the page zoom).
  const zoomRef = useRef(p.onZoom);
  zoomRef.current = p.onZoom;
  const zoomValue = useRef(p.zoom);
  zoomValue.current = p.zoom;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomRef.current(zoomValue.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  /** Row and column of a caret position: the end of a chain stays at the end of its last row. */
  const place = (s: Strand, pos: number) => {
    const row = pos === s.codes.length && pos > 0 ? Math.floor((pos - 1) / perRow) : Math.floor(pos / perRow);
    return { row, k: pos - row * perRow };
  };
  // Keep the caret's row in view after a key or a jump.
  useEffect(() => {
    const el = box.current,
      c = p.caret;
    if (!el || !c) return;
    const k = p.polymer.strands.findIndex(s => s.id === c.strand);
    if (k < 0) return;
    const { row: r } = place(p.polymer.strands[k], c.focus);
    const i = rows.findIndex(x => x.kind === 'row' && x.strand === k && x.start === r * perRow);
    if (i < 0) return;
    const top = tops[i];
    if (top < el.scrollTop + 4) el.scrollTop = Math.max(0, top - 8);
    else if (top + heights[i] > el.scrollTop + el.clientHeight - 4)
      el.scrollTop = top + heights[i] - el.clientHeight + 12;
  }, [p.caret?.focus, p.caret?.strand, p.revealKey, perRow]);
  let first = 0;
  while (first < rows.length - 1 && tops[first + 1] < scroll.top - 200) first++;
  let last = first;
  while (last < rows.length - 1 && tops[last] < scroll.top + scroll.height + 200) last++;

  const caretAt = (strand: string, index: number, extend: boolean) => {
    const c = p.caret;
    p.onCaret(
      extend && c && c.strand === strand
        ? { strand, anchor: c.anchor, focus: index }
        : { strand, anchor: index, focus: index },
    );
  };
  /** The caret position under the mouse in a row: between the two nearest letters; right of the row its end. */
  const hit = (e: React.MouseEvent, s: Strand, start: number) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(),
      x = e.clientX - rect.left - m.pos;
    const b = Math.max(0, Math.floor(x / block)),
      inBlock = x - b * block,
      k = b * 10 + Math.min(10, Math.max(0, Math.round(inBlock / m.cell)));
    const end = Math.min(s.codes.length, start + perRow);
    return {
      pos: Math.max(start, Math.min(end, start + k)),
      cell: Math.max(start, Math.min(end - 1, start + b * 10 + Math.floor(inBlock / m.cell))),
    };
  };
  const dragging = useRef(false);
  const keyDown = (e: React.KeyboardEvent) => {
    const c = p.caret,
      s = c && p.polymer.strands.find(x => x.id === c.strand);
    if (!c || !s) return;
    const n = s.codes.length,
      move = (to: number) => {
        e.preventDefault();
        caretAt(s.id, Math.max(0, Math.min(n, to)), e.shiftKey);
      };
    if (e.key === 'ArrowLeft') move(c.focus - 1);
    else if (e.key === 'ArrowRight') move(c.focus + 1);
    else if (e.key === 'ArrowUp') move(c.focus - perRow);
    else if (e.key === 'ArrowDown') move(c.focus + perRow);
    else if (e.key === 'Home') move(e.ctrlKey ? 0 : place(s, c.focus).row * perRow);
    else if (e.key === 'End') move(e.ctrlKey ? n : Math.min(n, (place(s, c.focus).row + 1) * perRow));
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      p.onCaret({ strand: s.id, anchor: 0, focus: n });
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
      e.preventDefault();
      p.onZoom(p.zoom * 1.1);
    } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      p.onZoom(p.zoom / 1.1);
    } else if (p.readonly) return;
    else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      p.onDelete(e.key === 'Delete');
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') {
      e.preventDefault();
      p.onType(e.key);
    }
  };
  const sel = selRange(p.caret);
  const ink = (s: Strand, c: string) =>
    !p.coloured ? undefined : s.kind === 'peptide' ? aminoInk(c) : BASE_INK[c] || '#7a8794';
  return (
    <div
      ref={box}
      className="poly-sequence"
      tabIndex={0}
      role="textbox"
      aria-multiline="true"
      aria-label={t('Sequenz bearbeiten', 'Edit sequence')}
      onScroll={e =>
        setScroll({
          top: e.currentTarget.scrollTop,
          height: e.currentTarget.clientHeight,
          width: e.currentTarget.clientWidth,
        })
      }
      onKeyDown={keyDown}
      onMouseUp={() => (dragging.current = false)}
      onPaste={e => {
        if (p.readonly) return;
        e.preventDefault();
        p.onPaste(e.clipboardData.getData('text/plain'));
      }}
      onCopy={e => {
        const text = p.onCopy();
        if (text) {
          e.preventDefault();
          e.clipboardData.setData('text/plain', text);
        }
      }}
    >
      <div style={{ height: total, position: 'relative' }}>
        {rows.slice(first, last + 1).map((r, j) => {
          const i = first + j,
            s = p.polymer.strands[r.strand];
          if (r.kind === 'head') {
            const [a, b] = endTexts(s);
            return (
              <div key={'h' + s.id} className="poly-strand-head" style={{ top: tops[i], height: m.head }}>
                <b>{s.name}</b>
                <span>
                  {s.codes.length} {s.kind === 'peptide' ? t('Aminosäuren', 'amino acids') : t('Basen', 'bases')} · {a}…
                  {b}
                  {s.circular ? ' · ' + t('ringförmig', 'circular') : ''}
                </span>
              </div>
            );
          }
          const mk = marks.get(s.id)!,
            end = Math.min(s.codes.length, r.start + perRow),
            parts: React.ReactNode[] = [];
          const letterTop = m.ruler,
            trackTop = m.ruler + m.line;
          for (let index = r.start; index < end; index++) {
            const k = index - r.start,
              x = xOf(k);
            const selected = sel && sel.strand === s.id && index >= sel.from && index <= sel.to;
            const region = mk.region[index],
              partner = mk.bridged.get(index);
            if (selected)
              parts.push(
                <span
                  key={'s' + index}
                  className="poly-sel"
                  style={{
                    left: x - 1,
                    top: letterTop,
                    width: m.cell + (k % 10 === 9 && index < sel!.to && k + 1 < perRow ? m.gap : 0) + 2,
                    height: m.line,
                  }}
                />,
              );
            parts.push(
              <span
                key={index}
                className={'poly-letter' + (partner ? ' bridged' : '')}
                style={{
                  left: x,
                  top: letterTop,
                  width: m.cell,
                  height: m.line,
                  lineHeight: m.line + 'px',
                  color: partner ? undefined : ink(s, s.codes[index]),
                }}
                title={
                  residueName(s.kind, s.codes[index]) +
                  ' · ' +
                  t('Position ', 'position ') +
                  (index + 1) +
                  (region >= 0 ? ' · ' + p.polymer.features[region].name : '') +
                  (partner ? ' · ' + t('Disulfidbrücke zu ', 'disulfide bridge to ') + partner : '')
                }
              >
                {s.codes[index]}
              </span>,
            );
            // The last position of each full block of ten, right-aligned above its last letter.
            if ((index + 1) % 10 === 0)
              parts.push(
                <span
                  key={'n' + index}
                  className="poly-ruler"
                  style={{ left: x + m.cell - 60, top: 0, height: m.ruler, fontSize: Math.max(10, 10.5 * p.zoom) }}
                >
                  {index + 1}
                </span>,
              );
            if (region >= 0) {
              const colour = REGION_COLOURS[region % 6];
              const joins = k % 10 === 9 && k + 1 < perRow && mk.region[index + 1] === region;
              parts.push(
                <span
                  key={'r' + index}
                  className="poly-region-bar"
                  style={{ left: x, top: trackTop + 2, width: m.cell + (joins ? m.gap : 0), background: colour }}
                />,
              );
              if (index === r.start || mk.region[index - 1] !== region) {
                let stop = index;
                while (stop + 1 < end && mk.region[stop + 1] === region) stop++;
                parts.push(
                  <span
                    key={'l' + index}
                    className="poly-region-label"
                    title={p.polymer.features[region].name}
                    style={{
                      left: x,
                      top: trackTop + 5,
                      maxWidth: Math.max(60, xOf(stop - r.start) + m.cell - x),
                      color: colour,
                      fontSize: Math.max(10, 10.5 * p.zoom),
                    }}
                  >
                    {p.polymer.features[region].name}
                  </span>,
                );
              }
            }
          }
          // The caret, also after the last letter of the chain.
          const c = p.caret;
          if (c && c.strand === s.id && c.anchor === c.focus) {
            const at = place(s, c.focus);
            if (at.row * perRow === r.start) {
              const x = at.k === 0 ? m.pos : xOf(at.k - 1) + m.cell;
              parts.push(
                <span
                  key="caret"
                  className="poly-caret"
                  style={{ left: x - 1, top: letterTop + 3, height: m.line - 6 }}
                />,
              );
            }
          }
          const isLast = end === s.codes.length;
          return (
            <div
              key={s.id + '/' + r.start}
              className="poly-row"
              style={{ top: tops[i], height: heights[i], fontSize: m.font }}
              onMouseDown={e => {
                e.preventDefault();
                box.current?.focus();
                const h = hit(e, s, r.start);
                if (e.detail >= 2 && s.codes.length) p.onCaret({ strand: s.id, anchor: h.cell, focus: h.cell + 1 });
                else caretAt(s.id, h.pos, e.shiftKey);
                dragging.current = e.detail < 2;
              }}
              onMouseMove={e => {
                if (!dragging.current || !(e.buttons & 1)) return;
                const h = hit(e, s, r.start);
                if (p.caret?.strand === s.id && h.pos !== p.caret.focus) caretAt(s.id, h.pos, true);
              }}
            >
              <span
                className="poly-pos"
                style={{
                  width: m.pos - 10,
                  top: letterTop,
                  lineHeight: m.line + 'px',
                  fontSize: Math.max(11, 11.5 * p.zoom),
                }}
              >
                {s.codes.length ? r.start + 1 : ''}
              </span>
              {parts}
              {s.codes.length > 0 && (
                <span
                  className="poly-pos end"
                  style={{
                    left: xOf(end - r.start - 1) + m.cell + 10,
                    top: letterTop,
                    lineHeight: m.line + 'px',
                    fontSize: Math.max(11, 11.5 * p.zoom),
                  }}
                >
                  {end}
                  {isLast ? (s.kind === 'peptide' ? '' : ' (3′)') : ''}
                </span>
              )}
              {!s.codes.length && (
                <span
                  className="poly-empty-row"
                  style={{ left: m.pos + 12, top: letterTop, lineHeight: m.line + 'px' }}
                >
                  {p.readonly
                    ? t('Leer', 'Empty')
                    : s.kind === 'peptide'
                      ? t(
                          'Hier tippen: Ein-Buchstaben-Code (z. B. MKT…), oder links anklicken',
                          'Type here: one-letter code (e.g. MKT…), or click on the left',
                        )
                      : t(
                          'Hier tippen: A, C, G, ' + (s.kind === 'dna' ? 'T' : 'U') + ' …, oder links anklicken',
                          'Type here: A, C, G, ' + (s.kind === 'dna' ? 'T' : 'U') + '…, or click on the left',
                        )}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
