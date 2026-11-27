import { label } from './app-language';
// Figures for other programs (Word, PowerPoint, Inkscape, journals).
//
// The editor's SVG relies on browser features that Office does not support: nested <svg> elements, CSS font lists,
// `dominant-baseline`, transforms on groups and inherited presentation attributes. flattenFigure() lets the browser
// lay the drawing out once and then writes every shape as an absolute path and every text run at its measured
// baseline. The result looks the same in every SVG reader, and its item list is what desktop/emf.cjs turns into
// an Enhanced Metafile for the clipboard.

export type Paint = { color: string; opacity: number } | null;
export type PathItem = {
  kind: 'path';
  /** Absolute commands only: M, L, C and Z, in figure units. */
  d: string;
  fill: Paint;
  evenOdd: boolean;
  stroke: Paint;
  strokeWidth: number;
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
  dash: number[];
};
export type TextItem = {
  kind: 'text';
  /** Start of the baseline, in figure units. */
  x: number;
  y: number;
  text: string;
  /** Advance of each character (UTF-16 unit) in figure units, measured by the browser. */
  advances: number[];
  size: number;
  family: string;
  bold: boolean;
  italic: boolean;
  fill: Paint;
  /** Clockwise rotation in degrees. */
  rotate: number;
};
export type FigureItem = PathItem | TextItem;
/** width/height in figure units; unit says what one unit is on paper. */
export type Figure = { width: number; height: number; unit: 'mm' | 'pt'; items: FigureItem[] };

type Matrix = [number, number, number, number, number, number];
type Point = [number, number];

const SKIP = new Set([
  'defs',
  'clipPath',
  'mask',
  'marker',
  'symbol',
  'pattern',
  'metadata',
  'title',
  'desc',
  'style',
  'script',
  'linearGradient',
  'radialGradient',
  'filter',
]);

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const fromDom = (m: DOMMatrix | SVGMatrix): Matrix => [m.a, m.b, m.c, m.d, m.e, m.f];

/** Number in SVG output: at most three decimals, no trailing zeros. */
export const num = (value: number) => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

// ---------------------------------------------------------------------------------------------------------------
// Path data

/** Parses SVG path data into absolute M/L/C/Z segments (arcs and quadratic curves become cubic curves). */
export function absolutePath(d: string): (['M' | 'L', Point] | ['C', Point, Point, Point] | ['Z'])[] {
  const tokens = d.match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const out: (['M' | 'L', Point] | ['C', Point, Point, Point] | ['Z'])[] = [];
  let i = 0,
    command = '',
    current: Point = [0, 0],
    start: Point = [0, 0],
    lastControl: Point | null = null,
    lastQuad: Point | null = null;
  const number = () => Number(tokens[i++]);
  const isNumber = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]);
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) command = tokens[i++];
    else if (!command) break;
    const relative = command === command.toLowerCase(),
      upper = command.toUpperCase();
    const point = (): Point => {
      const x = number(),
        y = number();
      return relative ? [current[0] + x, current[1] + y] : [x, y];
    };
    if (upper === 'Z') {
      out.push(['Z']);
      current = start;
      lastControl = lastQuad = null;
      continue;
    }
    do {
      if (upper === 'M') {
        current = start = point();
        out.push(['M', current]);
        command = relative ? 'l' : 'L';
        lastControl = lastQuad = null;
        break;
      } else if (upper === 'L') {
        current = point();
        out.push(['L', current]);
        lastControl = lastQuad = null;
      } else if (upper === 'H') {
        const x = number();
        current = [relative ? current[0] + x : x, current[1]];
        out.push(['L', current]);
        lastControl = lastQuad = null;
      } else if (upper === 'V') {
        const y = number();
        current = [current[0], relative ? current[1] + y : y];
        out.push(['L', current]);
        lastControl = lastQuad = null;
      } else if (upper === 'C') {
        const c1 = point(),
          c2 = point(),
          end = point();
        out.push(['C', c1, c2, end]);
        current = end;
        lastControl = c2;
        lastQuad = null;
      } else if (upper === 'S') {
        const c1: Point = lastControl ? [2 * current[0] - lastControl[0], 2 * current[1] - lastControl[1]] : current;
        const c2 = point(),
          end = point();
        out.push(['C', c1, c2, end]);
        current = end;
        lastControl = c2;
        lastQuad = null;
      } else if (upper === 'Q' || upper === 'T') {
        const q: Point =
          upper === 'Q' ? point() : lastQuad ? [2 * current[0] - lastQuad[0], 2 * current[1] - lastQuad[1]] : current;
        const end = point();
        out.push([
          'C',
          [current[0] + (2 / 3) * (q[0] - current[0]), current[1] + (2 / 3) * (q[1] - current[1])],
          [end[0] + (2 / 3) * (q[0] - end[0]), end[1] + (2 / 3) * (q[1] - end[1])],
          end,
        ]);
        current = end;
        lastQuad = q;
        lastControl = null;
      } else if (upper === 'A') {
        const rx = number(),
          ry = number(),
          rotation = number(),
          large = number(),
          sweep = number(),
          end = point();
        for (const segment of arcToCubics(current, end, rx, ry, rotation, !!large, !!sweep))
          out.push(['C', ...segment]);
        current = end;
        lastControl = lastQuad = null;
      } else {
        i++;
        break;
      }
    } while (isNumber());
  }
  return out;
}

