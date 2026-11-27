/* One insertion plan is rendered during hover and committed unchanged on drop. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const B = root.StudioBonding || (typeof require !== 'undefined' ? require('./bonding.js') : null);
  function check(g) {
    const limits = { H: 1, C: 4, N: 3, O: 2, F: 1, Cl: 1, Br: 1, I: 1, B: 3, Si: 4, P: 5, S: 6 };
    for (const a of g.atoms) {
      let max = limits[a.element];
      if (a.element === 'N' && a.charge > 0) max = 4;
      if (a.element === 'O' && a.charge < 0) max = 1;
      if (a.element === 'O' && a.charge > 0) max = 3;
      if (!max) continue;
      const used =
        g.bonds.filter(b => b.a === a.id || b.b === a.id).reduce((n, b) => n + B.contribution(b, a.id), 0) +
        (a.explicitHs || 0);
      if (used > max + 0.01)
        throw Error(
          tr(
            'An dieser Stelle würde die zulässige Valenz von ' + a.element + ' überschritten.',
            'This would exceed the allowed valence of ' + a.element + ' here.',
          ),
        );
    }
  }
  // The canvas supplies a screen-scaled tolerance. Both zones therefore keep their size when zooming.
  function atomZones(tolerance = 12) {
    return { replaceRadius: (tolerance * 2) / 3, connectRadius: tolerance * 1.9 };
  }
  function atomTarget(graph, point, tolerance, exclude = []) {
    const zones = atomZones(tolerance);
    let nearest = null;
    for (const a of graph.atoms) {
      if (exclude.includes(a.id)) continue;
      const distance = Math.hypot(a.x - point.x, a.y - point.y);
      if (distance <= zones.connectRadius && (!nearest || distance < nearest.distance)) nearest = { atom: a, distance };
    }
    return nearest
      ? {
          ...nearest,
          zones: { ...zones, x: nearest.atom.x, y: nearest.atom.y },
          mode: nearest.distance <= zones.replaceRadius ? 'replace' : 'connect',
        }
      : null;
  }
  function plan(graph, part, point, settings = {}) {
    const D = root.ChemDraw,
      g = D.clone(graph),
      tolerance = settings.tolerance || 12,
      single = part.atoms.length === 1,
      atomic = settings.docking === false || !single ? null : atomTarget(g, point, tolerance),
      hit =
        settings.docking === false
          ? {}
          : single
            ? atomic
              ? { atom: atomic.atom.id }
              : {}
            : D.pickGraph(g, point, tolerance, settings.options || {});
    let result,
      target = hit.atom ? { atom: hit.atom } : hit.bond ? { bond: hit.bond } : null;
    const feedback = atomic
      ? {
          mode: atomic.mode,
          zones: atomic.zones,
          sourceElement: part.atoms[0].element,
          targetElement: atomic.atom.element,
        }
      : {};
    try {
      if (part.atoms.length === 1 && hit.atom) {
        const a = g.atoms.find(a => a.id === hit.atom),
          source = part.atoms[0];
        if (atomic.mode === 'replace') {
          for (const k of ['element', 'charge', 'isotope', 'radicals', 'explicitHs', 'noImplicit']) a[k] = source[k];
          delete a.displayHs;
          delete a.chiral;
          delete a.cip;
          check(g);
          return { valid: true, graph: g, target, atoms: [a.id], bonds: [], ...feedback };
        }
      }
      result = D.appendTemplate(
        g,
        part,
        point,
        hit.atom || null,
        hit.bond || null,
        part.bonds.some(b => b.kind === 'coordinate') ? Math.max(64, settings.length || 40) : settings.length || 40,
      );
      check(result);
      const old = new Set(graph.atoms.map(a => a.id)),
        ids = result.atoms.filter(a => !old.has(a.id)).map(a => a.id),
        edgeIds = result.bonds.filter(b => !graph.bonds.some(old => old.id === b.id)).map(b => b.id);
      return { valid: true, graph: result, target, atoms: ids, bonds: edgeIds, ...feedback };
    } catch (error) {
      return { valid: false, target, error: error.message, ...feedback };
    }
  }
  function movePlan(graph, ids, tolerance = 12, length = 40) {
    const D = root.ChemDraw,
      selected = new Set(ids),
      parts = D.components(graph);
    if (ids.length === 1 && graph.bonds.some(b => b.a === ids[0] || b.b === ids[0])) return null;
    let hit = null;
    for (const a of graph.atoms.filter(a => selected.has(a.id))) {
      if (ids.length > 1 && !parts.find(part => part.includes(a.id)).every(id => selected.has(id))) continue;
      for (const b of graph.atoms.filter(b => !selected.has(b.id))) {
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (
          distance < (ids.length === 1 ? atomZones(tolerance).connectRadius : tolerance) &&
          (!hit || distance < hit.distance)
        )
          hit = { a, b, distance };
      }
    }
    if (!hit) return null;
    try {
      let result;
      if (ids.length === 1) {
        result = D.clone(graph);
        const source = result.atoms.find(a => a.id === hit.a.id),
          target = result.atoms.find(a => a.id === hit.b.id);
        if (hit.distance <= atomZones(tolerance).replaceRadius) {
          for (const k of ['element', 'charge', 'isotope', 'radicals', 'explicitHs', 'noImplicit'])
            target[k] = source[k];
          delete target.displayHs;
          delete target.chiral;
          delete target.cip;
          for (const b of result.bonds) {
            if (b.a === source.id) b.a = target.id;
            if (b.b === source.id) b.b = target.id;
          }
          result.bonds = result.bonds.filter(b => b.a !== b.b);
          const pairs = new Set();
          result.bonds = result.bonds.filter(b => {
            const key = [b.a, b.b].sort().join('|');
            if (pairs.has(key))
              throw Error(tr('Diese Ersetzung würde Bindungen überlagern.', 'This replacement would overlap bonds.'));
            pairs.add(key);
            return true;
          });
          result.atoms = result.atoms.filter(a => a.id !== source.id);
        } else {
          if (!result.bonds.some(b => [b.a, b.b].includes(source.id) && [b.a, b.b].includes(target.id))) {
            const angle = D.freeAngle(result, target.id, length);
            source.x = target.x + Math.cos(angle) * length;
            source.y = target.y + Math.sin(angle) * length;
            result.bonds.push({ id: D.uid(), a: target.id, b: source.id, order: 1, style: 'plain' });
          }
        }
        check(result);
        return {
          valid: true,
          graph: result,
          target: { atom: target.id },
          atoms: [target.id, ...(result.atoms.some(a => a.id === source.id) ? [source.id] : [])],
          bonds: result.bonds
            .filter(b => [b.a, b.b].includes(target.id) || [b.a, b.b].includes(source.id))
            .map(b => b.id),
          mode: hit.distance <= atomZones(tolerance).replaceRadius ? 'replace' : 'connect',
          zones: { ...atomZones(tolerance), x: hit.b.x, y: hit.b.y },
          sourceElement: hit.a.element,
          targetElement: hit.b.element,
        };
      }
      if (hit.a.element === hit.b.element) result = root.StudioGeometry.mergeAtoms(graph, hit.a.id, hit.b.id, ids);
      else {
        if (
          hit.a.charge ||
          hit.b.charge ||
          hit.a.radicals ||
          hit.b.radicals ||
          (hit.a.chiral && hit.a.chiral !== 'CHI_UNSPECIFIED') ||
          (hit.b.chiral && hit.b.chiral !== 'CHI_UNSPECIFIED')
        )
          throw Error(
            tr(
              'Diesen Anschluss wegen Ladung oder Stereochemie ausdrücklich mit dem Bindungswerkzeug zeichnen.',
              'Because of charge or stereochemistry, draw this connection explicitly with the bond tool.',
            ),
          );
        result = D.clone(graph);
        const angle = D.freeAngle(result, hit.b.id, length),
          dx = hit.b.x + Math.cos(angle) * length - hit.a.x,
          dy = hit.b.y + Math.sin(angle) * length - hit.a.y;
        for (const a of result.atoms)
          if (selected.has(a.id)) {
            a.x += dx;
            a.y += dy;
          }
        result.bonds.push({ id: D.uid(), a: hit.a.id, b: hit.b.id, order: 1, style: 'plain' });
      }
      check(result);
      const bonds = result.bonds.filter(b => selected.has(b.a) || selected.has(b.b)).map(b => b.id),
        atoms = result.atoms.filter(a => selected.has(a.id) || a.id === hit.b.id).map(a => a.id);
      return { valid: true, graph: result, target: { atom: hit.b.id }, atoms, bonds };
    } catch (e) {
      return {
        valid: false,
        target: { atom: hit.b.id },
        error: e.message,
        ...(ids.length === 1
          ? {
              mode: hit.distance <= atomZones(tolerance).replaceRadius ? 'replace' : 'connect',
              zones: { ...atomZones(tolerance), x: hit.b.x, y: hit.b.y },
              sourceElement: hit.a.element,
              targetElement: hit.b.element,
            }
          : {}),
      };
    }
  }
  root.StudioInsertion = { plan, movePlan, check, atomZones, atomTarget };
  if (typeof module !== 'undefined') module.exports = root.StudioInsertion;
})(typeof window !== 'undefined' ? window : globalThis);
