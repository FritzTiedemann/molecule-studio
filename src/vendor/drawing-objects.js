/* Geometry adapted from Apache-2.0 Octet Draw; see licenses/octet/NOTICE.txt. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const G = root.StudioOctetGeometry || (typeof require !== 'undefined' ? require('./octet-geometry.js') : null);
  let lab = [],
    artwork;
  const groups = [
    {
      name: 'Formen und Klammern',
      items: [
        ['oval', 'Ellipse / Kreis'],
        ['rect', 'Rechteck'],
        ['rounded', 'Abgerundeter Rahmen'],
        ['brackets', 'Eckige Klammern'],
        ['parens', 'Runde Klammern'],
        ['braces', 'Geschweifte Klammern'],
      ],
    },
    {
      name: 'Linien und Pfeile',
      items: [
        ['line', 'Linie'],
        ['dashed', 'Gestrichelte Linie'],
        ['arc', 'Bogen'],
        ['dipole', 'Dipolpfeil'],
        ['nogo', 'Keine Reaktion'],
        ['block', 'Blockpfeil'],
      ],
    },
    {
      name: 'Schematische Orbitale',
      items: [
        ['orbital-s', 's-Orbital'],
        ['orbital-p', 'p-Orbital'],
        ['orbital-d', 'd-Orbital'],
        ['orbital-dz2', 'd(z²)-Orbital'],
        ['orbital-hybrid', 'Hybridorbital'],
        ['orbital-lobe', 'Orbitallappen'],
      ],
    },
    { name: 'Labor und Chromatographie', items: [['tlc', 'DC-Platte']] },
  ];
  const supports = o =>
    artwork?.supports(o) ||
    (o?.kind === 'symbol' &&
      typeof o.type === 'string' &&
      o.type.startsWith('gfx:') &&
      groups.some(g => g.items.some(([id]) => o.type === 'gfx:' + id)));
  function create(type, p, end, id) {
    const key = type.replace('gfx:', ''),
      asset = lab.find(a => a.id === key),
      orb = key.startsWith('orbital-'),
      linear = ['line', 'dashed', 'dipole', 'nogo', 'block', 'arc', 'bezier'].includes(key),
      w = orb ? 40 : asset ? Math.min(110, asset.width) : 100,
      h = orb || linear ? 0 : asset ? (asset.height / asset.width) * w : 90;
    return {
      id,
      kind: 'symbol',
      type,
      x: p.x,
      y: p.y,
      x2: end?.x ?? p.x + w,
      y2: end?.y ?? p.y + h,
      ...(key === 'caption' ? { text: 'Text' } : {}),
    };
  }
  const color = (value, fallback) => (/^#[a-fA-F0-9]{3,8}$/.test(value || '') ? value : fallback);
  function geometry(o) {
    const kind = o.type.slice(4),
      x = o.x,
      y = o.y,
      x2 = o.x2 ?? x + 100,
      y2 = o.y2 ?? y + 90,
      w = x2 - x,
      h = y2 - y,
      from = [x, -y],
      to = [x2, -y2],
      paths = [];
    const add = (points, fill = false, phase = false, dash = false) => paths.push({ points, fill, phase, dash });
    if (kind.startsWith('orbital-'))
      for (const p of G.orbitalPaths({ from, to, orbital: { shape: kind.slice(8) } }, 1)) add(p.path, true, p.second);
    else if (['rect', 'oval', 'rounded', 'brackets', 'parens', 'braces'].includes(kind))
      for (const p of G.shapePaths({ kind, from, to, side: o.side || 'both' }, 1, 40)) add(p, !!o.filled);
    else if (kind === 'tlc') {
      const left = Math.min(x, x2),
        top = Math.min(y, y2),
        width = Math.abs(w),
        height = Math.abs(h),
        lanes = Math.max(1, Math.min(8, o.lanes || 3)),
        origin = top + height * 0.88,
        front = top + height * 0.1;
      add([
        [left, top],
        [left + width, top],
        [left + width, top + height],
        [left, top + height],
        [left, top],
      ]);
      add(
        [
          [left, origin],
          [left + width, origin],
        ],
        false,
        false,
        true,
      );
      add(
        [
          [left, front],
          [left + width, front],
        ],
        false,
        false,
        true,
      );
      const spots = o.spots || [
        { lane: 0, rf: 0.62 },
        { lane: 1, rf: 0.62 },
        { lane: 1, rf: 0.3 },
        { lane: 2, rf: 0.3 },
      ];
      for (const q of spots) {
        if (q.lane < 0 || q.lane >= lanes || q.rf < 0 || q.rf > 1) continue;
        const cx = left + (width * (q.lane + 0.5)) / lanes,
          cy = origin - (origin - front) * q.rf;
        add(
          Array.from({ length: 33 }, (_, i) => [
            cx + Math.min(9, (width / lanes) * 0.27) * Math.cos((i * Math.PI) / 16),
            cy + 4 * Math.sin((i * Math.PI) / 16),
          ]),
          true,
        );
      }
    } else if (kind === 'arc') {
      const cx = (x + x2) / 2,
        cy = (y + y2) / 2 + (o.bend ?? -45);
      add(
        Array.from({ length: 33 }, (_, i) => {
          const t = i / 32,
            u = 1 - t;
          return [u * u * x + 2 * u * t * cx + t * t * x2, u * u * y + 2 * u * t * cy + t * t * y2];
        }),
      );
    } else if (['line', 'dashed', 'dipole', 'nogo', 'block'].includes(kind)) {
      const length = Math.hypot(w, h) || 1,
        ux = w / length,
        uy = h / length,
        px = -uy,
        py = ux,
        H = Math.min(12, length * 0.25);
      if (kind === 'block') {
        for (const p of G.arrowShapes({ kind: 'block', from, to }, { line: 1.5, bold: 3, bond: 40 }, 1)) add(p, true);
      } else {
        add(
          [
            [x, y],
            [x2, y2],
          ],
          false,
          false,
          kind === 'dashed',
        );
        if (['dipole', 'nogo'].includes(kind))
          add([
            [x2 - ux * H + px * H * 0.45, y2 - uy * H + py * H * 0.45],
            [x2, y2],
            [x2 - ux * H - px * H * 0.45, y2 - uy * H - py * H * 0.45],
          ]);
        if (kind === 'dipole')
          add([
            [x + ux * 5 + px * 6, y + uy * 5 + py * 6],
            [x + ux * 5 - px * 6, y + uy * 5 - py * 6],
          ]);
        if (kind === 'nogo') {
          const cx = (x + x2) / 2,
            cy = (y + y2) / 2;
          add([
            [cx - 8, cy - 8],
            [cx + 8, cy + 8],
          ]);
          add([
            [cx - 8, cy + 8],
            [cx + 8, cy - 8],
          ]);
        }
      }
    } else {
      const asset = lab.find(a => a.id === kind);
      if (asset)
        for (const p of asset.paths)
          add(
            p.points.map(([u, v]) => [x + u * w, y + v * h]),
            p.fill,
          );
    }
    const angle = ((o.rotation || 0) * Math.PI) / 180,
      c = Math.cos(angle),
      s = Math.sin(angle);
    if (angle)
      for (const p of paths)
        p.points = p.points.map(([a, b]) => [x + (a - x) * c - (b - y) * s, y + (a - x) * s + (b - y) * c]);
    return paths;
  }
  function bounds(o) {
    if (artwork?.supports(o)) return artwork.bounds(o);
    const p = geometry(o).flatMap(p => p.points);
    if (!p.length) return { x: o.x, y: o.y, w: 10, h: 10 };
    const pad = Math.max(4, Number(o.lineWidth) || 1.5),
      x = Math.min(...p.map(p => p[0])) - pad,
      y = Math.min(...p.map(p => p[1])) - pad;
    return { x, y, w: Math.max(...p.map(p => p[0])) - x + pad, h: Math.max(...p.map(p => p[1])) - y + pad };
  }
  function render(o) {
    if (artwork?.supports(o)) return artwork.render(o);
    const ink = color(o.ink, '#162927'),
      line = Math.max(0.4, Math.min(8, Number(o.lineWidth) || 1.5));
    return geometry(o)
      .map(
        p =>
          '<path d="' +
          p.points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(3) + ',' + y.toFixed(3)).join(' ') +
          (p.fill ? ' Z' : '') +
          '" fill="' +
          (p.fill
            ? o.type.startsWith('gfx:orbital-')
              ? p.phase
                ? color(o.phaseColor, '#df8f64')
                : color(o.fillColor, '#7db7ce')
              : color(o.fillColor, ink)
            : 'none') +
          '" stroke="' +
          ink +
          '" stroke-width="' +
          line +
          '" stroke-linejoin="round" stroke-linecap="round"' +
          (p.dash ? ' stroke-dasharray="5 4"' : '') +
          '/>',
      )
      .join('');
  }
  function hit(o, p) {
    const b = bounds(o);
    return p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h;
  }
  function handles(o) {
    if (o.type === 'gfx:caption') return {};
    const angle = ((o.rotation || 0) * Math.PI) / 180,
      dx = o.x2 - o.x,
      dy = o.y2 - o.y;
    return {
      start: { x: o.x, y: o.y },
      end: {
        x: o.x + dx * Math.cos(angle) - dy * Math.sin(angle),
        y: o.y + dx * Math.sin(angle) + dy * Math.cos(angle),
      },
    };
  }
  function resize(o, which, p) {
    const world = handles(o).end,
      angle = (-(o.rotation || 0) * Math.PI) / 180;
    if (which === 'start') {
      o.x = p.x;
      o.y = p.y;
      p = world;
    }
    const dx = p.x - o.x,
      dy = p.y - o.y;
    o.x2 = o.x + dx * Math.cos(angle) - dy * Math.sin(angle);
    o.y2 = o.y + dx * Math.sin(angle) + dy * Math.cos(angle);
  }
  function setArtwork(adapter) {
    artwork = adapter;
    groups[0].items.push(['polymer', 'Wiederholungsklammer'], ['table', 'Tabelle'], ['caption', 'Textfeld']);
    groups[1].items.push(['bezier', tr('Bézier-Kurve', 'Bézier curve')]);
  }
  const api = {
    groups,
    supports,
    create,
    geometry,
    bounds,
    render,
    hit,
    handles,
    resize,
    setArtwork,
    setLab: items => {
      lab = items;
      groups[3].items = [['tlc', 'DC-Platte'], ...items.map(a => [a.id, a.name])];
    },
  };
  root.StudioObjects = api;
  if (typeof module !== 'undefined') {
    module.exports = api;
    api.setLab(require('./octet-lab.json'));
  }
})(typeof window !== 'undefined' ? window : globalThis);
