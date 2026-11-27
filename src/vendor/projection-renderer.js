/* Projection geometry is shared by the live preview and every export. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const D = root.ChemDraw || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const esc = D.esc,
    ink = '#20332c';
  const signed = value => {
    const n = ((((Number(value) + 180) % 360) + 360) % 360) - 180;
    return Math.abs(n + 180) < 1e-8 ? 180 : n;
  };
  const degrees = radians => signed((radians * 180) / Math.PI);
  const point = (angle, radius) => ({ x: 260 + Math.cos(angle) * radius, y: 205 - Math.sin(angle) * radius });
  const overlap = (a, b, gap = 8) =>
    a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
  let canvas;
  function width(text, font) {
    if (typeof document !== 'undefined') {
      canvas = canvas || document.createElement('canvas');
      const context = canvas.getContext('2d');
      context.font = `18px "${font.replace(/["\\]/g, '')}"`;
      return Math.max(16, context.measureText(String(text)).width) + 6;
    }
    return Math.max(16, String(text).length * 10) + 6;
  }
  function layoutNewman(result, font = 'Helvetica') {
    const labels = [],
      rays = [],
      pairs = [],
      groups = [],
      used = new Set();
    for (const side of ['front', 'back'])
      for (const ray of result[side + 'Rays'])
        rays.push({ ...ray, side, start: point(ray.angle, side === 'front' ? 0 : 42), end: point(ray.angle, 115) });
    for (const front of rays.filter(r => r.side === 'front')) {
      const back = rays
        .filter(r => r.side === 'back' && !used.has(r.index) && Math.abs(degrees(r.angle - front.angle)) < 22)
        .sort((a, b) => Math.abs(degrees(a.angle - front.angle)) - Math.abs(degrees(b.angle - front.angle)))[0];
      if (back) {
        used.add(back.index);
        groups.push({
          rows: [front, back],
          angle: front.angle + (signed(((back.angle - front.angle) * 180) / Math.PI) * Math.PI) / 360,
        });
      } else groups.push({ rows: [front], angle: front.angle });
    }
    for (const back of rays.filter(r => r.side === 'back' && !used.has(r.index)))
      groups.push({ rows: [back], angle: back.angle });
    const occupied = [];
    for (const group of groups) {
      const widths = group.rows.map(row => width(row.label, font)),
        gap = group.rows.length === 2 ? 22 : 0,
        w = widths.reduce((a, b) => a + b, 0) + gap,
        h = 28;
      const dx = Math.abs(Math.cos(group.angle)),
        dy = Math.abs(Math.sin(group.angle)),
        inset = Math.min(dx > 0.00001 ? w / (2 * dx) : Infinity, dy > 0.00001 ? h / (2 * dy) : Infinity);
      let radius = Math.max(148, 115 + inset + 12),
        p,
        box;
      // Pair nearly eclipsed annotations as front/back. Bonds themselves stay exact
      // and stop before the labels, avoiding the appearance of an extra atom chain.
      for (let attempt = 0; attempt < 12; attempt++) {
        p = point(group.angle, radius);
        box = { x: p.x - w / 2, y: p.y - h / 2, w, h };
        if (!occupied.some(other => overlap(box, other))) break;
        radius += 30;
      }
      occupied.push(box);
      let x = box.x;
      group.rows.forEach((row, i) => {
        const labelPoint = { x: x + widths[i] / 2, y: p.y };
        labels.push({ ...row, labelPoint, radius, box: { x, y: box.y, w: widths[i], h } });
        x += widths[i] + gap;
      });
      if (group.rows.length === 2) pairs.push({ x: box.x + widths[0] + gap / 2, y: p.y });
    }
    const minX = Math.min(0, ...labels.map(q => q.box.x - 15)),
      maxX = Math.max(520, ...labels.map(q => q.box.x + q.box.w + 15));
    const minY = Math.min(0, ...labels.map(q => q.box.y - 15)),
      maxY = Math.max(370, ...labels.map(q => q.box.y + q.box.h + 15));
    const extra = 43 + (pairs.length ? 22 : 0) + (result.unspecifiedCenters?.length ? 22 : 0);
    return {
      rays,
      labels,
      pairs,
      captionY: maxY + 22,
      legendY: maxY + 43,
      warningY: maxY + 43 + (pairs.length ? 22 : 0),
      viewBox: [minX, minY, maxX - minX, maxY - minY + extra],
    };
  }
  const number = value =>
    Number(value)
      .toFixed(5)
      .replace(/\.?0+$/, '') || '0';
  function svg(result, options = {}) {
    const font = options.font || 'Helvetica';
    const text = (value, x, y, size = 18, extra = '') =>
      `<text x="${number(x)}" y="${number(y)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(font)}" font-size="${size}" fill="${ink}" ${extra}>${esc(value).replace(/H([0-9]+)/g, 'H<tspan baseline-shift="sub" font-size="65%">$1</tspan>')}</text>`;
    const line = (a, b, size = 1.8) =>
      `<path d="M${number(a.x)},${number(a.y)} L${number(b.x)},${number(b.y)}" fill="none" stroke="${ink}" stroke-width="${size}" stroke-linecap="round"/>`;
    if (result.kind === 'fischer') {
      // D/L as taught (chemistry/projections.py, fischer_family): "L-Konfiguration (NH2 an C2 links)", or meso.
      const family = result.family
        ? result.family.letter === 'meso'
          ? 'meso-Form'
          : `${result.family.letter}-Konfiguration (${result.family.group} an C${result.family.locant} ${
              result.family.letter === 'D' ? 'rechts' : 'links'
            })`
        : '';
      if (result.chain?.rows?.length) {
        const { top, bottom, rows } = result.chain;
        const half = Math.max(
          140,
          ...rows.flatMap(q => [q.left.length * 10 + 63, q.right.length * 10 + 63]),
          top.length * 5 + 24,
          bottom.length * 5 + 24,
        );
        // The same frame as a single centre (520 × 395), so the lettering keeps its size whatever the chain length;
        // room on the left for each row's chain position and R/S.
        const end = 66 + 51 * (rows.length - 1),
          width = Math.max(520, 2 * half + 150),
          height = Math.max(395, end + 120),
          cx = width / 2;
        let content =
          line({ x: cx, y: 37 }, { x: cx, y: end + 26 }) +
          text(top, cx, 25, 19, 'data-projection-label="top"') +
          text(bottom, cx, end + 39, 19, 'data-projection-label="bottom"');
        rows.forEach((row, i) => {
          const y = 66 + 51 * i;
          content +=
            `<g data-fischer-centre="${row.number}">` +
            line({ x: cx - 50, y }, { x: cx + 50, y }) +
            text(row.left, cx - 58, y, 19, 'style="text-anchor:end" data-projection-label="left"') +
            text(row.right, cx + 58, y, 19, 'style="text-anchor:start" data-projection-label="right"') +
            text(
              `C${row.locant ?? row.number}${row.cip ? ' · ' + row.cip : ''}`,
              cx - half - 12,
              y,
              13,
              'style="text-anchor:end" fill-opacity="0.6" data-projection-label="position"',
            ) +
            '</g>';
        });
        content += text(['Fischer', family].filter(Boolean).join(' · '), cx, end + 76, 14);
        content += text('Horizontal nach vorn · vertikal nach hinten', cx, end + 100, 12);
        return D.svg(content, width, height);
      }
      let content = line({ x: 260, y: 92 }, { x: 260, y: 270 }) + line({ x: 150, y: 180 }, { x: 370, y: 180 });
      for (const [key, x, y] of [
        ['top', 260, 65],
        ['bottom', 260, 298],
        ['left', 100, 180],
        ['right', 420, 180],
      ])
        content += text(result.labels[key], x, y, 18, `data-projection-label="${key}"`);
      content += text(
        [
          `Fischer · ${result.element || 'C'}${result.locant ?? result.center}${result.cip ? ' (' + result.cip + ')' : ''}`,
          family,
        ]
          .filter(Boolean)
          .join(' · '),
        260,
        345,
        14,
      );
      content += text('Horizontal nach vorn · vertikal nach hinten', 260, 370, 12);
      return D.svg(content, 520, 395);
    }
    if (result.kind === 'newman') {
      const layout = layoutNewman(result, font);
      let content = '';
      for (const side of ['back', 'front']) {
        if (side === 'front')
          content += '<circle cx="260" cy="205" r="42" fill="white" stroke="' + ink + '" stroke-width="1.8"/>';
        for (const ray of layout.rays.filter(q => q.side === side))
          content += `<g class="projection-ray" data-side="${side}" data-ligand="${ray.index}" data-angle="${ray.angle}">${line(ray.start, ray.end, side === 'front' ? 2.4 : 1.8)}</g>`;
      }
      content += '<circle cx="260" cy="205" r="4" fill="' + ink + '"/>';
      for (const label of layout.labels)
        content += text(
          label.label,
          label.labelPoint.x,
          label.labelPoint.y,
          18,
          `data-projection-label="${label.side}-${label.index}" font-weight="${label.side === 'front' ? 600 : 400}" stroke="white" stroke-width="4" stroke-linejoin="round" paint-order="stroke"`,
        );
      for (const pair of layout.pairs) content += text('/', pair.x, pair.y, 16);
      const axis = `C${result.frontLocant ?? result.front} → C${result.backLocant ?? result.back}`,
        torsion = `θ = ${Number(result.torsionDegrees ?? 0).toFixed(1)}°`;
      content += text(
        `Newman · ${axis} · ${torsion} · ${result.geometry === 'conformer' ? 'Konformer' : 'idealisiert'}`,
        260,
        layout.captionY,
        13,
      );
      if (layout.pairs.length)
        content += text(tr('Gruppenpaare: vorn / hinten', 'Group pairs: front / back'), 260, layout.legendY, 12);
      if (result.unspecifiedCenters?.length)
        content += text(
          tr(
            `Konfiguration an ${result.unspecifiedCenters.length} Zentrum/Zentren nicht festgelegt`,
            `Configuration not defined at ${result.unspecifiedCenters.length} centre(s)`,
          ),
          260,
          layout.warningY,
          12,
        );
      return D.svg(content, 520, 420, layout.viewBox.join(' '));
    }
    if (result.kind === 'haworth') {
      // Ring corners in the textbook orientation (chemistry/projections.py, haworth()): ring O at the back right
      // (six-ring) or at the back (five-ring), C1 on the right, then clockwise; the three front bonds bold.
      // Deep enough that the inward substituents of back and front atoms (C5 down, C3 up) do not meet.
      const corners =
        result.size === 6
          ? [
              [330, 125],
              [400, 195],
              [330, 265],
              [190, 265],
              [120, 195],
              [190, 125],
            ]
          : [
              [260, 130],
              [375, 188],
              [325, 265],
              [195, 265],
              [145, 188],
            ];
      // Edges C1–C2, C2–C3 and C3–C4 face the viewer.
      const n = corners.length,
        front = new Set([1, 2, 3]);
      const at = i => ({ x: corners[i % n][0], y: corners[i % n][1] });
      let content = '';
      for (let i = 0; i < n; i++) {
        let a = at(i),
          b = at(i + 1);
        // Stop short of a ring heteroatom's letter.
        const trim = (p, q) => {
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          return { x: p.x + ((q.x - p.x) * 13) / d, y: p.y + ((q.y - p.y) * 13) / d };
        };
        if (result.ring[i].element !== 'C') a = trim(a, b);
        if (result.ring[(i + 1) % n].element !== 'C') b = trim(b, a);
        content += line(a, b, front.has(i) ? 5 : 1.8);
      }
      result.ring.forEach((row, i) => {
        const p = at(i);
        if (row.element !== 'C') content += text(row.element, p.x, p.y, 19, 'data-projection-label="ring"');
        for (const [key, sign] of [
          ['up', -1],
          ['down', 1],
        ]) {
          if (!row[key]) continue;
          content += line({ x: p.x, y: p.y + sign * 4 }, { x: p.x, y: p.y + sign * 36 });
          content += text(row[key], p.x, p.y + sign * 49, 18, `data-projection-label="${key}"`);
        }
      });
      const f = result.family;
      content += text(
        ['Haworth', f && [f.anomer, f.letter].filter(Boolean).join('-') + '-' + f.ring].filter(Boolean).join(' · '),
        260,
        360,
        14,
      );
      content += text('Vordere Ringbindungen fett · Substituenten oben oder unten', 260, 382, 12);
      return D.svg(content, 520, 400, '0 50 520 350');
    }
    // Chair and boat: the ring's shape already shows which bonds point up or down, so they are drawn as plain lines,
    // as in textbooks and ChemDraw. Wedges in a chair are ambiguous (two equatorial groups on opposite faces can both
    // come out hashed). The result's graph keeps its wedges for "Als Zeichnung übernehmen", where they carry the
    // configuration.
    const ring = result.kind === 'chair' || result.kind === 'boat';
    const graph = ring
      ? {
          ...result.graph,
          bonds: result.graph.bonds.map(b =>
            b.style === 'wedge' || b.style === 'hash' ? { ...b, style: 'plain' } : b,
          ),
        }
      : result.graph;
    const box = D.bounds(graph);
    return D.svg(
      D.graphSVG(graph, { ...options.graphOptions, stereoLabels: false }),
      520,
      380,
      `${box.x} ${box.y} ${box.w} ${box.h}`,
    );
  }
  const api = { svg, layoutNewman, signed, degrees, overlap };
  root.ProjectionDrawing = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
