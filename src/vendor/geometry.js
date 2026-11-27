/* Pure transformations and explicit atom fusion. No UI state or native calls. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const copy = g => JSON.parse(JSON.stringify(g));
  const valence = { H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1 };
  function compatible(g, a, b) {
    if (
      !a ||
      !b ||
      a.id === b.id ||
      a.element !== b.element ||
      a.charge ||
      b.charge ||
      a.radicals ||
      b.radicals ||
      (a.isotope !== b.isotope && (+a.isotope || 0) !== (+b.isotope || 0)) ||
      a.explicitHs ||
      b.explicitHs
    )
      return false;
    if (
      [a, b].some(
        p =>
          (p.chiral && p.chiral !== 'CHI_UNSPECIFIED') ||
          g.bonds.some(e => e.a === p.id && e.order === 1 && ['wedge', 'hash'].includes(e.style)),
      )
    )
      return false;
    const used = g.bonds
      .filter(e => [a.id, b.id].includes(e.a) || [a.id, b.id].includes(e.b))
      .reduce((s, e) => s + e.order, 0);
    return !!valence[a.element] && used <= valence[a.element] && used > 0;
  }
  function mergeAtoms(graph, movingId, fixedId, movingIds) {
    const g = copy(graph),
      a = g.atoms.find(a => a.id === movingId),
      b = g.atoms.find(a => a.id === fixedId);
    if (!compatible(g, a, b))
      throw Error(
        tr(
          'Diese Atomstellen können nicht eindeutig verschmolzen werden. Gleiche ungeladene Elemente ohne festgelegtes Stereozentrum wählen.',
          'These atom positions cannot be fused unambiguously. Choose the same uncharged elements without a defined stereocentre.',
        ),
      );
    const ids = new Set(movingIds),
      dx = b.x - a.x,
      dy = b.y - a.y;
    for (const p of g.atoms)
      if (ids.has(p.id)) {
        p.x += dx;
        p.y += dy;
      }
    const remap = id => (id === a.id ? b.id : id);
    g.bonds = g.bonds.map(e => ({
      ...e,
      a: remap(e.a),
      b: remap(e.b),
      ...(e.stereoAtoms ? { stereoAtoms: e.stereoAtoms.map(remap) } : {}),
    }));
    const seen = new Set();
    for (const e of g.bonds) {
      const key = [e.a, e.b].sort().join('|');
      if (e.a === e.b || seen.has(key))
        throw Error(tr('Beim Andocken würde eine doppelte Kante entstehen.', 'Docking would create a duplicate edge.'));
      seen.add(key);
    }
    g.atoms = g.atoms.filter(p => p.id !== a.id);
    delete b.displayHs;
    delete b.cip;
    b.radicals = 0;
    b.chiral = 'CHI_UNSPECIFIED';
    if (g.presentation) {
      if (g.presentation.electronAtoms) {
        if (g.presentation.electronAtoms[a.id] && !g.presentation.electronAtoms[b.id])
          g.presentation.electronAtoms[b.id] = g.presentation.electronAtoms[a.id];
        delete g.presentation.electronAtoms[a.id];
      }
      if (g.presentation.markPositions) {
        if (g.presentation.markPositions[a.id] && !g.presentation.markPositions[b.id])
          g.presentation.markPositions[b.id] = g.presentation.markPositions[a.id];
        delete g.presentation.markPositions[a.id];
      }
      if (g.presentation.aromaticCircles)
        g.presentation.aromaticCircles = g.presentation.aromaticCircles.map(ids => [
          ...new Set(ids.map(id => (id === a.id ? b.id : id))),
        ]);
      g.presentation.viewMode = '2d';
      if (g.presentation.atomLabels?.[a.id] && !g.presentation.atomLabels[b.id])
        g.presentation.atomLabels[b.id] = g.presentation.atomLabels[a.id];
      if (g.presentation.atomLabels) delete g.presentation.atomLabels[a.id];
    }
    return g;
  }
  function center(atoms) {
    return atoms.length
      ? { x: atoms.reduce((n, a) => n + a.x, 0) / atoms.length, y: atoms.reduce((n, a) => n + a.y, 0) / atoms.length }
      : { x: 0, y: 0 };
  }
  function rotatePoints(atoms, degrees, pivot = center(atoms)) {
    if (!Number.isFinite(degrees) || Math.abs(degrees) > 3600)
      throw Error('Einen Drehwinkel zwischen −3600° und 3600° eingeben.');
    const r = (degrees * Math.PI) / 180,
      c = Math.cos(r),
      s = Math.sin(r);
    for (const a of atoms) {
      const x = a.x - pivot.x,
        y = a.y - pivot.y;
      a.x = pivot.x + x * c - y * s;
      a.y = pivot.y + x * s + y * c;
    }
    return atoms;
  }
  function rotateGraph(g, ids, degrees, pivot) {
    const set = new Set(ids || g.atoms.map(a => a.id));
    rotatePoints(
      g.atoms.filter(a => set.has(a.id)),
      degrees,
      pivot,
    );
    root.StudioMarks?.transform(g, [...set], degrees);
    return g;
  }
  // All directed edge vectors keep their original directions. Cycles must close exactly.
  function normalizeLengths(graph, length) {
    if (!Number.isFinite(length) || length < 30 || length > 120)
      throw Error(tr('Bindungslänge zwischen 30 und 120 wählen.', 'Choose a bond length between 30 and 120.'));
    const g = copy(graph),
      map = new Map(g.atoms.map(a => [a.id, a])),
      adj = new Map(g.atoms.map(a => [a.id, []]));
    for (const b of g.bonds) {
      const a = map.get(b.a),
        z = map.get(b.b),
        d = Math.hypot(z.x - a.x, z.y - a.y);
      if (d < 0.001)
        throw Error(tr('Übereinanderliegende Atome zuerst auseinanderziehen.', 'Pull overlapping atoms apart first.'));
      const size = b.layoutLocked ? d : length;
      const v = { x: ((z.x - a.x) * size) / d, y: ((z.y - a.y) * size) / d };
      adj.get(a.id).push({ id: z.id, ...v });
      adj.get(z.id).push({ id: a.id, x: -v.x, y: -v.y });
    }
    const positions = new Map();
    for (const anchor of g.atoms) {
      if (positions.has(anchor.id)) continue;
      const ids = [anchor.id],
        queue = [anchor.id];
      positions.set(anchor.id, { x: anchor.x, y: anchor.y });
      for (let k = 0; k < queue.length; k++) {
        const id = queue[k],
          p = positions.get(id);
        for (const e of adj.get(id)) {
          const next = { x: p.x + e.x, y: p.y + e.y },
            known = positions.get(e.id);
          if (known) {
            if (Math.hypot(known.x - next.x, known.y - next.y) > 0.002)
              throw Error(
                tr(
                  'In diesem Ring lassen sich bei unveränderten Winkeln nicht alle Längen angleichen. „Automatisch anordnen“ darf auch die Winkel neu berechnen.',
                  'In this ring, not all lengths can be made equal with unchanged angles. “Arrange automatically” may also recalculate the angles.',
                ),
              );
          } else {
            positions.set(e.id, next);
            queue.push(e.id);
            ids.push(e.id);
          }
        }
      }
      const old = center(ids.map(id => map.get(id))),
        fresh = center(ids.map(id => positions.get(id)));
      for (const id of ids) {
        const p = positions.get(id);
        p.x += old.x - fresh.x;
        p.y += old.y - fresh.y;
      }
    }
    for (const a of g.atoms) Object.assign(a, positions.get(a.id));
    return g;
  }
  function setLength(g, bid, length) {
    if (!Number.isFinite(length) || length < 10 || length > 300)
      throw Error(
        tr(
          'Eine Länge zwischen 10 und 300 Zeicheneinheiten eingeben.',
          'Enter a length between 10 and 300 drawing units.',
        ),
      );
    const b = g.bonds.find(v => v.id === bid);
    if (!b) throw Error(tr('Eine Bindung auswählen.', 'Select a bond.'));
    const seen = new Set([b.b]),
      q = [b.b];
    for (const id of q)
      for (const e of g.bonds) {
        if (e.id === bid) continue;
        const next = e.a === id ? e.b : e.b === id ? e.a : null;
        if (next && !seen.has(next)) {
          q.push(next);
          seen.add(next);
        }
      }
    if (seen.has(b.a))
      throw Error(
        tr(
          'Eine Ringbindung lässt sich nicht einzeln verlängern, ohne den Ring zu verformen.',
          'A ring bond cannot be lengthened on its own without distorting the ring.',
        ),
      );
    const a = g.atoms.find(v => v.id === b.a),
      z = g.atoms.find(v => v.id === b.b),
      dx = z.x - a.x,
      dy = z.y - a.y,
      d = Math.hypot(dx, dy);
    if (d < 0.01) throw Error(tr('Die Bindungsrichtung ist nicht bestimmt.', 'The bond direction is not defined.'));
    for (const p of g.atoms)
      if (seen.has(p.id)) {
        p.x += dx * (length / d - 1);
        p.y += dy * (length / d - 1);
      }
    return g;
  }
  const api = { setLength, compatible, mergeAtoms, center, rotatePoints, rotateGraph, normalizeLengths };
  root.StudioGeometry = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
