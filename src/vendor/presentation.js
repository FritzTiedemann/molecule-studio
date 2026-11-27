/* Molecule presentation policy. This module never changes chemical connectivity. */
(function (root) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  const sizes = { standard: 17.5, acs: 27.78, book: 20, bold: 19 };
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map(k => [k, canonical(value[k])]),
      );
    return value;
  }
  function signature(g) {
    return JSON.stringify(
      canonical({
        atoms: g.atoms.map(({ displayHs, cip, explicitLabel, atomMap, highlightColor, highlightSource, ...a }) => a),
        bonds: g.bonds.map(({ highlightColor, highlightSource, ...b }) => b),
        inferDoubleStereo: !!g.inferDoubleStereo,
      }),
    );
  }
  const signatures = new Map();
  function normalizedSignature(value) {
    if (typeof value !== 'string') return '';
    if (signatures.has(value)) return signatures.get(value);
    try {
      const result = JSON.stringify(canonical(JSON.parse(value)));
      if (signatures.size > 128) signatures.clear();
      signatures.set(value, result);
      return result;
    } catch (_) {
      return '';
    }
  }
  function freshSpatial(g) {
    return (
      g.presentation?.viewMode === 'spatial' &&
      normalizedSignature(g.presentation.spatial?.sourceSignature) === signature(g)
    );
  }
  function spatialActive(g) {
    return freshSpatial(g);
  }
  // IUPAC 2008 (GR-2.1.2): a molecule of only two non-hydrogen atoms shows its carbons (H2C=CH2, H2C=O, H3C–OH); a
  // lone line or "=O" does not read as a molecule. As octet/src/render.ts for the drawing.
  function pairCarbon(g, a) {
    const edges = g.bonds.filter(b => b.a === a.id || b.b === a.id);
    if (edges.length !== 1) return false;
    const other = edges[0].a === a.id ? edges[0].b : edges[0].a,
      partner = g.atoms.find(q => q.id === other);
    return !!partner && partner.element !== 'H' && g.bonds.filter(b => b.a === other || b.b === other).length === 1;
  }
  function visible(g, a, opts, attached) {
    if (a.displayHidden) return false;
    if (a.displayAlias || a.formulaIndex > 1) return true;
    // A hidden central carbon in cumulenes can turn two double bonds into one.
    if (a.element === 'C' && g.bonds.filter(b => (b.a === a.id || b.b === a.id) && b.order === 2).length >= 2)
      return true;
    if (a.element === 'C') {
      const edges = g.bonds.filter(b => b.a === a.id || b.b === a.id);
      if (edges.length === 2 && edges[0].order === edges[1].order) {
        const points = edges.map(b => g.atoms.find(q => q.id === (b.a === a.id ? b.b : b.a)));
        if (points.every(Boolean)) {
          const [p, q] = points,
            u = { x: p.x - a.x, y: p.y - a.y },
            v = { x: q.x - a.x, y: q.y - a.y },
            length = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
          if (length > 0.01 && (u.x * v.x + u.y * v.y) / length < -0.999) return true;
        }
      }
    }
    if (a.element !== 'C' || !attached.has(a.id) || a.charge || a.isotope || a.radicals) return true;
    const override = g.presentation?.atomLabels?.[a.id];
    if (override === 'show') return true;
    if (override === 'hide') return false;
    if (g.presentation?.carbons === 'show') return true;
    if (g.presentation?.carbons === 'hide') return false;
    if (pairCarbon(g, a)) return true;
    return g.depiction === 'valence' || g.depiction === 'wedge';
  }
  function labelOverride(g, ids, value) {
    g.presentation = g.presentation || {};
    const labels = (g.presentation.atomLabels = g.presentation.atomLabels || {});
    for (const id of ids) {
      if (value === 'auto') delete labels[id];
      else labels[id] = value;
    }
  }
  const stereoHints = new Map();
  const validationCache = new WeakMap();
  function validation(g) {
    return g && validationCache.get(g);
  }
  function rememberValidation(g, data) {
    validationCache.set(g, data);
    if (!data?.valid || !data.stereoDisplay) return;
    if (stereoHints.size >= 128) stereoHints.delete(stereoHints.keys().next().value);
    stereoHints.set(signature(g), data.stereoDisplay);
  }
  function stereoView(g) {
    const hint = stereoHints.get(signature(g));
    if (!hint || !hint.unknown.length) return g;
    const view = clone(g);
    for (const b of view.bonds) {
      if (hint.unknown.includes(b.id)) {
        b.stereo = 'STEREOANY';
        if (b.style === 'crossed') b.style = 'plain';
      }
      if (hint.styles[b.id]) b.style = hint.styles[b.id];
    }
    return view;
  }
  function renderGraph(g, opts = {}) {
    if (!spatialActive(g)) return abbreviationView(stereoView(g));
    const view = clone(g.presentation.spatial.graph),
      scale = Math.max(1, (opts.fontSize || sizes[opts.style] || 17.5) / 17.5);
    view.depiction = g.depiction === 'skeleton' ? 'skeleton' : 'wedge';
    if (g.depiction === 'valence')
      for (const a of view.atoms) {
        a.displayHidden = false;
        a.displayHs = 0;
      }
    view.presentation = {
      atomLabels: g.presentation.atomLabels || {},
      carbons: g.presentation.carbons,
      hydrogenLabels: g.presentation.hydrogenLabels,
      nonbonding: g.presentation.nonbonding,
      electronPairStyle: g.presentation.electronPairStyle,
      electronAtoms: g.presentation.electronAtoms,
      partialCharges: g.presentation.partialCharges,
    };
    view.atoms.forEach(a => {
      a.x *= scale;
      a.y *= scale;
      const source = g.atoms.find(q => q.id === (a.displayOwner || a.id));
      if (source?.highlightColor) a.highlightColor = source.highlightColor;
      else delete a.highlightColor;
    });
    for (const b of view.bonds) {
      const source = g.bonds.find(q => q.id === (b.displayOwner || b.id));
      if (source?.highlightColor) b.highlightColor = source.highlightColor;
      else delete b.highlightColor;
    }
    return view;
  }
  function groupStamp(g, group) {
    const ids = new Set(group.atoms);
    return JSON.stringify(
      canonical({
        atoms: g.atoms
          .filter(a => ids.has(a.id))
          .map(({ x, y, displayHs, cip, explicitLabel, atomMap, highlightColor, highlightSource, ...a }) => a),
        bonds: g.bonds
          .filter(b => ids.has(b.a) || ids.has(b.b))
          .map(({ id, highlightColor, highlightSource, ...b }) => b),
      }),
    );
  }
  function activeGroups(g) {
    return (g.presentation?.groups || []).filter(q => q.stamp === groupStamp(g, q));
  }
  function abbreviationView(g) {
    const groups = activeGroups(g);
    if (!groups.length) return g;
    const hidden = new Set(groups.flatMap(q => q.atoms.filter(id => id !== q.anchor))),
      labels = new Map(groups.map(q => [q.anchor, q.label]));
    return {
      ...g,
      atoms: g.atoms
        .filter(a => !hidden.has(a.id))
        .map(a => (labels.has(a.id) ? { ...a, displayAlias: labels.get(a.id), displayHs: 0 } : a)),
      bonds: g.bonds.filter(b => !hidden.has(b.a) && !hidden.has(b.b)),
    };
  }
  function expandAt(g, id) {
    const groups = g.presentation?.groups || [];
    const next = groups.filter(q => !q.atoms.includes(id));
    if (next.length === groups.length) return false;
    g.presentation.groups = next;
    return true;
  }
  function preferredLength(g, opts = {}) {
    if (Number.isFinite(opts.bondLength) && opts.bondLength >= 30 && opts.bondLength <= 120) return opts.bondLength;
    return Math.max(Number(opts.bondLength) || 56, (opts.fontSize || sizes[opts.style] || 17.5) * 2.5 + 12);
  }
  function needsSpacing(g, opts = {}) {
    if (!g?.bonds.length) return false;
    const map = new Map(g.atoms.map(a => [a.id, a])),
      target = preferredLength(g, opts);
    return g.bonds.some(b => {
      const a = map.get(b.a),
        z = map.get(b.b),
        length = Math.hypot(a.x - z.x, a.y - z.y);
      return length > 0.01 && length < target - 0.1;
    });
  }
  function ensureSpacing(g, opts = {}) {
    if (!g?.bonds.length) return false;
    const map = new Map(g.atoms.map(a => [a.id, a])),
      target = preferredLength(g, opts);
    const lengths = g.bonds
      .map(b => Math.hypot(map.get(b.a).x - map.get(b.b).x, map.get(b.a).y - map.get(b.b).y))
      .filter(x => x > 0.01);
    const shortest = Math.min(...lengths);
    if (!Number.isFinite(shortest) || shortest >= target - 0.01) return false;
    const factor = Math.min(12, target / shortest),
      cx = g.atoms.reduce((n, a) => n + a.x, 0) / g.atoms.length,
      cy = g.atoms.reduce((n, a) => n + a.y, 0) / g.atoms.length;
    for (const a of g.atoms) {
      a.x = cx + (a.x - cx) * factor;
      a.y = cy + (a.y - cy) * factor;
    }
    return true;
  }
  function clipDistance(atom, ux, uy, boxes, maxLength) {
    let result = 0;
    for (const box of boxes || []) {
      const tx = ux ? [(box.x - atom.x) / ux, (box.x + box.w - atom.x) / ux] : [-Infinity, Infinity];
      const ty = uy ? [(box.y - atom.y) / uy, (box.y + box.h - atom.y) / uy] : [-Infinity, Infinity];
      if ((!ux && (atom.x < box.x || atom.x > box.x + box.w)) || (!uy && (atom.y < box.y || atom.y > box.y + box.h)))
        continue;
      const enter = Math.max(Math.min(...tx), Math.min(...ty)),
        leave = Math.min(Math.max(...tx), Math.max(...ty));
      if (enter <= leave && leave >= 0 && enter < maxLength * 0.6) result = Math.max(result, leave + 1.5);
    }
    return result;
  }
  function hashedWedge(start, end, line = 1.65, options = {}) {
    const dx = end.x - start.x,
      dy = end.y - start.y,
      length = Math.hypot(dx, dy);
    if (length < 0.1) return [];
    const px = -dy / length,
      py = dx / length,
      stroke = Math.min(line, length / 7),
      count = Math.max(3, Math.min(12, Math.floor(length / Math.max(3.8, options.spacing || line * 2.5))));
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 1) / (count + 1),
        w = Math.min(options.width || 5.5, length * 0.28) * t;
      return {
        x1: start.x + dx * t + px * w,
        y1: start.y + dy * t + py * w,
        x2: start.x + dx * t - px * w,
        y2: start.y + dy * t - py * w,
        width: stroke,
      };
    });
  }
  function rekey(g, map, uid) {
    if (!g.presentation) return;
    const p = g.presentation;
    if (p.partialCharges || p.oxidation || p.formalCharges) {
      const reverse = Object.fromEntries(Object.entries(map).map(([old, id]) => [id, old]));
      const original = {
        ...g,
        atoms: g.atoms.map(a => ({ ...a, id: reverse[a.id] || a.id })),
        bonds: g.bonds.map(b => ({ ...b, a: reverse[b.a] || b.a, b: reverse[b.b] || b.b })),
      };
      const priorStamp = root.StudioAnnotations?.stamp(original);
      for (const key of ['oxidation', 'partialCharges', 'formalCharges']) {
        const marks = p[key];
        if (!marks) continue;
        if (marks.eligible) marks.eligible = marks.eligible.map(id => map[id]).filter(Boolean);
        for (const field of ['values', 'manual', 'hydrogenValues', 'hydrogens', 'labels'])
          if (marks[field]) {
            marks[field] = Object.fromEntries(
              Object.entries(marks[field])
                .filter(([id]) => map[id])
                .map(([id, q]) => [map[id], q]),
            );
          }
        if (marks.stamp && marks.stamp === priorStamp) marks.stamp = root.StudioAnnotations.stamp(g);
      }
    }
    if (p.groups) {
      for (const q of p.groups) {
        q.atoms = q.atoms.map(id => map[id]);
        q.anchor = map[q.anchor];
        q.stamp = groupStamp(g, q);
      }
    }
    if (p.aromaticCircles)
      p.aromaticCircles = p.aromaticCircles.map(ids => ids.map(id => map[id])).filter(ids => ids.every(Boolean));
    if (p.multipleBonds)
      p.multipleBonds = Object.fromEntries(
        Object.entries(p.multipleBonds)
          .filter(([id]) => map[id])
          .map(([id, v]) => [map[id], v]),
      );
    if (p.markPositions)
      p.markPositions = Object.fromEntries(
        Object.entries(p.markPositions)
          .filter(([id]) => map[id])
          .map(([id, v]) => [map[id], v]),
      );
    if (p.electronAtoms)
      p.electronAtoms = Object.fromEntries(
        Object.entries(p.electronAtoms)
          .filter(([id]) => map[id])
          .map(([id, v]) => [map[id], v]),
      );
    if (p.atomLabels)
      p.atomLabels = Object.fromEntries(
        Object.entries(p.atomLabels)
          .filter(([id]) => map[id])
          .map(([id, v]) => [map[id], v]),
      );
    if (p.angleLocks)
      p.angleLocks = p.angleLocks
        .filter(q => map[q.a] && map[q.vertex] && map[q.b])
        .map(q => ({ ...q, a: map[q.a], vertex: map[q.vertex], b: map[q.b] }));
    if (p.spatial) {
      const v = p.spatial.graph,
        ids = { ...map };
      for (const a of v.atoms) if (!ids[a.id]) ids[a.id] = uid();
      for (const a of v.atoms) {
        a.id = ids[a.id];
        if (a.displayOwner) a.displayOwner = map[a.displayOwner];
      }
      for (const b of v.bonds) {
        b.id = uid();
        b.a = ids[b.a];
        b.b = ids[b.b];
        if (b.stereoAtoms) b.stereoAtoms = b.stereoAtoms.map(id => ids[id]);
        if (b.displayOwner) b.displayOwner = map[b.displayOwner];
      }
      if (p.spatial.model?.sourceAtomIds)
        p.spatial.model.sourceAtomIds = p.spatial.model.sourceAtomIds.map(id => map[id] || id);
      if (p.spatial.model)
        for (const a of p.spatial.model.atoms) {
          a.id = ids[a.id] || map[a.id] || a.id;
          if (a.displayOwner) a.displayOwner = map[a.displayOwner];
        }
      p.spatial.sourceSignature = signature(g);
    }
  }
  function validMetadata(g, validGraph) {
    const p = g.presentation;
    if (p === undefined) return true;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
    if (p.viewMode !== undefined && !['2d', 'spatial'].includes(p.viewMode)) return false;
    if (p.carbons !== undefined && !['auto', 'show', 'hide'].includes(p.carbons)) return false;
    if (p.electronPairStyle !== undefined && !['dots', 'line'].includes(p.electronPairStyle)) return false;
    if (
      p.multipleBonds &&
      !Object.entries(p.multipleBonds).every(
        ([id, v]) => g.bonds.some(b => b.id === id) && ['auto', 'left', 'right', 'centered'].includes(v),
      )
    )
      return false;
    if (p.aromaticDisplay !== undefined && !['selected', 'circles'].includes(p.aromaticDisplay)) return false;
    if (
      p.aromaticCircles &&
      (!Array.isArray(p.aromaticCircles) ||
        p.aromaticCircles.some(
          ids =>
            !Array.isArray(ids) || ids.length < 3 || ids.length > 20 || ids.some(id => !g.atoms.some(a => a.id === id)),
        ))
    )
      return false;
    if (
      p.markPositions &&
      !Object.entries(p.markPositions).every(
        ([id, marks]) =>
          g.atoms.some(a => a.id === id) &&
          marks &&
          typeof marks === 'object' &&
          Object.entries(marks).every(
            ([key, v]) =>
              /^(pair[0-9]+|radical[0-9]+|charge|partial)$/.test(key) &&
              v &&
              ['dx', 'dy'].every(k => Number.isFinite(v[k]) && Math.abs(v[k]) <= 1000),
          ),
      )
    )
      return false;
    if (p.nonbonding !== undefined && typeof p.nonbonding !== 'boolean') return false;
    if (
      p.electronAtoms &&
      !Object.entries(p.electronAtoms).every(
        ([id, v]) => g.atoms.some(a => a.id === id) && ['show', 'hide'].includes(v),
      )
    )
      return false;
    if (p.hydrogenLabels !== undefined && typeof p.hydrogenLabels !== 'boolean') return false;
    if (
      p.atomLabels &&
      !Object.entries(p.atomLabels).every(([id, v]) => typeof id === 'string' && ['show', 'hide'].includes(v))
    )
      return false;
    if (
      p.groups !== undefined &&
      (!Array.isArray(p.groups) ||
        p.groups.length > 250 ||
        p.groups.some(
          q =>
            !q ||
            !['Me', 'Et', 'Ph', 'tBu', 'Ac', 'Boc', 'TMS'].includes(q.label) ||
            !Array.isArray(q.atoms) ||
            !q.atoms.length ||
            q.atoms.length > 50 ||
            !q.atoms.includes(q.anchor) ||
            q.atoms.some(id => !g.atoms.some(a => a.id === id)) ||
            typeof q.stamp !== 'string' ||
            q.stamp.length > 20000,
        ))
    )
      return false;
    if (p.spatial) {
      const s = p.spatial;
      if (
        s.cameraBasis !== undefined &&
        s.cameraBasis !== null &&
        (!Array.isArray(s.cameraBasis) ||
          s.cameraBasis.length !== 3 ||
          s.cameraBasis.some(
            row => !Array.isArray(row) || row.length !== 3 || row.some(v => !Number.isFinite(v) || Math.abs(v) > 1.001),
          ))
      )
        return false;
      if (
        !s ||
        typeof s.sourceSignature !== 'string' ||
        s.sourceSignature.length > 2000000 ||
        typeof s.sourceIdentity !== 'string' ||
        typeof s.note !== 'string' ||
        typeof s.method !== 'string' ||
        !s.orientation ||
        !['yaw', 'pitch', 'roll'].every(k => Number.isFinite(s.orientation[k])) ||
        s.graph?.presentation !== undefined ||
        !validGraph(s.graph)
      )
        return false;
    }
    return true;
  }
  function prune(g) {
    const p = g.presentation;
    if (p?.multipleBonds)
      p.multipleBonds = Object.fromEntries(
        Object.entries(p.multipleBonds).filter(([id]) => g.bonds.some(b => b.id === id)),
      );
    if (p?.aromaticCircles)
      p.aromaticCircles = p.aromaticCircles.filter(ids => ids.every(id => g.atoms.some(a => a.id === id)));
    if (g.presentation?.markPositions)
      g.presentation.markPositions = Object.fromEntries(
        Object.entries(g.presentation.markPositions).filter(([id]) => g.atoms.some(a => a.id === id)),
      );
    if (g.presentation?.electronAtoms) {
      const ids = new Set(g.atoms.map(a => a.id));
      g.presentation.electronAtoms = Object.fromEntries(
        Object.entries(g.presentation.electronAtoms).filter(([id]) => ids.has(id)),
      );
    }
    if (p?.angleLocks) {
      const ids = new Set(g.atoms.map(a => a.id));
      p.angleLocks = p.angleLocks.filter(q => ids.has(q.a) && ids.has(q.vertex) && ids.has(q.b));
    }
  }
  const api = {
    validation,
    rememberValidation,
    stereoView,
    groupStamp,
    activeGroups,
    abbreviationView,
    expandAt,
    needsSpacing,
    validMetadata,
    signature,
    freshSpatial,
    spatialActive,
    visible,
    labelOverride,
    renderGraph,
    preferredLength,
    ensureSpacing,
    clipDistance,
    hashedWedge,
    rekey,
    prune,
  };
  if (typeof module !== 'undefined') module.exports = api;
  root.StudioPresentation = api;
})(typeof window !== 'undefined' ? window : globalThis);