/** SVG arc (endpoint form) as cubic Bézier segments, following the SVG implementation notes (F.6.5). */
function arcToCubics(
  from: Point,
  to: Point,
  rx: number,
  ry: number,
  degrees: number,
  large: boolean,
  sweep: boolean,
): [Point, Point, Point][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (from[0] === to[0] && from[1] === to[1])) return [[from, to, to]];
  const phi = (degrees * Math.PI) / 180,
    cos = Math.cos(phi),
    sin = Math.sin(phi);
  const dx = (from[0] - to[0]) / 2,
    dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy,
    y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const sign = large === sweep ? -1 : 1;
  const factor =
    sign *
    Math.sqrt(
      Math.max(
        0,
        (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1),
      ),
    );
  const cx1 = (factor * rx * y1) / ry,
    cy1 = (-factor * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2,
    cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let delta = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  const step = delta / parts,
    k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): Point => [
    cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  ];
  const tangent = (t: number): Point => [
    -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  ];
  const segments: [Point, Point, Point][] = [];
  for (let j = 0; j < parts; j++) {
    const t0 = start + j * step,
      t1 = t0 + step,
      p0 = at(t0),
      p1 = j === parts - 1 ? to : at(t1),
      d0 = tangent(t0),
      d1 = tangent(t1);
    segments.push([[p0[0] + k * d0[0], p0[1] + k * d0[1]], [p1[0] - k * d1[0], p1[1] - k * d1[1]], p1]);
  }
  return segments;
}

