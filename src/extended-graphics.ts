import * as octet from './vendor/octet-native.mjs';
import type { SceneObject } from './types';

type XY = [number, number];
const unit = 40;
const number = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-1e6, Math.min(1e6, value)) : fallback;
const colour = (value: unknown, fallback = '#162927') =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
  );
const px = ([x, y]: XY): XY => [number(x) * unit, -number(y) * unit];
const oct = ([x, y]: XY): XY => [number(x) / unit, -number(y) / unit];
const style = { bond: unit, line: 1.5, bold: 3, spacing: 6, hash: 4, margin: 2, size: 16 };
const variants = new Set([
  'gfx:table',
  'gfx:polymer',
  'gfx:bezier',
  'gfx:caption',
  'gfx:import-arrow',
  'gfx:import-shape',
]);
type Trace = { points: XY[]; fill?: string; dash?: boolean; stroke?: string };
type Label = {
  x: number;
  y: number;
  text: string;
  size: number;
  align?: string;
  runs?: any[];
  ink?: string;
  font?: string;
  angle?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};

export const supportsArtwork = (o: SceneObject) => o?.kind === 'symbol' && variants.has(o.type || '');

function normalizedCurve(curve: any) {
  const from = curve?.points?.[0]?.at,
    to = curve?.points?.at(-1)?.at;
  if (!from || !to) return undefined;
  const dx = to[0] - from[0],
    dy = to[1] - from[1],
    d = dx * dx + dy * dy;
  if (d < 1e-9) return undefined;
  const point = (p: XY): XY => [
    ((p[0] - from[0]) * dx) / d + ((p[1] - from[1]) * dy) / d,
    ((p[1] - from[1]) * dx - (p[0] - from[0]) * dy) / d,
  ];
  return {
    ...curve,
    points: curve.points.map((p: any) => ({
      at: point(p.at),
      ...(p.c1 ? { c1: point(p.c1) } : {}),
      ...(p.c2 ? { c2: point(p.c2) } : {}),
    })),
  };
}

export function importArtwork(kind: 'shape' | 'arrow' | 'caption', value: any, id: string): SceneObject {
  const from: XY = kind === 'caption' ? [value.x, value.y] : value.from;
  const to: XY = kind === 'caption' ? from : value.to;
  const [x, y] = px(from),
    [x2, y2] = px(to);
  const type =
    kind === 'caption'
      ? 'caption'
      : kind === 'shape' && value.kind === 'table'
        ? 'table'
        : kind === 'shape' && value.polymer
          ? 'polymer'
          : kind === 'arrow' && value.kind === 'curve' && !value.curve?.closed
            ? 'bezier'
            : 'import-' + kind;
  const artwork = { ...value };
  delete artwork.id;
  delete artwork.from;
  delete artwork.to;
  delete artwork.x;
  delete artwork.y;
  delete artwork.on;
  delete artwork.under;
  delete artwork.cycle;
  delete artwork.placed;
  delete artwork.property;
  if (kind === 'arrow' && value.curve) {
    const curve = normalizedCurve(value.curve);
    if (curve) artwork.curve = curve;
    else {
      artwork.relativeCurve = value.curve.points.map((p: any) =>
        Object.fromEntries(
          Object.entries(p).map(([key, v]) => {
            const [vx, vy] = v as XY;
            return [key, [vx - from[0], vy - from[1]]];
          }),
        ),
      );
      artwork.closed = value.curve.closed;
      delete artwork.curve;
    }
  }
  return {
    id,
    kind: 'symbol',
    type: 'gfx:' + type,
    x,
    y,
    x2,
    y2,
    artwork,
    ink: colour(value.colour),
    ...(kind === 'caption' ? { text: value.text } : {}),
  };
}

