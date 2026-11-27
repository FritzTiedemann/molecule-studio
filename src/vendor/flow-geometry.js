/* Electron-flow endpoints refer to chemical atoms/bonds, not frozen screen coordinates. */
(function (root) {
  'use strict';
  function raw(r, ref) {
    if (Array.isArray(ref?.between) && ref.between.length === 2 && !ref.between.some(q => q.between)) {
      const points = ref.between.map(q => raw(r, q));
      if (!points.every(Boolean)) return null;
      const p = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
      if (ref.clearance) {
        const centers = ref.between.map(q => raw(r, { ...q, radical: false })),
          dx = p.x - (centers[0].x + centers[1].x) / 2,
          dy = p.y - (centers[0].y + centers[1].y) / 2,
          l = Math.hypot(dx, dy) || 1;
        p.x += (dx / l) * ref.clearance;
        p.y += (dy / l) * ref.clearance;
      }
      return p;
    }
    const o = r.objects.find(o => o.id === ref?.objectId && o.kind === 'molecule');
    if (!o) return null;
    let p;
    if (ref.atom) {
      p = o.graph.atoms.find(a => a.id === ref.atom);
      if (p && ref.radical) {
        const opts = {
            ...(root.MoleculeRenderOptions?.() || {}),
            atomMaps: !!r.showAtomMaps,
            atomMapNumbers: r.atomMapScope === 'reactive' ? r.mechanism?.reactiveMaps : null,
          },
          layout = root.ChemDraw.depictionLayout(o.graph, opts),
          dot = layout.electrons?.items.find(u => u.atom === ref.atom && u.kind === 'radical')?.dots?.[0];
        if (dot) p = dot;
      }
    } else if (ref.bond) {
      const b = o.graph.bonds.find(b => b.id === ref.bond),
        a = b && o.graph.atoms.find(a => a.id === b.a),
        z = b && o.graph.atoms.find(a => a.id === b.b);
      if (a && z) p = { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 };
    }
    return p ? { o, x: o.x + p.x * (o.scale || 1), y: o.y + p.y * (o.scale || 1) } : null;
  }
  function endpoint(r, ref, other, start, opts = {}) {
    const p = raw(r, ref);
    if (!p) return null;
    if (!ref.atom) return p;
    const scale = p.o.scale || 1,
      layout = root.ChemDraw.depictionLayout(p.o.graph, opts),
      label = layout.items.find(q => q.a.id === ref.atom),
      lx = (other.x - p.o.x) / scale,
      ly = (other.y - p.o.y) / scale;
    if (start && (ref.electron || ref.radical)) {
      const units = (layout.electrons?.items || []).filter(
        u => u.atom === ref.atom && u.kind === (ref.radical ? 'radical' : 'pair'),
      );
      const centers = units.map((u, index) => ({
        index,
        x: u.dots.reduce((s, d) => s + d.x, 0) / u.dots.length,
        y: u.dots.reduce((s, d) => s + d.y, 0) / u.dots.length,
      }));
      if (centers.length) {
        let chosen = centers.find(q => q.index === ref.pairIndex);
        if (!chosen) {
          centers.sort((a, b) => Math.hypot(a.x - lx, a.y - ly) - Math.hypot(b.x - lx, b.y - ly));
          chosen = centers[0];
          ref.pairIndex = chosen.index;
        }
        return { x: p.o.x + chosen.x * scale, y: p.o.y + chosen.y * scale };
      }
    }
    const atom = p.o.graph.atoms.find(a => a.id === ref.atom),
      dx = lx - atom.x,
      dy = ly - atom.y,
      length = Math.hypot(dx, dy) || 1,
      ux = dx / length,
      uy = dy / length,
      pad = root.StudioPresentation.clipDistance(atom, ux, uy, label?.glyphBoxes, length) + (start ? 6 : 4);
    return { x: p.x + ux * pad * scale, y: p.y + uy * pad * scale };
  }
  function valid(r, flow) {
    return (
      !!flow &&
      ['start', 'end'].every(
        k =>
          flow[k] &&
          typeof flow[k].objectId === 'string' &&
          ((typeof flow[k].atom === 'string') !== (typeof flow[k].bond === 'string') ||
            (Array.isArray(flow[k].between) && flow[k].between.length === 2)) &&
          !!raw(r, flow[k]),
      )
    );
  }
  function sync(r, opts = {}) {
    opts = {
      ...opts,
      atomMaps: !!r.showAtomMaps,
      atomMapNumbers:
        r.atomMapScope === 'reactive' && Array.isArray(r.mechanism?.reactiveMaps) ? r.mechanism.reactiveMaps : null,
    };
    if (!opts.preserveInvalid) r.objects = r.objects.filter(o => !o.flow || valid(r, o.flow));
    for (const o of r.objects) {
      if (o.anchor) {
        const p = raw(r, o.anchor);
        if (p) {
          o.x = p.x + (o.anchor.dx || 0);
          o.y = p.y + (o.anchor.dy || 0);
        } else delete o.anchor;
      }
      if (!o.flow || !valid(r, o.flow)) continue;
      if (o.flow.electrons === 1 || o.flow.electrons === 2) o.type = o.flow.electrons === 1 ? 'fishhook' : 'electron';
      const a = raw(r, o.flow.start),
        b = raw(r, o.flow.end),
        start = endpoint(r, o.flow.start, b, true, opts),
        end = endpoint(r, o.flow.end, a, false, opts);
      o.x = start.x;
      o.y = start.y;
      o.x2 = end.x;
      o.y2 = end.y;
    }
  }
  function rekey(o, map) {
    if (o.anchor) {
      if (map[o.anchor.objectId]) o.anchor.objectId = map[o.anchor.objectId];
      else delete o.anchor;
    }
    if (!o.flow) return;
    const a = map[o.flow.start.objectId],
      b = map[o.flow.end.objectId];
    if (!a || !b) {
      delete o.flow;
      return;
    }
    o.flow.start.objectId = a;
    o.flow.end.objectId = b;
    for (const ref of [o.flow.start, o.flow.end])
      if (ref.between)
        for (const child of ref.between) {
          if (!map[child.objectId]) {
            delete o.flow;
            return;
          }
          child.objectId = map[child.objectId];
        }
  }
  const api = { raw, valid, sync, rekey };
  root.StudioFlow = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
