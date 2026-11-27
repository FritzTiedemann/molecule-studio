(function (root) {
  'use strict';
  const stamp = g =>
    JSON.stringify({
      a: g.atoms.map(a => [
        a.id,
        a.element,
        a.charge || 0,
        a.isotope || 0,
        a.explicitHs || 0,
        !!a.noImplicit,
        a.radicals || 0,
      ]),
      b: g.bonds.map(b => [b.a, b.b, b.order, b.kind || 'covalent']),
    });
  const roman = value => {
    if (value === 0) return '±0';
    let n = Math.abs(value),
      s = '';
    for (const [v, t] of [
      [10, 'X'],
      [9, 'IX'],
      [5, 'V'],
      [4, 'IV'],
      [1, 'I'],
    ])
      while (n >= v) {
        s += t;
        n -= v;
      }
    return (value < 0 ? '−' : '+') + s;
  };
  function layout(g, labels) {
    const policy = g.presentation?.oxidation;
    if (!labels.oxidationActive) return [];
    const placed = [];
    for (const q of labels.items.flatMap(q => {
      const out = q.oxidation ? [q] : [];
      if (q.hydrogenOxidation) {
        const side = q.side,
          hx =
            side === 'left'
              ? q.x - q.ew / 2 - q.iw - 3 - q.hw / 2
              : side === 'right'
                ? q.x + q.ew / 2 + 3 + q.hw / 2
                : q.x,
          hy = side === 'top' ? q.y - labels.s.size * 1.15 : side === 'bottom' ? q.y + labels.s.size * 1.15 : q.y;
        out.push({
          ...q,
          a: { ...q.a, id: q.a.id + '__labelH' },
          x: hx,
          y: hy,
          ew: q.hw,
          charge: '',
          oxidation: q.hydrogenOxidation,
        });
      }
      return out;
    })) {
      const size = labels.s.size * 0.55,
        w = q.oxidation.length * size * 0.6;
      let best = null;
      for (let row = 0; row < 5; row++) {
        const box = {
          x: q.x + q.ew / 2 + 3,
          y: q.y - labels.s.size * ((q.charge ? 1.65 : 0.95) + row * 0.2),
          w,
          h: size,
        };
        let score = row;
        for (const edge of g.bonds) {
          const a = g.atoms.find(a => a.id === edge.a),
            b = g.atoms.find(a => a.id === edge.b);
          for (let t = 0.02; t < 1; t += 0.02) {
            const x = a.x + (b.x - a.x) * t,
              y = a.y + (b.y - a.y) * t;
            if (x > box.x - 3 && x < box.x + box.w + 3 && y > box.y - 3 && y < box.y + box.h + 3) score += 100;
          }
        }
        for (const rect of [...labels.items.flatMap(item => item.glyphBoxes), ...placed.map(item => item.box)])
          if (
            box.x < rect.x + rect.w + 2 &&
            box.x + box.w > rect.x - 2 &&
            box.y < rect.y + rect.h + 2 &&
            box.y + box.h > rect.y - 2
          )
            score += 1000;
        if (!best || score < best.score) best = { score, box };
      }
      placed.push({ atom: q.a.id, value: q.oxidation, size, box: best.box });
    }
    return placed;
  }
  function partialLayout(g, labels, electrons) {
    const p = g.presentation?.partialCharges;
    if (!p || p.visible === false) return [];
    const current = p.stamp === stamp(g),
      placed = [],
      obstacles = [
        ...labels.items.flatMap(q => q.glyphBoxes),
        ...(electrons?.boxes || []),
        ...layout(g, labels).map(q => q.box),
      ];
    for (const a of labels.graph?.atoms || g.atoms) {
      if (a.displayHidden) continue;
      const manual = p.manual?.[a.id],
        q = current
          ? a.displayOwner && a.element === 'H'
            ? p.hydrogenValues?.[a.displayOwner]?.[a.displayHydrogenIndex]
            : p.values?.[a.id]
          : undefined;
      const eligible =
        !p.eligible ||
        (a.displayOwner && a.element === 'H'
          ? g.atoms.find(v => v.id === a.displayOwner)?.element !== 'C'
          : p.eligible.includes(a.id));
      const placement = p.labels?.[a.id];
      if (placement?.visible === false) continue;
      const value =
        manual === 'hidden'
          ? ''
          : manual === '+'
            ? 'δ+'
            : manual === '-'
              ? 'δ−'
              : typeof manual === 'number'
                ? 'δ ' + manual.toFixed(3)
                : typeof q === 'number' &&
                    (placement?.visible || p.mode === 'number' || (eligible && Math.abs(q) >= 0.025))
                  ? p.mode === 'number'
                    ? 'δ ' + q.toFixed(3)
                    : q > 0
                      ? 'δ+'
                      : 'δ−'
                  : '';
      if (!value) continue;
      const size = labels.s.size * 0.5 * (placement?.scale ?? 1),
        w = Math.max(size, value.length * size * 0.62),
        label = labels.items.find(q => q.a.id === a.id),
        radius = Math.max(15, labels.s.size * 0.95, label ? Math.max(label.box.w, label.box.h) / 2 + size : 0);
      let best;
      for (let row = 0; row < 3; row++)
        for (let j = 0; j < 12; j++) {
          const t = -Math.PI / 2 + (j * Math.PI) / 6,
            r = radius + row * size * 0.8,
            box = { x: a.x + Math.cos(t) * r - w / 2, y: a.y + Math.sin(t) * r - size / 2, w, h: size };
          let score = row * 10 + j * 0.04;
          for (const o of [...obstacles, ...placed.map(x => x.box)])
            if (box.x < o.x + o.w + 3 && box.x + box.w > o.x - 3 && box.y < o.y + o.h + 3 && box.y + box.h > o.y - 3)
              score += 1000;
          for (const edge of g.bonds) {
            const b = g.atoms.find(v => v.id === edge.a),
              c = g.atoms.find(v => v.id === edge.b);
            for (let f = 0.1; f < 1; f += 0.1) {
              const x = b.x + (c.x - b.x) * f,
                y = b.y + (c.y - b.y) * f;
              if (x > box.x - 2 && x < box.x + w + 2 && y > box.y - 2 && y < box.y + size + 2) score += 50;
            }
          }
          if (!best || score < best.score) best = { score, box };
        }
      const pos = root.StudioMarks?.position(g, a.id, 'partial');
      if (pos) best.box = { x: a.x + pos.dx - w / 2, y: a.y + pos.dy - size / 2, w, h: size };
      if (placement?.offset) {
        best.box.x += 40 * placement.offset[0];
        best.box.y -= 40 * placement.offset[1];
      }
      placed.push({ atom: a.id, value: value.replace('-', '−'), size, box: best.box });
    }
    return placed;
  }
  root.StudioAnnotations = { stamp, roman, layout, partialLayout };
  if (typeof module !== 'undefined') module.exports = root.StudioAnnotations;
})(typeof window !== 'undefined' ? window : globalThis);