export function artworkValue(o: SceneObject, id: number): { kind: 'shape' | 'arrow' | 'caption'; value: any } {
  const from = oct([o.x, o.y]),
    raw = oct([o.x2 ?? o.x, o.y2 ?? o.y]),
    data = o.artwork || {};
  const rotate = o.type === 'gfx:bezier' || o.type === 'gfx:import-arrow' ? (-number(o.rotation) * Math.PI) / 180 : 0;
  const dx = raw[0] - from[0],
    dy = raw[1] - from[1];
  const to: XY = [
    from[0] + dx * Math.cos(rotate) - dy * Math.sin(rotate),
    from[1] + dx * Math.sin(rotate) + dy * Math.cos(rotate),
  ];
  const value = {
    ...data,
    id,
    colour: colour(o.ink, colour(data.colour)),
    ...(o.lineWidth ? { width: number(o.lineWidth) / 1.333 } : {}),
    from,
    to,
  };
  switch (o.type) {
    case 'gfx:caption':
      return {
        kind: 'caption',
        value: {
          ...data,
          id,
          x: from[0],
          y: from[1],
          text: String(o.text ?? data.text ?? 'Text'),
          colour: value.colour,
          angle: -number(o.rotation, -number(data.angle)),
          size: number(o.size, number(data.size, 13)),
          align: o.align || data.align,
          bold: o.bold ?? data.bold,
          italic: o.italic ?? data.italic,
          underline: o.underline ?? data.underline,
        },
      };
    case 'gfx:polymer':
      return {
        kind: 'shape',
        value: {
          ...value,
          kind: 'brackets',
          polymer: { ...(data.polymer || { usage: 'sru' }), label: String(o.repeat ?? data.polymer?.label ?? 'n') },
          angle: -number(o.rotation, -number(data.angle)),
        },
      };
    case 'gfx:table':
      return {
        kind: 'shape',
        value: {
          ...value,
          kind: 'table',
          table: {
            ...data.table,
            cells: o.cells ||
              data.table?.cells || [
                ['Stoff', 'Menge'],
                ['', ''],
              ],
          },
        },
      };
    case 'gfx:bezier':
    case 'gfx:import-arrow': {
      const dx = to[0] - from[0],
        dy = to[1] - from[1];
      const point = ([u, v]: XY): XY => [from[0] + u * dx - v * dy, from[1] + u * dy + v * dx];
      const points = (input: any[], transform: (p: XY) => XY) =>
        input.slice(0, 1024).map(p => ({
          at: transform(p.at),
          ...(p.c1 ? { c1: transform(p.c1) } : {}),
          ...(p.c2 ? { c2: transform(p.c2) } : {}),
        }));
      const curve = data.curve
        ? { ...data.curve, points: points(data.curve.points, point) }
        : data.relativeCurve
          ? {
              closed: !!data.closed,
              points: points(data.relativeCurve, ([x, y]) => [from[0] + x, from[1] + y]),
            }
          : o.type === 'gfx:bezier'
            ? {
                points: [
                  { at: from, c2: point([0.33, number(o.bend1, 0.28)]) },
                  { at: to, c1: point([0.67, number(o.bend2, -0.28)]) },
                ],
              }
            : undefined;
      delete value.relativeCurve;
      delete value.closed;
      return { kind: 'arrow', value: { ...value, kind: data.kind || 'curve', ...(curve ? { curve } : {}) } };
    }
    default:
      return {
        kind: 'shape',
        value: { ...value, kind: data.kind || 'box', angle: -number(o.rotation, -number(data.angle)) },
      };
  }
}