function shapePath(element: Element): string | null {
  const n = (name: string) => Number(element.getAttribute(name)) || 0;
  switch (element.localName) {
    case 'path':
      return element.getAttribute('d');
    case 'line':
      return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    case 'polyline':
    case 'polygon': {
      const values = (element.getAttribute('points') ?? '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (values.length < 4) return null;
      let d = `M${values[0]} ${values[1]}`;
      for (let j = 2; j + 1 < values.length; j += 2) d += `L${values[j]} ${values[j + 1]}`;
      return element.localName === 'polygon' ? d + 'Z' : d;
    }
    case 'rect': {
      const x = n('x'),
        y = n('y'),
        w = n('width'),
        h = n('height');
      if (!(w > 0 && h > 0)) return null;
      const rx = Math.min(w / 2, n('rx') || n('ry')),
        ry = Math.min(h / 2, n('ry') || n('rx'));
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      return (
        `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}` +
        `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
      );
    }
    case 'circle':
    case 'ellipse': {
      const cx = n('cx'),
        cy = n('cy'),
        rx = element.localName === 'circle' ? n('r') : n('rx'),
        ry = element.localName === 'circle' ? n('r') : n('ry');
      if (!(rx > 0 && ry > 0)) return null;
      return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Styles

function parseColor(value: string): { color: string; alpha: number } | null {
  const match = value.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/);
  if (!match) return value.startsWith('#') ? { color: value, alpha: 1 } : null;
  const hex = (c: string) =>
    Math.max(0, Math.min(255, Math.round(Number(c))))
      .toString(16)
      .padStart(2, '0');
  const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : Number(match[4]);
  return { color: '#' + hex(match[1]) + hex(match[2]) + hex(match[3]), alpha };
}

/** Gradients and patterns become their first colour (Office needs no references then). */
function paintOf(value: string, opacity: number, root: Element): Paint {
  if (!value || value === 'none' || opacity <= 0) return null;
  const reference = value.match(/url\(["']?#([^"')]+)["']?\)/);
  if (reference) {
    const stop = root.querySelector(`[id="${CSS.escape(reference[1])}"] stop`);
    const color = stop ? parseColor(getComputedStyle(stop).stopColor) : null;
    return color ? { color: color.color, opacity } : null;
  }
  const color = parseColor(value);
  return color && color.alpha * opacity > 0 ? { color: color.color, opacity: color.alpha * opacity } : null;
}

/** CSS `opacity` does not inherit; multiply it up to the root. */
function groupOpacity(element: Element, root: Element) {
  let opacity = 1;
  for (let node: Element | null = element; node && node !== root.parentElement; node = node.parentElement) {
    opacity *= Number(getComputedStyle(node).opacity) || 0;
  }
  return opacity;
}

/** Fonts every Office installation has; the browser measures with the same font so text keeps its place. */
export function officeFont(family: string) {
  const f = family.toLowerCase();
  if (/times|serif(?!-)|georgia|cambria/.test(f) && !/sans-serif/.test(f)) return 'Times New Roman';
  if (/courier|mono/.test(f)) return 'Courier New';
  if (/symbol/.test(f)) return 'Symbol';
  return 'Arial';
}

// ---------------------------------------------------------------------------------------------------------------
// Flattening

/**
 * Lays out `svg` in the page and returns its content as absolute items. The figure keeps the size of the root
 * element: width/height in mm when given so, otherwise in pt (the editor's own pictures). `margin` widens the
 * figure on every side, in the root's own units (so line ends at the edge are not cut off).
 */
export function flattenFigure(svg: string, margin = 0): Figure {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (parsed.localName !== 'svg' || parsed.querySelector('parsererror'))
    throw Error(label('Ungültige Zeichnung.', 'Invalid drawing.'));
  const box = (parsed.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box.length !== 4 || !(box[2] > 0 && box[3] > 0))
    throw Error(
      label('Die Zeichnung hat keine exportierbare Fläche.', 'The drawing has no area that can be exported.'),
    );
  const widthText = parsed.getAttribute('width') ?? '',
    heightText = parsed.getAttribute('height') ?? '';
  if (margin > 0) {
    // Keep the physical scale: width per viewBox unit stays as it was.
    const grow = (text: string, size: number) => {
      const value = parseFloat(text);
      return value > 0 ? String((value * (size + 2 * margin)) / size) + text.replace(/^[\d.]+/, '') : text;
    };
    parsed.setAttribute('width', grow(widthText, box[2]));
    parsed.setAttribute('height', grow(heightText, box[3]));
    box[0] -= margin;
    box[1] -= margin;
    box[2] += 2 * margin;
    box[3] += 2 * margin;
    parsed.setAttribute('viewBox', box.join(' '));
  }
  return flattenParsed(parsed, box);
}

function flattenParsed(parsed: Element, box: number[]): Figure {
  const widthText = parsed.getAttribute('width') ?? '',
    heightText = parsed.getAttribute('height') ?? '';
  const unit: Figure['unit'] = /mm$/.test(widthText) ? 'mm' : 'pt';
  const physical = (text: string, fallback: number) => {
    const value = parseFloat(text);
    if (!(value > 0)) return fallback;
    if (unit === 'mm') return value;
    return /pt$/.test(text)
      ? value
      : /px$|^[\d.]+$/.test(text)
        ? value * 0.75
        : /in$/.test(text)
          ? value * 72
          : /cm$/.test(text)
            ? (value / 2.54) * 72
            : value;
  };
  const width = physical(widthText, box[2]),
    height = physical(heightText, box[3]);

  // Lay out at viewBox size; figure units = viewBox units scaled to the physical size.
  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;contain:strict;width:4000px;height:4000px';
  const root = document.importNode(parsed, true) as unknown as SVGSVGElement;
  root.setAttribute('width', String(box[2]));
  root.setAttribute('height', String(box[3]));
  host.appendChild(root);
  document.body.appendChild(host);
  try {
    // Measure text with the font that the output will name.
    for (const text of Array.from(root.querySelectorAll('text, tspan')) as SVGElement[]) {
      text.style.fontFamily = officeFont(getComputedStyle(text).fontFamily);
      text.removeAttribute('font-family');
    }
    const toRoot = (root.getScreenCTM() ?? new DOMMatrix()).inverse();
    const fit: Matrix = [
      width / box[2],
      0,
      0,
      height / box[3],
      (-box[0] * width) / box[2],
      (-box[1] * height) / box[3],
    ];
    const items: FigureItem[] = [];
    const visit = (element: Element) => {
      if (SKIP.has(element.localName)) return;
      const style = getComputedStyle(element);
      if (style.display === 'none') return;
      if (element.localName === 'text') {
        if (style.visibility !== 'hidden') collectText(element as SVGTextElement, root, toRoot, fit, items);
        return;
      }
      const d = shapePath(element);
      if (d && style.visibility !== 'hidden') {
        const graphic = element as SVGGraphicsElement;
        const ctm = graphic.getScreenCTM();
        if (ctm) {
          const m = multiply(fit, fromDom(toRoot.multiply(ctm)));
          const opacity = groupOpacity(element, root);
          const fill = paintOf(style.fill, Number(style.fillOpacity) * opacity, root);
          const stroke = paintOf(style.stroke, Number(style.strokeOpacity) * opacity, root);
          const strokeWidth = (parseFloat(style.strokeWidth) || 0) * scaleOf(m);
          if (fill || (stroke && strokeWidth > 0)) {
            const segments = absolutePath(d);
            const out = segments
              .map(s =>
                s[0] === 'Z'
                  ? 'Z'
                  : s[0] === 'C'
                    ? 'C' + [s[1], s[2], s[3]].map(p => apply(m, p).map(num).join(' ')).join(' ')
                    : s[0] + apply(m, s[1]).map(num).join(' '),
              )
              .join('');
            if (out)
              items.push({
                kind: 'path',
                d: out,
                fill,
                evenOdd: style.fillRule === 'evenodd',
                stroke: strokeWidth > 0 ? stroke : null,
                strokeWidth,
                cap: (['round', 'square'].includes(style.strokeLinecap)
                  ? style.strokeLinecap
                  : 'butt') as PathItem['cap'],
                join: (['round', 'bevel'].includes(style.strokeLinejoin)
                  ? style.strokeLinejoin
                  : 'miter') as PathItem['join'],
                dash:
                  style.strokeDasharray === 'none'
                    ? []
                    : style.strokeDasharray
                        .split(/[\s,]+/)
                        .map(v => (parseFloat(v) || 0) * scaleOf(m))
                        .filter(v => v >= 0),
              });
          }
        }
      }
      for (const child of Array.from(element.children)) visit(child);
    };
    for (const child of Array.from(root.children)) visit(child);
    return { width, height, unit, items };
  } finally {
    host.remove();
  }
}

/** Splits a text element into runs of equal style along the measured glyph positions. */
function collectText(text: SVGTextElement, root: SVGSVGElement, toRoot: DOMMatrix, fit: Matrix, items: FigureItem[]) {
  const ctm = text.getScreenCTM();
  const count = text.getNumberOfChars();
  if (!ctm || !count) return;
  const m = multiply(fit, fromDom(toRoot.multiply(ctm))),
    scale = scaleOf(m);
  const rotate = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  // Which element styles each character (the text itself or a tspan).
  const owners: Element[] = [];
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  let content = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? '';
    content += value;
    for (let j = 0; j < value.length; j++) owners.push(node.parentElement ?? text);
  }
  if (content.length !== count) {
    // Collapsed white space: fall back to the rendered characters only.
    content = content.replace(/\s+/g, ' ').trim();
  }
  let run: { owner: Element; start: number; end: number; x: number; y: number } | null = null;
  const flush = () => {
    if (!run) return;
    const style = getComputedStyle(run.owner);
    const value = content.slice(run.start, run.end);
    if (value.trim() && style.visibility !== 'hidden') {
      const fill = paintOf(style.fill, Number(style.fillOpacity) * groupOpacity(run.owner, root), root);
      const at = apply(m, [run.x, run.y]);
      const advances: number[] = [];
      for (let j = run.start; j < run.end; j++) {
        const next = j + 1 < run.end ? text.getStartPositionOfChar(j + 1) : null;
        advances.push(
          (next
            ? Math.hypot(next.x - text.getStartPositionOfChar(j).x, next.y - text.getStartPositionOfChar(j).y)
            : text.getExtentOfChar(j).width) * scale,
        );
      }
      items.push({
        kind: 'text',
        x: at[0],
        y: at[1],
        text: value,
        advances,
        size: (parseFloat(style.fontSize) || 10) * scale,
        family: officeFont(style.fontFamily),
        bold: Number(style.fontWeight) >= 600 || style.fontWeight === 'bold',
        italic: style.fontStyle === 'italic' || style.fontStyle === 'oblique',
        fill,
        rotate,
      });
    }
    run = null;
  };
  for (let j = 0; j < Math.min(count, content.length); j++) {
    const position = text.getStartPositionOfChar(j);
    const owner = owners[j] ?? text;
    // A new run where the style changes or the text jumps (dx/dy, a new line, a superscript).
    if (run) {
      const previous = text.getStartPositionOfChar(j - 1),
        extent = text.getExtentOfChar(j - 1);
      const continues =
        owner === run.owner &&
        Math.abs(position.y - previous.y) < 1e-3 &&
        Math.abs(position.x - (previous.x + extent.width)) < Math.max(0.05, extent.width * 0.25);
      if (!continues) flush();
    }
    if (!run) run = { owner, start: j, end: j + 1, x: position.x, y: position.y };
    else run.end = j + 1;
  }
  flush();
}

// ---------------------------------------------------------------------------------------------------------------
// Output

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function paintAttributes(name: 'fill' | 'stroke', paint: Paint) {
  if (!paint) return ` ${name}="none"`;
  return ` ${name}="${paint.color}"` + (paint.opacity < 0.999 ? ` ${name}-opacity="${num(paint.opacity)}"` : '');
}

/**
 * Writes a figure as plain SVG 1.1: only <path> and <text>, absolute coordinates, one font name, no CSS.
 * (The desktop side adds the drawing itself as <metadata>, see desktop/figure-data.cjs.)
 */
export function figureSvg(figure: Figure) {
  const parts: string[] = [];
  for (const item of figure.items) {
    if (item.kind === 'path') {
      let attributes = paintAttributes('fill', item.fill);
      if (item.evenOdd) attributes += ' fill-rule="evenodd"';
      if (item.stroke) {
        attributes += paintAttributes('stroke', item.stroke) + ` stroke-width="${num(item.strokeWidth)}"`;
        if (item.cap !== 'butt') attributes += ` stroke-linecap="${item.cap}"`;
        if (item.join !== 'miter') attributes += ` stroke-linejoin="${item.join}"`;
        if (item.dash.length) attributes += ` stroke-dasharray="${item.dash.map(num).join(' ')}"`;
      }
      parts.push(`<path d="${item.d}"${attributes}/>`);
    } else {
      const rotate =
        Math.abs(item.rotate) > 0.01 ? ` transform="rotate(${num(item.rotate)} ${num(item.x)} ${num(item.y)})"` : '';
      parts.push(
        `<text x="${num(item.x)}" y="${num(item.y)}" font-family="${item.family}" font-size="${num(item.size)}"` +
          (item.bold ? ' font-weight="bold"' : '') +
          (item.italic ? ' font-style="italic"' : '') +
          paintAttributes('fill', item.fill) +
          rotate +
          ` xml:space="preserve">${esc(item.text)}</text>`,
      );
    }
  }
  const unit = figure.unit;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${num(figure.width)}${unit}" height="${num(figure.height)}${unit}" viewBox="0 0 ${num(figure.width)} ${num(figure.height)}">` +
    parts.join('') +
    '</svg>'
  );
}

/** Width and height of a figure in millimetres. */
export const figureMM = (figure: Figure) =>
  figure.unit === 'mm'
    ? { width: figure.width, height: figure.height }
    : { width: (figure.width * 25.4) / 72, height: (figure.height * 25.4) / 72 };

/** Free space around a copied drawing (pt), so line ends at the edge stay whole. */
export const COPY_MARGIN_PT = 1.5;

/** What window.studio.export and clipboardWrite take for a figure: flat SVG, its items and its size in mm. */
export function figureTransfer(svg: string, margin = 0) {
  const figure = flattenFigure(svg, margin);
  const { width, height } = figureMM(figure);
  return { figure, svg: figureSvg(figure), widthMM: width, heightMM: height };
}
