/* Nonbonding electrons are calculated locally; the visibility policy is presentation only. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const cache = new WeakMap(),
    recent = new Map();
  const key = g =>
    JSON.stringify({
      a: g.atoms.map(a => [
        a.id,
        a.element,
        a.charge || 0,
        a.isotope || 0,
        a.radicals || 0,
        a.explicitHs || 0,
        !!a.noImplicit,
      ]),
      b: g.bonds.map(b => [b.a, b.b, b.order, b.kind || 'covalent']),
    });
  const shown = (g, id) =>
    g.presentation?.electronAtoms?.[id] === 'show' ||
    (g.presentation?.electronAtoms?.[id] !== 'hide' && !!g.presentation?.nonbonding);
  const wanted = g =>
    !!g.presentation?.nonbonding || Object.values(g.presentation?.electronAtoms || {}).includes('show');
  function data(g) {
    if (!g?.atoms.length || !wanted(g)) return null;
    const stamp = key(g),
      old = cache.get(g);
    if (old?.key === stamp) return old.data || null;
    if (recent.has(stamp)) {
      const record = recent.get(stamp);
      cache.set(g, record);
      return record.data || null;
    }
    const record = { key: stamp, pending: true };
    cache.set(g, record);
    if (typeof chem !== 'function') return null;
    if (recent.size >= 64) recent.delete(recent.keys().next().value);
    recent.set(stamp, record);
    record.promise = chem('nonbondingElectrons', { graph: JSON.parse(JSON.stringify(g)) })
      .then(result => {
        record.data = result.atoms;
        record.pending = false;
        root.dispatchEvent(new Event('studio-electrons'));
      })
      .catch(error => {
        record.pending = false;
        record.error = error.message || String(error);
        root.dispatchEvent(new Event('studio-electrons'));
      });
    return null;
  }
  function layout(g, labels, counts, policy = g, opts = {}) {
    const s = labels.s,
      scale = s.size / 17.5,
      radius = 1.45 * scale,
      spread = 2.5 * scale,
      items = [],
      boxes = [];
    const map = new Map(g.atoms.map(a => [a.id, a])),
      byid = new Map(labels.items.map(q => [q.a.id, q]));
    const glyphs = labels.items.flatMap(q => q.glyphBoxes),
      segments = g.bonds.map(b => [map.get(b.a), map.get(b.b), b]).filter(q => q.every(Boolean));
    for (const a of g.atoms) {
      if (opts.atomMaps && a.atomMap && (!opts.atomMapNumbers || opts.atomMapNumbers.includes(a.atomMap)))
        glyphs.push({ x: a.x - 12, y: a.y + 12, w: String(a.atomMap).length * 7 + 4, h: 16 });
      if (opts.stereoLabels && a.cip) glyphs.push({ x: a.x + 8, y: a.y - 30, w: 18, h: 14 });
    }
    const distance = (p, a, b) => {
      const dx = b.x - a.x,
        dy = b.y - a.y,
        t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    };
    const rectDist = (p, b) =>
      Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
    for (const atom of g.atoms) {
      if (atom.displayHidden || atom.displayAlias) continue;
      const id = atom.id,
        count = counts?.[id],
        pairs = shown(policy, id) && count?.supported ? count.pairs : 0;
      const units = [
        ...Array.from({ length: pairs }, (_, i) => ({ size: 2, key: 'pair' + i })),
        ...Array.from({ length: atom.radicals || 0 }, (_, i) => ({ size: 1, key: 'radical' + i })),
      ].sort(
        (a, b) =>
          Number(!!root.StudioMarks?.position(policy, id, b.key)) -
          Number(!!root.StudioMarks?.position(policy, id, a.key)),
      );
      const q = byid.get(atom.id),
        cx = q?.x ?? atom.x,
        cy = q?.y ?? atom.y;
      if (!units.length) continue;
      const candidates = size => {
        const choices = [];
        for (let k = 0; k < 72; k++) {
          const angle = (k * Math.PI) / 36,
            ux = Math.cos(angle),
            uy = Math.sin(angle);
          for (const extra of [0, 6, 12, 20]) {
            const base = s.size * 0.8 + extra * scale,
              center = { x: cx + ux * base, y: cy + uy * base },
              dots =
                size === 2
                  ? [-1, 1].map(sign => ({ x: center.x - uy * spread * sign, y: center.y + ux * spread * sign }))
                  : [center],
              samples = size === 2 ? [...dots, center] : dots;
            let penalty = extra * 0.5 + (size === 2 && k % 18 !== 0 ? 35 : 0) + k * 0.00001;
            for (const point of samples) {
              for (const box of glyphs) penalty += Math.max(0, radius + 3 * scale - rectDist(point, box)) ** 2 * 1000;
              for (const [a, b, edge] of segments) {
                if (['ionic', 'hydrogen'].includes(edge.kind)) continue;
                const reach = edge.order === 3 ? s.gap : edge.order === 2 ? s.gap / 2 : 0,
                  clearance = Math.max(4 * scale, reach + radius + 2 * scale);
                penalty += Math.max(0, clearance - distance(point, a, b)) ** 2 * 300;
              }
              for (const previous of items)
                for (const dot of previous.dots)
                  penalty += Math.max(0, 8 * scale - Math.hypot(point.x - dot.x, point.y - dot.y)) ** 2 * 1000;
            }
            for (const other of g.atoms)
              if (other.id !== id && !other.displayHidden && other.element !== 'H') {
                const d = Math.hypot(center.x - other.x, center.y - other.y);
                penalty += Math.max(0, base + 3 * scale - d) ** 2 * 200;
              }
            choices.push({ dots, center, base, angle, penalty, atom: id, kind: size === 2 ? 'pair' : 'radical' });
          }
        }
        return choices.sort((a, b) => a.penalty - b.penalty).slice(0, 72);
      };
      const choices = new Map([...new Set(units.map(u => u.size))].map(size => [size, candidates(size)]));
      let beam = [{ cost: 0, chosen: [] }];
      for (const unit of units) {
        const { size, key } = unit,
          manual = root.StudioMarks?.position(policy, id, key);
        let list = choices.get(size);
        if (manual) {
          const center = { x: atom.x + manual.dx, y: atom.y + manual.dy },
            angle = Math.atan2(manual.dy, manual.dx),
            ux = Math.cos(angle),
            uy = Math.sin(angle),
            dots =
              size === 2
                ? [-1, 1].map(sign => ({ x: center.x - uy * spread * sign, y: center.y + ux * spread * sign }))
                : [center];
          list = [
            {
              dots,
              center,
              base: Math.hypot(manual.dx, manual.dy),
              angle,
              penalty: 0,
              atom: id,
              kind: size === 2 ? 'pair' : 'radical',
            },
          ];
        }
        const next = [];
        for (const state of beam)
          for (const candidate of list) {
            const choice = { ...candidate, key };

            let cost = state.cost + choice.penalty;
            for (const old of state.chosen) {
              const delta = Math.abs(
                Math.atan2(Math.sin(choice.angle - old.angle), Math.cos(choice.angle - old.angle)),
              );
              cost += Math.max(0, Math.PI / 3 - delta) ** 2 * 100000;
              cost += Math.abs(choice.base - old.base) * 0.3;
              for (const p of choice.dots)
                for (const q of old.dots) cost += Math.max(0, 8 * scale - Math.hypot(p.x - q.x, p.y - q.y)) ** 2 * 1000;
            }
            next.push({ cost, chosen: [...state.chosen, choice] });
          }
        beam = next.sort((a, b) => a.cost - b.cost).slice(0, 32);
      }
      for (const best of beam[0]?.chosen || []) {
        items.push(best);
        for (const p of best.dots) boxes.push({ x: p.x - radius, y: p.y - radius, w: 2 * radius, h: 2 * radius });
      }
    }
    return { items, boxes, radius };
  }
  async function ready(g) {
    if (!wanted(g) || !g.atoms.length) return;
    data(g);
    const record = cache.get(g);
    await record?.promise;
    if (key(g) !== record?.key)
      throw Error(
        tr(
          'Die Struktur wurde während der Elektronenberechnung verändert.',
          'The structure changed during the electron calculation.',
        ),
      );
    if (record?.error) throw Error(record.error);
  }
  const api = { key, shown, wanted, data, layout, ready, status: g => cache.get(g) };
  root.ElectronView = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