function drawing(o: SceneObject): { traces: Trace[]; labels: Label[] } {
  const { kind, value } = artworkValue(o, 1),
    ink = colour(o.ink),
    traces: Trace[] = [],
    labels: Label[] = [];
  const add = (points: XY[], options: Omit<Trace, 'points'> = {}) => {
    if (points.length > 1 && points.every(p => p.length === 2 && p.every(Number.isFinite)))
      traces.push({ points, ...options });
  };
  if (kind === 'caption') {
    const size = Math.max(7, Math.min(90, number(value.size, 13) * 1.333));
    const align = value.align === 'left' ? 'start' : value.align === 'right' ? 'end' : 'middle';
    let line = 0;
    for (const text of String(value.text).slice(0, 8000).split('\n')) {
      labels.push({
        x: o.x,
        y: o.y + line++ * size * 1.25,
        text,
        size,
        align,
        ink,
        font: value.font,
        angle: -number(value.angle),
        bold: value.bold,
        italic: value.italic,
        underline: value.underline,
        runs: line === 1 && !String(value.text).includes('\n') ? value.runs : undefined,
      });
    }
    return { traces, labels };
  }
  if (kind === 'arrow') {
    if (value.kind === 'orbital') {
      for (const lobe of octet.orbitalPaths(value, unit) || []) {
        const index = lobe.second ? 1 : 0,
          colour = value.orbital?.colours?.[index] ?? value.colour ?? '#202832';
        const phase =
          value.orbital?.phases?.[index] ??
          (value.orbital?.phase === 'phased' ? (lobe.second ? 'plain' : 'filled') : value.orbital?.phase);
        add(lobe.path as XY[], {
          stroke: colour,
          fill: phase === 'filled' ? colour : phase === 'shaded' ? colour + '55' : '#ffffff',
        });
      }
    } else {
      const line = Math.min(8, Math.max(0.4, number(o.lineWidth, number(value.width, 1.2) * 1.333)));
      for (const points of octet.arrowShapes(value, { ...style, line, bold: line * 2 }, unit) || [])
        add(points as XY[], { fill: ink, stroke: 'none' });
    }
    return { traces, labels };
  }
  if (value.kind === 'table') {
    const rows = (value.table?.cells || [])
      .slice(0, 30)
      .map((row: any) => (Array.isArray(row) ? row.slice(0, 15).map(cell => String(cell).slice(0, 200)) : ['']));
    const sh = { ...value, table: { ...value.table, cells: rows.filter((row: any) => row.length) } };
    const l = octet.tableLayout(sh, (s = '') => s.length * 0.19);
    const line = (x: number, y: number, z: number, w: number) => add([px([x, y]), px([z, w])]);
    const rules = new Set(octet.linesOf(sh.table));
    if (rules.has('top')) line(l.x0, l.y1, l.x1, l.y1);
    if (rules.has('bottom')) line(l.x0, l.y0, l.x1, l.y0);
    if (rules.has('left')) line(l.x0, l.y0, l.x0, l.y1);
    if (rules.has('right')) line(l.x1, l.y0, l.x1, l.y1);
    for (let r = 1; r < l.rows; r++)
      if (rules.has('rows') || (r === 1 && rules.has('header'))) line(l.x0, l.row(r), l.x1, l.row(r));
    for (let c = 1; c < l.cols; c++) if (rules.has('cols')) line(l.col(c), l.y0, l.col(c), l.y1);
    rows.forEach((row: string[], r: number) =>
      row.forEach((text, c) => {
        const [x, y] = px([(l.col(c) + l.col(c + 1)) / 2, (l.row(r) + l.row(r + 1)) / 2]);
        labels.push({ x, y: y + 4, text, size: 13, ink, font: sh.font });
      }),
    );
    // A borderless table still needs a selectable frame for layout.
    add([px([l.x0, l.y0]), px([l.x1, l.y1])], { stroke: 'none' });
  } else if (value.kind === 'tlc') {
    const l = octet.tlcLayout(value);
    if (!value.tlc?.hide?.includes('border'))
      add([px([l.x0, l.y0]), px([l.x1, l.y0]), px([l.x1, l.y1]), px([l.x0, l.y1]), px([l.x0, l.y0])]);
    if (!value.tlc?.hide?.includes('origin')) add([px([l.x0, l.origin]), px([l.x1, l.origin])], { dash: true });
    if (!value.tlc?.hide?.includes('front')) add([px([l.x0, l.front]), px([l.x1, l.front])], { dash: true });
    for (const spot of (value.tlc?.spots || []).slice(0, 300)) {
      add((octet.spotPath(l, spot) as XY[]).map(px), {
        fill: spot.style === 'hollow' ? undefined : colour(spot.colour, ink),
        dash: spot.dashed,
      });
    }
  } else {
    for (const path of octet.shapePaths(value, unit, unit))
      add(path, { fill: value.fill ? colour(o.fillColor, '#ddeae8') : undefined, dash: !!value.dashed });
    const repeat = value.polymer?.label || value.mark || value.rgroup?.name;
    if (repeat)
      labels.push({
        x: Math.max(o.x, o.x2 ?? o.x) + 8,
        y: Math.max(o.y, o.y2 ?? o.y) + 5,
        text: String(repeat),
        size: 14,
        align: 'start',
        ink,
      });
  }
  return { traces, labels };
}

export function artworkSVG(o: SceneObject) {
  const { traces, labels } = drawing(o),
    ink = colour(o.ink),
    width = Math.min(8, Math.max(0.4, number(o.lineWidth, number(o.artwork?.width, 1.12) * 1.333)));
  const paths = traces
    .map(({ points, fill, dash, stroke }) => {
      const d =
        points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(3) + ',' + y.toFixed(3)).join(' ') + (fill ? ' Z' : '');
      return `<path d="${d}" fill="${fill || 'none'}" stroke="${stroke || ink}" stroke-width="${width}" stroke-linejoin="round" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    })
    .join('');
  const text = labels
    .map(l => {
      const value = l.runs?.length
        ? l.runs
            .slice(0, 200)
            .map(run => {
              const f = run;
              return `<tspan ${f.bold ? 'font-weight="bold"' : ''} ${f.italic ? 'font-style="italic"' : ''} ${f.underline ? 'text-decoration="underline"' : ''} ${f.script === 'sub' || f.script === 'super' ? `baseline-shift="${f.script}" font-size="70%"` : ''}>${esc(run.text)}</tspan>`;
            })
            .join('')
        : esc(l.text);
      return `<text x="${l.x}" y="${l.y}" text-anchor="${l.align || 'middle'}" font-size="${l.size}" font-family="${esc(l.font || 'Arial')}" fill="${l.ink || ink}"${l.bold ? ' font-weight="bold"' : ''}${l.italic ? ' font-style="italic"' : ''}${l.underline ? ' text-decoration="underline"' : ''}${l.angle ? ` transform="rotate(${l.angle} ${l.x} ${l.y})"` : ''}>${value}</text>`;
    })
    .join('');
  return paths + text;
}

export function artworkBounds(o: SceneObject) {
  const { traces, labels } = drawing(o),
    points = traces.flatMap(v => v.points);
  for (const l of labels) {
    const w = Math.max(l.size, l.size * 0.7 * l.text.length),
      left = l.x - (l.align === 'start' ? 0 : l.align === 'end' ? w : w / 2),
      a = ((l.angle || 0) * Math.PI) / 180;
    for (const x of [left, left + w])
      for (const y of [l.y - l.size, l.y + l.size * 0.4]) {
        points.push([
          l.x + (x - l.x) * Math.cos(a) - (y - l.y) * Math.sin(a),
          l.y + (x - l.x) * Math.sin(a) + (y - l.y) * Math.cos(a),
        ]);
      }
  }
  if (!points.length) points.push([o.x, o.y], [o.x2 ?? o.x, o.y2 ?? o.y]);
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [a, b] of points) {
    x = Math.min(x, a);
    y = Math.min(y, b);
    right = Math.max(right, a);
    bottom = Math.max(bottom, b);
  }
  return { x: x - 5, y: y - 5, w: right - x + 10, h: bottom - y + 10 };
}
