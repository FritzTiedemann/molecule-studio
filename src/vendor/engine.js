/* Shared geometry and vector renderer. No remote code or UI dependencies. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  root.StudioMarks = root.StudioMarks || (typeof require !== 'undefined' ? require('./atom-marks.js') : null);
  const B = root.StudioBonding || (typeof require !== 'undefined' ? require('./bonding.js') : null);
  const G = root.StudioGeometry || (typeof require !== 'undefined' ? require('./geometry.js') : null);
  const P = root.StudioPresentation || (typeof require !== 'undefined' ? require('./presentation.js') : null);
  const uid = () => Math.random().toString(36).slice(2, 12),
    clone = x => JSON.parse(JSON.stringify(x));
  const esc = s =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  // Keep canonical formula data intact; use the requested hydroxide notation in views.
  const conventionalFormula = {
    H2O4S: 'H2SO4',
    H3O4P: 'H3PO4',
    'HO4S-': 'HSO4⁻',
    'H2O4P-': 'H2PO4⁻',
    'H3O+': 'H3O⁺',
    O2S: 'SO2',
    O3S: 'SO3',
    Cl2O2S: 'SO2Cl2',
    Cl2OS: 'SOCl2',
    BrH: 'HBr',
    ClH: 'HCl',
    ClNa: 'NaCl',
    Cl2Fe: 'FeCl2',
    Cl3Fe: 'FeCl3',
    CuO4S: 'CuSO4',
  };
  const formulaLabel = value => (value === 'HO-' ? '(OH)⁻' : conventionalFormula[value] || String(value || ''));
  const styles = {
    standard: { font: 'Helvetica', size: 17.5, line: 1.65, gap: 5.3 },
    acs: { font: 'Arial', size: 27.78, line: 1.667, gap: 7.2 },
    book: { font: 'Times New Roman', size: 20, line: 1.6, gap: 5.5 },
    bold: { font: 'Helvetica', size: 19, line: 2.3, gap: 6 },
  };
  function bounds(g, opts = root.MoleculeRenderOptions?.() || {}) {
    if (!g.atoms.length && !g.graphics?.length) return { x: 0, y: 0, w: 120, h: 100 };
    const d = depictionLayout(g, { style: 'acs', ...opts }),
      boxes = [
        ...d.items.map(q => q.box),
        ...d.items.filter(q => q.charge).map(q => q.chargeBox),
        ...(d.electrons?.boxes || []),
        ...(d.stereoNotes || []),
        ...(d.oxidationLabels || []).map(q => q.box),
        ...(d.coordination || []).map(q => q.box),
        ...(d.partialLabels || []).map(q => q.box),
        ...(g.graphics || []).map(o => objectBounds(o, opts)),
      ],
      visibleAtoms = d.graph.atoms.filter(a => !a.displayHidden);
    let xs = [...visibleAtoms.map(a => a.x), ...boxes.flatMap(b => [b.x, b.x + b.w])],
      ys = [...visibleAtoms.map(a => a.y), ...boxes.flatMap(b => [b.y, b.y + b.h])],
      x = Math.min(...xs) - 24,
      y = Math.min(...ys) - 24;
    return { x, y, w: Math.max(...xs) - x + 24, h: Math.max(...ys) - y + 24 };
  }
  function freshGraph(g) {
    let n = clone(g),
      map = {};
    if (n.presentation?.aromaticDisplay === 'circles' && root.StudioAromatic?.circles(g).length)
      n.presentation.aromaticCircles = clone(root.StudioAromatic.circles(g));
    if (n.presentation?.groups) n.presentation.groups = clone(P.activeGroups(g));
    n.atoms.forEach(a => {
      let old = a.id;
      a.id = uid();
      map[old] = a.id;
    });
    n.bonds.forEach(b => {
      const oldBond = b.id;
      b.id = uid();
      map[oldBond] = b.id;
      b.a = map[b.a];
      b.b = map[b.b];
      if (b.stereoAtoms) b.stereoAtoms = b.stereoAtoms.map(x => map[x]);
    });
    if (n.attachment) n.attachment.atomId = map[n.attachment.atomId];
    P.rekey(n, map, uid);
    if (n.spectra)
      for (const row of n.spectra) {
        if (row.links)
          for (const key of Object.keys(row.links)) row.links[key] = row.links[key].map(id => map[id]).filter(Boolean);
      }
    if (n.graphics) {
      const groups = new Map();
      for (const item of n.graphics) {
        item.id = uid();
        if (item.groupId) {
          if (!groups.has(item.groupId)) groups.set(item.groupId, uid());
          item.groupId = groups.get(item.groupId);
        }
      }
    }
    return n;
  }
  function neighbors(g, id) {
    return g.bonds
      .filter(b => b.a === id || b.b === id)
      .map(b => g.atoms.find(a => a.id === (b.a === id ? b.b : b.a)))
      .filter(Boolean);
  }
  function components(g) {
    const adjacency = new Map(g.atoms.map(a => [a.id, []]));
    for (const b of g.bonds) {
      adjacency.get(b.a)?.push(b.b);
      adjacency.get(b.b)?.push(b.a);
    }
    const seen = new Set(),
      parts = [];
    for (const a of g.atoms) {
      if (seen.has(a.id)) continue;
      let ids = [],
        stack = [a.id];
      seen.add(a.id);
      while (stack.length) {
        let id = stack.pop();
        ids.push(id);
        for (const n of adjacency.get(id) || [])
          if (!seen.has(n)) {
            seen.add(n);
            stack.push(n);
          }
      }
      parts.push(ids);
    }
    return parts;
  }
  function eraseBond(g, id) {
    const edge = g.bonds.find(b => b.id === id);
    if (!edge) return g;
    g.bonds = g.bonds.filter(b => b.id !== id);
    // Erasing a skeletal stroke also erases its newly orphaned, unlabeled C endpoints.
    // Existing isolated molecules, heteroatoms, isotopes, charges and radicals stay intact.
    const ends = new Set([edge.a, edge.b]);
    g.atoms = g.atoms.filter(
      a =>
        !ends.has(a.id) ||
        a.element !== 'C' ||
        a.charge ||
        a.isotope ||
        a.radicals ||
        a.explicitHs ||
        a.noImplicit ||
        a.explicitLabel ||
        g.bonds.some(b => b.a === a.id || b.b === a.id),
    );
    return g;
  }
  function freeAngle(g, id, length = 40) {
    let a = g.atoms.find(a => a.id === id),
      ns = neighbors(g, id);
    if (!a) return -Math.PI / 6;
    if (!ns.length) return -Math.PI / 6;
    let candidates = [];
    for (let i = 0; i < 12; i++) candidates.push((i * Math.PI) / 6);
    // Extending a terminal bond at 120 degrees gives the familiar zigzag chain.
    if (ns.length === 1) {
      let ref = Math.atan2(ns[0].y - a.y, ns[0].x - a.x);
      candidates = [ref + (2 * Math.PI) / 3, ref - (2 * Math.PI) / 3, ...candidates];
    }
    let best = candidates[0],
      score = -Infinity;
    for (let ang of candidates) {
      let p = { x: a.x + length * Math.cos(ang), y: a.y + length * Math.sin(ang) };
      let separation = Math.min(
        ...ns.map(n => {
          let r = Math.atan2(n.y - a.y, n.x - a.x);
          return Math.acos(Math.cos(ang - r));
        }),
      );
      let close = g.atoms
        .filter(n => n.id !== id)
        .reduce((s, n) => s + 1200 / (Math.hypot(p.x - n.x, p.y - n.y) ** 2 + 1), 0);
      let s = separation - close;
      if (s > score + 1e-8) {
        score = s;
        best = ang;
      }
    }
    return best;
  }
  function joinedGraph(g, n) {
    const result = { ...g, atoms: [...g.atoms, ...n.atoms], bonds: [...g.bonds, ...n.bonds] };
    if (!g.atoms.length && n.depiction && !g.depiction) result.depiction = n.depiction;
    if (g.presentation || n.presentation) {
      result.presentation = clone(!g.atoms.length ? n.presentation || g.presentation || {} : g.presentation || {});
      const valid = new Set(result.atoms.map(a => a.id));
      result.presentation.atomLabels = Object.fromEntries(
        Object.entries({ ...g.presentation?.atomLabels, ...n.presentation?.atomLabels }).filter(([id]) =>
          valid.has(id),
        ),
      );
      result.presentation.electronAtoms = { ...g.presentation?.electronAtoms, ...n.presentation?.electronAtoms };
      result.presentation.groups = [...(g.presentation?.groups || []), ...(n.presentation?.groups || [])];
      result.presentation.markPositions = { ...g.presentation?.markPositions, ...n.presentation?.markPositions };
      result.presentation.multipleBonds = { ...g.presentation?.multipleBonds, ...n.presentation?.multipleBonds };
      result.presentation.aromaticCircles = [
        ...(g.presentation?.aromaticCircles || []),
        ...(n.presentation?.aromaticCircles || []),
      ];
      P.prune(result);
    }
    return result;
  }
  function appendTemplate(g, template, point, atomId = null, bondId = null, length = 40) {
    let n = freshGraph(template);
    const points = new Map(n.atoms.map(a => [a.id, a])),
      lengths = n.bonds
        .map(b => Math.hypot(points.get(b.a).x - points.get(b.b).x, points.get(b.a).y - points.get(b.b).y))
        .filter(x => x > 0.01)
        .sort((a, b) => a - b),
      unit = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 40;
    if (Math.abs(length - unit) > 0.001) {
      n.atoms.forEach(a => {
        a.x *= length / unit;
        a.y *= length / unit;
      });
      root.StudioMarks?.transform(n, null, 0, length / unit);
    }
    if (!n.atoms.length) return g;
    let anchor = n.atoms.find(a => a.id === n.attachment?.atomId) || n.atoms[0];
    if (n.attachment?.consumeRadicals)
      anchor.radicals = Math.max(0, (anchor.radicals || 0) - n.attachment.consumeRadicals);
    let angle = 0,
      target = point;
    if (bondId) {
      if (
        n.atoms.some(a => a.chiral && a.chiral !== 'CHI_UNSPECIFIED') ||
        n.bonds.some(b => ['wedge', 'hash'].includes(b.style))
      )
        throw Error(
          tr(
            'Stereodefinierte Bausteine bitte ohne Ringfusion anbinden. Das Verschmelzen des Stereozentrums wäre hier nicht eindeutig.',
            'Please attach stereo-defined building blocks without ring fusion. Fusing the stereocentre would not be clear here.',
          ),
        );
      let b = g.bonds.find(b => b.id === bondId),
        a = g.atoms.find(a => a.id === b?.a),
        z = g.atoms.find(a => a.id === b?.b);
      let edge = n.bonds.find(b => b.a === anchor.id || b.b === anchor.id),
        other = n.atoms.find(a => a.id === (edge?.a === anchor.id ? edge.b : edge?.a));
      if (a && z && other && a.element === anchor.element && z.element === other.element && edge.order === b.order) {
        let ref = Math.atan2(other.y - anchor.y, other.x - anchor.x),
          ang = Math.atan2(z.y - a.y, z.x - a.x),
          ratio = Math.hypot(z.x - a.x, z.y - a.y) / Math.hypot(other.x - anchor.x, other.y - anchor.y);
        let options = [1, -1].map(sign => {
          let c = clone(n);
          c.atoms.forEach(p => {
            let x = (p.x - anchor.x) * ratio,
              y = (p.y - anchor.y) * ratio * sign;
            let t = ang - ref * sign;
            p.x = a.x + x * Math.cos(t) - y * Math.sin(t);
            p.y = a.y + x * Math.sin(t) + y * Math.cos(t);
          });
          return c;
        });
        let score = c =>
          c.atoms
            .filter(p => p.id !== anchor.id && p.id !== other.id)
            .reduce(
              (s, p) =>
                s +
                g.atoms
                  .filter(q => q.id !== a.id && q.id !== z.id)
                  .reduce((t, q) => t + 1 / (Math.hypot(p.x - q.x, p.y - q.y) + 1), 0),
              0,
            );
        const reflected = score(options[0]) > score(options[1]);
        n = reflected ? options[1] : options[0];
        if (reflected)
          for (const edge of n.bonds)
            if (['wedge', 'hash'].includes(edge.style)) edge.style = edge.style === 'wedge' ? 'hash' : 'wedge';
        n.atoms = n.atoms.filter(p => p.id !== anchor.id && p.id !== other.id);
        n.bonds = n.bonds
          .filter(e => e.id !== edge.id)
          .map(e => ({
            ...e,
            a: e.a === anchor.id ? a.id : e.a === other.id ? z.id : e.a,
            b: e.b === anchor.id ? a.id : e.b === other.id ? z.id : e.b,
          }));
        return joinedGraph(g, n);
      }
      throw Error(
        tr(
          'Für eine Ringfusion müssen Elemente und Bindungsordnung der gewählten Kante übereinstimmen.',
          'For a ring fusion, the elements and bond order of the chosen edge must match.',
        ),
      );
    }
    let merge = false;
    if (atomId) {
      let a = g.atoms.find(a => a.id === atomId);
      if (a.element === anchor.element && neighbors(n, anchor.id).length) {
        merge = true;
        if (!G.compatible(joinedGraph(g, n), anchor, a))
          throw Error(
            tr(
              'Diese Atomstelle ist für ein Verschmelzen nicht geeignet. Einen freien Endpunkt wählen.',
              'This atom position is not suitable for fusing. Choose a free end point.',
            ),
          );
      }
      angle = freeAngle(g, atomId, length);
      target = merge ? { x: a.x, y: a.y } : { x: a.x + length * Math.cos(angle), y: a.y + length * Math.sin(angle) };
      let ns = neighbors(n, anchor.id);
      if (ns.length) {
        let vx = ns.reduce((s, a) => s + a.x - anchor.x, 0),
          vy = ns.reduce((s, a) => s + a.y - anchor.y, 0);
        angle -= Math.atan2(vy, vx);
      }
    }
    let ax = anchor.x,
      ay = anchor.y;
    root.StudioMarks?.transform(n, null, (angle * 180) / Math.PI);
    n.atoms.forEach(a => {
      let x = a.x - ax,
        y = a.y - ay;
      a.x = target.x + x * Math.cos(angle) - y * Math.sin(angle);
      a.y = target.y + x * Math.sin(angle) + y * Math.cos(angle);
    });
    if (merge)
      return G.mergeAtoms(
        joinedGraph(g, n),
        anchor.id,
        atomId,
        n.atoms.map(a => a.id),
      );
    if (atomId) {
      if (n.attachment?.consumeRadicals) {
        anchor.radicals = Math.max(0, (anchor.radicals || 0) - n.attachment.consumeRadicals);
        delete anchor.displayHs;
      }
      n.bonds.push({ id: uid(), a: atomId, b: anchor.id, order: 1, style: 'plain' });
    }
    return joinedGraph(g, n);
  }
  function implicitH(g, a) {
    if (Number.isInteger(a.displayHs)) return a.displayHs;
    if (a.noImplicit) return a.explicitHs || 0;
    let val =
      {
        C: a.charge ? 3 : 4,
        N: a.charge > 0 ? 4 : a.charge < 0 ? 2 : 3,
        O: a.charge < 0 ? 1 : a.charge > 0 ? 3 : 2,
        S: 2,
        P: 3,
        H: 1,
        F: 1,
        Cl: 1,
        Br: 1,
        I: 1,
        Si: 4,
        B: 3,
      }[a.element] || 0;
    let used = g.bonds.filter(b => b.a === a.id || b.b === a.id).reduce((s, b) => s + B.contribution(b, a.id), 0);
    return Math.max(a.explicitHs || 0, Math.max(0, val - used - (a.radicals || 0)));
  }
  // Depiction is a view property. Display-only hydrogens never enter the chemical graph.
  function displayGraph(g, opts = {}) {
    g = P.renderGraph(g, opts);
    if (g.depiction !== 'valence') return g;
    let n = clone(g);
    const atomMap = new Map(g.atoms.map(a => [a.id, a])),
      bondLengths = g.bonds
        .map(b => Math.hypot(atomMap.get(b.a).x - atomMap.get(b.b).x, atomMap.get(b.a).y - atomMap.get(b.b).y))
        .filter(l => l > 0.01)
        .sort((a, b) => a - b),
      hydrogenLength = bondLengths.length
        ? bondLengths[Math.floor(bondLengths.length / 2)]
        : P.preferredLength(g, opts);
    const positions = new Map(),
      storePoint = q => {
        const key = Math.floor(q.x / 64) + ':' + Math.floor(q.y / 64);
        if (!positions.has(key)) positions.set(key, []);
        positions.get(key).push(q);
      };
    n.atoms.forEach(storePoint);
    const index = new Map(n.atoms.map(a => [a.id, a])),
      adj = new Map(n.atoms.map(a => [a.id, []]));
    for (const b of n.bonds) {
      adj.get(b.a)?.push(index.get(b.b));
      adj.get(b.b)?.push(index.get(b.a));
    }
    for (const a of g.atoms) {
      if (
        (a.charge && !neighbors(g, a.id).length) ||
        (a.chiral && a.chiral !== 'CHI_UNSPECIFIED') ||
        g.bonds.some(b => b.a === a.id && b.order === 1 && ['wedge', 'hash'].includes(b.style))
      )
        continue;
      let count = implicitH(g, a);
      const source = index.get(a.id);
      source.displayHs = 0;
      const directions = adj
        .get(a.id)
        .filter(Boolean)
        .map(q => Math.atan2(q.y - a.y, q.x - a.x));
      let prescribed = null;
      const initial = directions.length,
        ref = directions[0] || 0;
      if (!initial && count === 2) prescribed = [-Math.PI / 6, (7 * Math.PI) / 6];
      else if (!initial && count === 3) prescribed = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
      else if (!initial && count === 4) prescribed = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
      else if (initial === 1 && count === 2) prescribed = [ref + (2 * Math.PI) / 3, ref - (2 * Math.PI) / 3];
      else if (initial === 1 && count === 3) prescribed = [ref + Math.PI / 2, ref + Math.PI, ref - Math.PI / 2];
      for (let i = 0; i < count; i++) {
        let best,
          score = -Infinity;
        const angles = prescribed
          ? [prescribed[i]]
          : initial === 1 && count === 1
            ? g.bonds.some(b => (b.a === a.id || b.b === a.id) && b.order === 3)
              ? [ref + Math.PI]
              : [ref + (2 * Math.PI) / 3, ref - (2 * Math.PI) / 3]
            : Array.from({ length: 24 }, (_, j) => (j * Math.PI) / 12);
        for (const angle of angles) {
          const p = { x: a.x + hydrogenLength * Math.cos(angle), y: a.y + hydrogenLength * Math.sin(angle) };
          let sep = 60;
          for (let xx = Math.floor((p.x - 60) / 64); xx <= Math.floor((p.x + 60) / 64); xx++)
            for (let yy = Math.floor((p.y - 60) / 64); yy <= Math.floor((p.y + 60) / 64); yy++)
              for (const q of positions.get(xx + ':' + yy) || [])
                if (q.id !== a.id) sep = Math.min(sep, Math.hypot(q.x - p.x, q.y - p.y));
          const angles = directions.map(d => Math.acos(Math.cos(angle - d))),
            v = sep + 12 * Math.min(Math.PI, ...angles);
          if (v > score) {
            score = v;
            best = p;
          }
        }
        directions.push(Math.atan2(best.y - a.y, best.x - a.x));
        let id = a.id + '__displayH' + i;
        n.atoms.push({ id, element: 'H', ...best, displayHs: 0, displayOwner: a.id, displayHydrogenIndex: i });
        storePoint(n.atoms.at(-1));
        n.bonds.push({ id: id + 'b', a: a.id, b: id, order: 1, style: 'plain', displayOwner: a.id });
      }
    }
    return n;
  }
  let measuringContext;
  // Space between an element symbol and its hydrogens (OH, H2N): the glyphs' side bearings already separate them;
  // a wider gap reads as two labels ("H O").
  const HYDROGEN_GAP = 1;
  const widthCache = new Map();
  function textWidth(text, size, font) {
    const key = font + '|' + size + '|' + text;
    if (widthCache.has(key)) return widthCache.get(key);
    let width = String(text).length * size * 0.64;
    if (typeof document !== 'undefined') {
      measuringContext = measuringContext || document.createElement('canvas').getContext('2d');
      if (measuringContext) {
        measuringContext.font = size + 'px "' + font + '"';
        width = measuringContext.measureText(text).width;
      }
    }
    if (widthCache.size > 4096) widthCache.clear();
    widthCache.set(key, width);
    return width;
  }
  function atomLabels(g, opts = {}) {
    const s = {
        ...(styles[opts.style] || styles.standard),
        ...(opts.renderStyle || {}),
        ...(opts.font ? { font: opts.font } : {}),
        ...(opts.fontSize ? { size: opts.fontSize } : {}),
      },
      attached = new Set(g.bonds.flatMap(b => [b.a, b.b]));
    const visible = a => P.visible(g, a, opts, attached) || opts.nonbondingLabels?.has(a.displayOwner || a.id);
    const items = g.atoms.filter(visible).map(a => {
      const index = a.formulaIndex || 0;
      let h = index
          ? a.explicitHs || 0
          : opts.hydrogens === false || g.presentation?.hydrogenLabels === false || a.element === 'H'
            ? 0
            : implicitH(g, a),
        own = index ? index - 1 : a.element === 'H' ? implicitH(g, a) : 0,
        element = a.element,
        iso = a.isotope ? String(a.isotope) : '',
        charge =
          a.charge && (g.presentation?.coordinationCharges || !B.groups(g).some(q => q.ids.includes(a.id)))
            ? (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : '') + (a.charge > 0 ? '+' : '−')
            : '';
      const hydroxide = element === 'O' && a.charge === -1 && h === 1 && !attached.has(a.id) && !a.radicals;
      const policy = g.presentation?.oxidation,
        value =
          a.displayHydrogenIndex != null
            ? policy?.hydrogens?.[a.displayOwner]?.[a.displayHydrogenIndex]
            : policy?.values?.[a.id],
        oxidation = opts.oxidationActive && Number.isInteger(value) ? root.StudioAnnotations.roman(value) : '';
      const label = a.displayAlias || (hydroxide && !iso && g.depiction !== 'valence' ? '(OH)' : element);
      if (label !== element) h = 0;
      let ew = textWidth(label, s.size, s.font),
        iw = textWidth(iso, s.size * 0.65, s.font),
        cw =
          textWidth(charge, s.size * 0.65, s.font) + (oxidation ? textWidth(oxidation, s.size * 0.55, s.font) + 4 : 0),
        hw = h ? textWidth('H', s.size, s.font) + (h > 1 ? textWidth(h, s.size * 0.65, s.font) : 0) : 0;
      const hv = policy?.hydrogens?.[a.id],
        hydrogenOxidation =
          opts.oxidationActive && g.depiction === 'valence' && h && hv?.length === h && hv.every(v => v === hv[0])
            ? root.StudioAnnotations.roman(hv[0])
            : '';
      return {
        a,
        h,
        own,
        element,
        label,
        hydroxide,
        iso,
        charge,
        oxidation,
        hydrogenOxidation,
        ew,
        iw,
        cw,
        hw,
        x: a.x,
        y: a.y,
      };
    });
    const rect = (q, side, dx = 0, dy = 0) => {
      let left = q.ew / 2 + q.iw + 3,
        right = q.ew / 2 + q.cw + (q.own ? 6 : 0) + 3,
        top = s.size * 0.7,
        bottom = s.size * 0.7;
      if (q.h) {
        if (side === 'left') left += q.hw + HYDROGEN_GAP;
        else if (side === 'right') right += q.hw + HYDROGEN_GAP;
        else if (side === 'top') top += s.size * 1.15;
        else bottom += s.size * 1.15;
      }
      return { x: q.a.x + dx - left, y: q.a.y + dy - top, w: left + right, h: top + bottom };
    };
    const overlap = (a, b) =>
      Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const occupied = new Map(),
      grid = new Map(),
      cells = box => {
        const result = [];
        for (let x = Math.floor(box.x / 64); x <= Math.floor((box.x + box.w) / 64); x++)
          for (let y = Math.floor(box.y / 64); y <= Math.floor((box.y + box.h) / 64); y++) result.push(x + ':' + y);
        return result;
      },
      put = (id, box) => {
        const old = occupied.get(id);
        if (old) for (const cell of cells(old)) grid.get(cell)?.delete(id);
        occupied.set(id, box);
        for (const cell of cells(box)) {
          if (!grid.has(cell)) grid.set(cell, new Set());
          grid.get(cell).add(id);
        }
      };
    for (const q of items) put(q.a.id, rect({ ...q, h: 0 }, 'right'));
    for (const q of items) {
      const ns = neighbors(g, q.a.id),
        prefer = q.hydroxide
          ? 'right'
          : (ns.length && ns.reduce((v, n) => v + n.x - q.a.x, 0) > 4) ||
              (!ns.length && ['O', 'F', 'Cl', 'Br', 'I'].includes(q.element))
            ? 'left'
            : 'right';
      let best = null;
      for (const radius of ns.length ? [0] : [0, 24, 48, 72, 96]) {
        for (const [dx, dy] of radius
          ? [
              [0, -radius],
              [0, radius],
              [-radius, 0],
              [radius, 0],
              [-radius, -radius],
              [radius, radius],
            ]
          : [[0, 0]])
          for (const side of [prefer, prefer === 'left' ? 'right' : 'left', 'top', 'bottom']) {
            const box = rect(q, side, dx, dy);
            let collision = 0,
              near = new Set();
            for (const cell of cells(box)) for (const id of grid.get(cell) || []) near.add(id);
            for (const id of near) if (id !== q.a.id) collision += overlap(box, occupied.get(id));
            let rayPenalty = 0;
            if (q.h && ns.length) {
              const cx = q.a.x + dx,
                cy = q.a.y + dy,
                hx =
                  side === 'left'
                    ? cx - q.ew / 2 - q.iw - HYDROGEN_GAP
                    : side === 'right'
                      ? cx + q.ew / 2 + HYDROGEN_GAP
                      : cx,
                hy = side === 'top' ? cy - s.size * 1.15 : side === 'bottom' ? cy + s.size * 1.15 : cy;
              const hbox = {
                x: hx - (side === 'left' ? q.hw : side === 'right' ? 0 : q.hw / 2) - 1.5,
                y: hy - s.size * 0.55,
                w: q.hw + 3,
                h: s.size * 1.1,
              };
              for (const n of ns) {
                const vx = n.x - q.a.x,
                  vy = n.y - q.a.y,
                  length = Math.hypot(vx, vy);
                if (length < 0.01) continue;
                const covered = P.clipDistance(q.a, vx / length, vy / length, [hbox], length);
                if (covered > 0) {
                  const edge = g.bonds.find(b => (b.a === q.a.id && b.b === n.id) || (b.b === q.a.id && b.a === n.id));
                  rayPenalty += covered * covered * (edge?.order || 1) * 100;
                }
              }
            }
            let score =
              collision * 1000 +
              rayPenalty +
              (q.oxidation && side === 'top' ? 20000 : 0) +
              radius * 3 +
              (side === prefer ? 0 : side === 'top' || side === 'bottom' ? 5 : 2);
            if (!best || score < best.score) best = { box, side, dx, dy, score };
          }
        if (best.score < radius * 3 + 10) break;
      }
      Object.assign(q, { box: best.box, side: best.side, x: q.a.x + best.dx, y: q.a.y + best.dy });
      put(q.a.id, q.box);
    }
    for (const q of items) {
      const { x, y, ew, iw, cw, h, own, side, hw } = q,
        z = s.size;
      const chargeFormat = g.presentation?.formalCharges?.labels?.[q.a.id];
      q.glyphBoxes = [{ x: x - ew / 2 - 1, y: y - z * 0.43, w: ew + 2, h: z * 0.86 }];
      if (q.iso) q.glyphBoxes.push({ x: x - ew / 2 - iw - 2, y: y - z * 0.83, w: iw + 3, h: z * 0.68 });
      q.chargeX = x + ew / 2 + (h && side === 'right' ? hw + HYDROGEN_GAP : 0) + 1;
      q.chargeY = y - z * 0.45;
      const manual = root.StudioMarks?.position(g, q.a.id, 'charge');
      if (manual) {
        q.chargeX = q.a.x + manual.dx - cw / 2;
        q.chargeY = q.a.y + manual.dy;
      }
      const chargeScale = chargeFormat?.scale ?? 1,
        chargeWidth = q.charge ? textWidth(q.charge, z * 0.65, s.font) : 0;
      q.chargeX += (chargeFormat?.offset?.[0] ?? 0) * 40 + ((1 - chargeScale) * chargeWidth) / 2;
      q.chargeY -= (chargeFormat?.offset?.[1] ?? 0) * 40;
      q.chargeSize = z * 0.65 * chargeScale;
      q.chargeBox = {
        x: q.chargeX - 1,
        y: q.chargeY - q.chargeSize * 0.59,
        w: chargeWidth * chargeScale + 3,
        h: q.chargeSize * 1.05,
      };
      if (chargeFormat?.visible === false) q.charge = '';
      if (q.charge) q.glyphBoxes.push(q.chargeBox);
      if (own) q.glyphBoxes.push({ x: x + ew / 2, y: y, w: 8, h: z * 0.65 });
      if (h) {
        const hx = side === 'left' ? x - ew / 2 - iw - HYDROGEN_GAP : side === 'right' ? x + ew / 2 + HYDROGEN_GAP : x,
          hy = side === 'top' ? y - z * 1.15 : side === 'bottom' ? y + z * 1.15 : y;
        q.glyphBoxes.push({
          x: hx - (side === 'left' ? hw : side === 'right' ? 0 : hw / 2) - 1.5,
          y: hy - z * 0.43,
          w: hw + 3,
          h: z * 0.94,
        });
      }
    }
    return { items, s, oxidationActive: !!opts.oxidationActive };
  }
  function coordinationLayout(g, labels) {
    return B.groups(g).map(group => {
      const atoms = g.atoms.filter(a => group.ids.includes(a.id)),
        boxes = labels.items.filter(q => group.ids.includes(q.a.id)).map(q => q.box),
        x = Math.min(...atoms.map(a => a.x), ...boxes.map(b => b.x)) - 14,
        y = Math.min(...atoms.map(a => a.y), ...boxes.map(b => b.y)) - 14,
        right = Math.max(...atoms.map(a => a.x), ...boxes.map(b => b.x + b.w)) + 14,
        bottom = Math.max(...atoms.map(a => a.y), ...boxes.map(b => b.y + b.h)) + 14;
      return {
        ...group,
        x,
        y,
        right,
        bottom,
        box: { x, y: y - 5, w: right - x + (group.charge ? 27 : 4), h: bottom - y + 5 },
      };
    });
  }
  function depictionLayout(g, opts = {}) {
    const counts = root.ElectronView?.data(g),
      oxidationActive = !!(
        g.presentation?.oxidation?.visible && g.presentation.oxidation.stamp === root.StudioAnnotations?.stamp(g)
      ),
      graph = displayGraph(g, opts),
      nonbondingLabels = new Set(
        Object.entries(counts || {})
          .filter(([id, q]) => q.supported && q.pairs && root.ElectronView.shown(g, id))
          .map(([id]) => id),
      ),
      labels = atomLabels(graph, { ...opts, nonbondingLabels, oxidationActive }),
      electrons = root.ElectronView?.layout(graph, labels, counts, g, opts);
    const stereoNotes = graph.bonds
      .filter(
        b =>
          b.order === 2 &&
          b.stereo === 'STEREOANY' &&
          !graph.bonds.some(e => e !== b && e.style === 'wavy' && [b.a, b.b].some(id => e.a === id || e.b === id)),
      )
      .map(b => {
        const a = graph.atoms.find(a => a.id === b.a),
          z = graph.atoms.find(a => a.id === b.b);
        return { id: b.id, x: (a.x + z.x) / 2 - 30, y: Math.max(a.y, z.y) + 16, w: 60, h: 14 };
      });
    return {
      graph,
      ...labels,
      electrons,
      stereoNotes,
      coordination: coordinationLayout(graph, labels),
      oxidationLabels: root.StudioAnnotations?.layout(graph, labels) || [],
      partialLabels: root.StudioAnnotations?.partialLayout(g, { ...labels, graph }, electrons) || [],
    };
  }
  // Double-bond placement follows Octet Draw's render.ts (Sam Ellis, Apache-2.0).
  // Work in SVG coordinates and keep one continuous axis wherever an offset line is used.
  function doubleSide(a, z, nearA, nearZ, cycle, visible, style, choice) {
    if (choice !== 'auto') return choice === 'left' ? 1 : choice === 'right' ? -1 : 0;
    const length = Math.hypot(z.x - a.x, z.y - a.y),
      ux = (z.x - a.x) / length,
      uy = (z.y - a.y) / length;
    const side = p => Math.sign((p.y - a.y) * ux - (p.x - a.x) * uy);
    if (cycle) {
      const center = cycle.reduce((p, q) => ({ x: p.x + q.x / cycle.length, y: p.y + q.y / cycle.length }), {
        x: 0,
        y: 0,
      });
      return side(center);
    }
    if (style.multiplePosition === 'centered') return 0;
    const linear = (atom, near, dx, dy) =>
      near.length === 1 &&
      near[0].edge.order === 2 &&
      ((near[0].point.x - atom.x) * dx + (near[0].point.y - atom.y) * dy) / near[0].length < -0.95;
    if (linear(a, nearA, ux, uy) || linear(z, nearZ, -ux, -uy) || (visible(a) && visible(z))) return 0;
    if (!nearA.length || !nearZ.length) {
      const [inner, near] = nearA.length ? [a, nearA] : [z, nearZ];
      if (near.length === 1 && !visible(inner)) return side(near[0].point);
      return 0;
    }
    const votes = [...nearA, ...nearZ].map(({ point }) => side(point));
    return Math.sign(votes.reduce((sum, value) => sum + value, 0)) || votes.find(Boolean) || 0;
  }
  function bondGeometry(g, map, adjacency, cycles, circleEdges, visible, style) {
    const geometry = new Map(),
      joins = new Map();
    const neighbors = (atom, bond) =>
      adjacency
        .get(atom.id)
        .filter(edge => edge.id !== bond.id && !B.contact(edge))
        .map(edge => {
          const point = map[edge.a === atom.id ? edge.b : edge.a];
          return { edge, point, length: Math.hypot(point.x - atom.x, point.y - atom.y) };
        })
        .filter(({ point, length }) => !point.displayHidden && length > 0.01);
    const joinKey = (edge, atom) => edge.id + ':' + atom.id;
    for (const b of g.bonds) {
      if (b.order < 2 || B.contact(b) || circleEdges.has(b.id) || ['wedge', 'hash', 'crossed'].includes(b.style))
        continue;
      const a = map[b.a],
        z = map[b.b],
        dx = z.x - a.x,
        dy = z.y - a.y,
        l = Math.hypot(dx, dy);
      if (l < 0.01 || a.displayHidden || z.displayHidden) continue;
      const ux = dx / l,
        uy = dy / l,
        px = -uy,
        py = ux,
        nearA = neighbors(a, b),
        nearZ = neighbors(z, b);
      const cycle = cycles.get(b.id),
        side =
          b.order === 2
            ? doubleSide(
                a,
                z,
                nearA,
                nearZ,
                cycle?.map(id => map[id]),
                visible,
                style,
                g.presentation?.multipleBonds?.[b.id] || 'auto',
              )
            : 0;
      const offsets =
        b.order === 3 ? [0, -style.gap, style.gap] : side ? [0, side * style.gap] : [-style.gap / 2, style.gap / 2];
      const end = (atom, near, vx, vy, off) => {
        if (visible(atom) || !off) return 0;
        const localSide = Math.sign(off) * (atom === a ? 1 : -1);
        const rays = near
          .map(({ edge, point, length }) => {
            const nx = (point.x - atom.x) / length,
              ny = (point.y - atom.y) / length;
            return { edge, length, nx, ny, along: nx * vx + ny * vy, cross: vx * ny - vy * nx };
          })
          .filter(q => q.cross * localSide > 0.035);
        if (!rays.length) return 0;
        rays.sort((p, q) => q.along - p.along);
        const ray = rays[0],
          canJoin =
            b.order === 2 &&
            !side &&
            !cycle &&
            ray.edge.order === 1 &&
            !['wedge', 'hash', 'wavy'].includes(ray.edge.style) &&
            (!ray.edge.kind || ray.edge.kind === 'covalent');
        const reach = Math.abs(off / ray.cross),
          meeting = reach * ray.along;
        if (canJoin && reach < ray.length * 0.33 && Math.abs(meeting) < l * 0.35) {
          const key = joinKey(ray.edge, atom);
          if (cycles.get(ray.edge.id)) return meeting;
          if (!joins.has(key)) {
            joins.set(key, { x: atom.x + ray.nx * reach, y: atom.y + ray.ny * reach });
            return meeting;
          }
        }
        // At an unsubstituted or trans end the extra line runs to the end.
        // On the inside of a corner, the angle bisector keeps the extra line clear.
        const bisector = (Math.abs(off) * (1 + ray.along)) / Math.abs(ray.cross);
        const clearance = (style.line + 0.2) / Math.abs(ray.cross);
        return Math.min(l * 0.42, Math.max(cycle ? l * (style.ringTrim ?? 0.13) : 0, bisector, meeting + clearance));
      };
      geometry.set(b.id, {
        side,
        offsets,
        ends: new Map(offsets.map(off => [off, [end(a, nearA, ux, uy, off), end(z, nearZ, -ux, -uy, off)]])),
      });
    }
    return { geometry, joins, joinKey };
  }
  function graphSVG(g, opts = {}) {
    const validIds = new Set(g.atoms.map(a => a.id));
    if (g.bonds.some(b => !validIds.has(b.a) || !validIds.has(b.b)))
      g = { ...g, bonds: g.bonds.filter(b => validIds.has(b.a) && validIds.has(b.b)) };
    const s = {
      ...(styles[opts.style] || styles.standard),
      ...(opts.renderStyle || {}),
      ...(opts.font ? { font: opts.font } : {}),
      ...(opts.fontSize ? { size: opts.fontSize } : {}),
    };
    const sourceGraph = g,
      labels = depictionLayout(g, opts);
    g = labels.graph;
    const byId = new Map(labels.items.map(q => [q.a.id, q]));
    let out = '',
      map = Object.fromEntries(g.atoms.map(a => [a.id, a]));
    const adjacency = new Map(g.atoms.map(a => [a.id, []]));
    for (const edge of g.bonds) {
      adjacency.get(edge.a)?.push(edge);
      adjacency.get(edge.b)?.push(edge);
    }
    const visible = a => byId.has(a.id);
    const circles =
        sourceGraph.presentation?.viewMode === 'spatial'
          ? []
          : (root.StudioAromatic?.circles(sourceGraph) || []).filter(ids =>
              ids.every(id => map[id] && !map[id].displayHidden),
            ),
      circleEdges = new Set(
        circles.flatMap(ids =>
          ids.map(
            (id, i) =>
              g.bonds.find(
                b =>
                  (b.a === id && b.b === ids[(i + 1) % ids.length]) ||
                  (b.b === id && b.a === ids[(i + 1) % ids.length]),
              )?.id,
          ),
        ),
      ),
      cycles = new Map(g.bonds.map(edge => [edge.id, findCycle(g, edge)]));
    for (const a of g.atoms)
      if (a.highlightColor && !a.displayHidden) {
        const label = byId.get(a.id);
        out += `<circle class="atom-highlight" data-highlight-atom="${a.id}" cx="${label?.x ?? a.x}" cy="${label?.y ?? a.y}" r="11" fill="${a.highlightColor}" fill-opacity=".16" pointer-events="none"/>`;
      }
    for (const id of opts.selectedAtoms || []) {
      const a = map[id];
      if (!a) continue;
      const q = byId.get(id),
        b = q?.box;
      out += b
        ? `<rect class="atom-selection" x="${b.x - 4}" y="${b.y - 3}" width="${b.w + 8}" height="${b.h + 6}" rx="5" fill="#76a7ff" fill-opacity=".14" stroke="#477cdd" stroke-opacity=".6"/>`
        : `<circle class="atom-selection" cx="${a.x}" cy="${a.y}" r="11" fill="#76a7ff" fill-opacity=".14" stroke="#477cdd"/>`;
    }

    const { geometry, joins, joinKey } = bondGeometry(g, map, adjacency, cycles, circleEdges, visible, s);
    // Mitered joins close ring corners without extending or shortening any edge.
    // Do not use round blobs at junctions: their diameter varies with line weight.
    for (const atom of g.atoms)
      if (!visible(atom) && !atom.displayHidden) {
        const edges = (adjacency.get(atom.id) || []).filter(
          b => cycles.get(b.id) && !B.contact(b) && (!b.style || b.style === 'plain') && b.order <= 2,
        );
        for (let i = 0; i < edges.length; i++)
          for (let j = i + 1; j < edges.length; j++) {
            const point = b => {
                const q = map[b.a === atom.id ? b.b : b.a],
                  l = Math.hypot(q.x - atom.x, q.y - atom.y),
                  d = Math.min(l * 0.12, s.line * 2);
                return { x: atom.x + ((q.x - atom.x) / l) * d, y: atom.y + ((q.y - atom.y) / l) * d };
              },
              a = point(edges[i]),
              z = point(edges[j]);
            out += `<path class="ring-junction" data-vertex="${atom.id}" d="M${a.x},${a.y} L${atom.x},${atom.y} L${z.x},${z.y}" fill="none" stroke="currentColor" stroke-width="${s.line}" stroke-linejoin="miter" stroke-miterlimit="4" stroke-linecap="butt"/>`;
          }
      }
    for (let b of g.bonds) {
      if (circleEdges.has(b.id)) b = { ...b, order: 1 };
      let a = map[b.a],
        z = map[b.b];
      if (!a || !z || a.displayHidden || z.displayHidden) continue;
      let dx = z.x - a.x,
        dy = z.y - a.y,
        l = Math.hypot(dx, dy);
      if (l < 0.01) continue;
      let ux = dx / l,
        uy = dy / l,
        px = -uy,
        py = ux;
      const pad = (q, vx, vy) => P.clipDistance(q, vx, vy, byId.get(q.id)?.glyphBoxes, l);
      let padA = pad(a, ux, uy),
        padB = pad(z, -ux, -uy);
      if (padA + padB > l - 3) {
        const k = Math.max(0, (l - 3) / (padA + padB));
        padA *= k;
        padB *= k;
      }
      let x = a.x + ux * padA,
        y = a.y + uy * padA,
        x2 = z.x - ux * padB,
        y2 = z.y - uy * padB;
      const clipped = (atom, vx, vy, off) => {
        const start = { x: atom.x + px * off, y: atom.y + py * off },
          distance = P.clipDistance(start, vx, vy, byId.get(atom.id)?.glyphBoxes, l);
        return { x: start.x + vx * distance, y: start.y + vy * distance };
      };
      const plan = geometry.get(b.id);
      const ends = off => {
        const [ta, tz] = plan?.ends.get(off) || [0, 0];
        const point = (atom, vx, vy, trim, base) => {
          if (!off) return (b.order === 1 ? joins.get(joinKey(b, atom)) : undefined) || base;
          if (visible(atom)) return clipped(atom, vx, vy, off);
          return { x: atom.x + px * off + vx * trim, y: atom.y + py * off + vy * trim };
        };
        return { start: point(a, ux, uy, ta, { x, y }), end: point(z, -ux, -uy, tz, { x: x2, y: y2 }) };
      };
      const stroke = (p, q, cls = 'bond-stroke') =>
        `<path class="${cls}" d="M${p.x},${p.y} L${q.x},${q.y}" fill="none" stroke="currentColor" stroke-width="${s.line}" stroke-linecap="${s.cap || 'round'}"/>`;
      const line = (off, cls) => {
        const p = ends(off);
        return stroke(p.start, p.end, cls);
      };
      out += `<g data-bond="${b.id}" class="bond"${b.highlightColor ? ` style="color:${b.highlightColor}"` : opts.highlightColor ? ` style="color:${opts.highlightColor}"` : ''}><path class="hit" d="M${a.x},${a.y} L${z.x},${z.y}" fill="none" stroke="transparent" stroke-width="15"/>`;
      const change = opts.changedBonds?.find(q => q.id === b.id);
      if (change)
        out += `<path class="changed-bond" d="M${a.x},${a.y} L${z.x},${z.y}" stroke="${change.kind === 'formed' ? '#49a77b' : change.kind === 'broken' ? '#de7764' : '#ad8bda'}" stroke-opacity=".3" stroke-width="11" stroke-linecap="round"/>`;
      if (opts.selectedBond === b.id || opts.selectedBonds?.includes(b.id))
        out += `<path class="bond-selection" data-selected-bond="${b.id}" pointer-events="none" d="M${a.x},${a.y} L${z.x},${z.y}" stroke="#9dd8cc" stroke-width="10" stroke-linecap="round"/>`;
      if (B.contact(b)) {
        out += `<path class="noncovalent-contact ${b.kind}" d="M${x},${y} L${x2},${y2}" fill="none" stroke="currentColor" stroke-width="${s.line}" stroke-dasharray="${b.kind === 'ionic' ? '1 6' : '1 4'}" stroke-linecap="round"/>`;
      } else if (b.kind === 'coordinate' && b.coordinateStyle === 'arrow') {
        out +=
          line(0) +
          `<path class="coordinate-arrow" d="M${x2 - ux * 8 + px * 3.5},${y2 - uy * 8 + py * 3.5} L${x2},${y2} L${x2 - ux * 8 - px * 3.5},${y2 - uy * 8 - py * 3.5}" fill="none" stroke="currentColor" stroke-width="${s.line}"/>`;
      } else if (['wedge', 'hash'].includes(b.style) && b.order > 1) {
        const gap = Math.max(s.gap, 5.5),
          offsets = b.order === 2 ? [-gap / 2, gap / 2] : [-gap, 0, gap],
          width = Math.min(2.15, gap * 0.33);
        for (const offset of offsets) {
          const start = { x: x + px * offset, y: y + py * offset },
            end = { x: x2 + px * offset, y: y2 + py * offset };
          if (b.style === 'wedge')
            out += `<path class="multiple-wedge" d="M${start.x},${start.y} L${end.x + px * width},${end.y + py * width} L${end.x - px * width},${end.y - py * width}Z" fill="currentColor"/>`;
          else
            for (const h of P.hashedWedge(start, end, s.line, { spacing: s.hashSpacing, width: s.wedgeWidth }).map(
              h => {
                const mx = (h.x1 + h.x2) / 2,
                  my = (h.y1 + h.y2) / 2;
                return {
                  ...h,
                  x1: mx + (h.x1 - mx) * 0.38,
                  y1: my + (h.y1 - my) * 0.38,
                  x2: mx + (h.x2 - mx) * 0.38,
                  y2: my + (h.y2 - my) * 0.38,
                };
              },
            ))
              out += `<path class="hash-stroke multiple-wedge" d="M${h.x1},${h.y1} L${h.x2},${h.y2}" stroke="currentColor" stroke-width="${h.width}"/>`;
        }
      } else if (b.style === 'wedge' && b.order === 1)
        out += `<path d="M${x},${y} L${x2 + px * (s.wedgeWidth || 5)},${y2 + py * (s.wedgeWidth || 5)} L${x2 - px * (s.wedgeWidth || 5)},${y2 - py * (s.wedgeWidth || 5)}Z" fill="currentColor"/>`;
      else if (b.style === 'hash' && b.order === 1) {
        for (const h of P.hashedWedge({ x, y }, { x: x2, y: y2 }, s.line, {
          spacing: s.hashSpacing,
          width: s.wedgeWidth,
        }))
          out += `<path class="hash-stroke" d="M${h.x1},${h.y1} L${h.x2},${h.y2}" stroke="currentColor" stroke-width="${h.width}"/>`;
      } else if (b.style === 'wavy' && b.order === 1) {
        const { start, end } = ends(0);
        let p = `M${start.x},${start.y}`;
        for (let i = 1; i <= 12; i++) {
          const t = i / 12,
            k = (i % 2 ? 2 : -2) * Math.sin(Math.PI * t);
          p += ` L${start.x + (end.x - start.x) * t + px * k},${start.y + (end.y - start.y) * t + py * k}`;
        }
        out += `<path class="wavy-stroke" d="${p}" fill="none" stroke="currentColor" stroke-width="${s.line}" stroke-linejoin="round"/>`;
      } else if (b.style === 'crossed' && b.order === 2)
        out += `<path d="M${x + (px * s.gap) / 2},${y + (py * s.gap) / 2} L${x2 - (px * s.gap) / 2},${y2 - (py * s.gap) / 2} M${x - (px * s.gap) / 2},${y - (py * s.gap) / 2} L${x2 + (px * s.gap) / 2},${y2 + (py * s.gap) / 2}" fill="none" stroke="currentColor" stroke-width="${s.line}"/>`;
      else if (plan) {
        for (const off of plan.offsets)
          out += line(
            off,
            off && plan.side
              ? cycles.get(b.id)
                ? 'bond-stroke ring-inner'
                : 'bond-stroke multiple-secondary'
              : undefined,
          );
      } else out += line(0);
      out += '</g>';
    }
    for (const ids of circles) {
      const points = ids.map(id => map[id]),
        cx = points.reduce((v, p) => v + p.x, 0) / ids.length,
        cy = points.reduce((v, p) => v + p.y, 0) / ids.length,
        shortest = Math.min(
          ...points.map((p, i) =>
            Math.hypot(p.x - points[(i + 1) % points.length].x, p.y - points[(i + 1) % points.length].y),
          ),
        ),
        radius = root.StudioOctetGeometry?.ringCircleRadius(ids.length, shortest, s.gap / shortest) || shortest * 0.55;
      out += `<circle class="aromatic-circle" data-ring="${ids.join(' ')}" cx="${cx}" cy="${cy}" r="${Math.max(2, radius)}" fill="none" stroke="currentColor" stroke-width="${s.line}"/>`;
    }
    for (let a of g.atoms) {
      if (a.displayHidden) continue;
      out += `<g data-atom="${a.id}" class="atom">`;

      if (visible(a)) {
        const q = byId.get(a.id),
          { x, y, h, own, ew, iw, cw, side } = q;
        const fill =
          a.highlightColor ||
          (a.displayOwner && map[a.displayOwner]?.highlightColor) ||
          opts.highlightColor ||
          (opts.color
            ? { O: '#c84745', N: '#3159b2', S: '#a17f13', Cl: '#378a50', F: '#378a50', Br: '#964636', P: '#b1691b' }[
                a.element
              ] || '#172b2a'
            : s.ink || '#162927');
        const text = (value, xx, yy, size = s.size, anchor = 'middle') =>
          `<text x="${xx}" y="${yy}" text-anchor="${anchor}" dominant-baseline="central" font-family="${esc(s.font)}" font-size="${size}" fill="${fill}" stroke="white" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${value}</text>`;
        if ((x !== a.x || y !== a.y) && neighbors(g, a.id).length)
          out += `<path class="label-leader" stroke-dasharray="2 3" d="M${a.x},${a.y} L${x},${y}" fill="none" stroke="#8b9a93" stroke-width=".7"/>`;
        out += text(
          a.displayAlias
            ? esc(q.label).replace(/([A-Z][a-z]?)(\d+)/g, '$1<tspan baseline-shift="sub" font-size="65%">$2</tspan>')
            : esc(q.label),
          x,
          y,
        );
        if (q.iso) out += text(q.iso, x - ew / 2 - 1, y - s.size * 0.45, s.size * 0.65, 'end');

        if (own) out += text(String(1 + own), x + ew / 2 + 1, y + s.size * 0.3, s.size * 0.65, 'start');
        if (h) {
          let value = 'H' + (h > 1 ? `<tspan baseline-shift="sub" font-size="65%">${h}</tspan>` : '');
          const hx =
              side === 'left' ? x - ew / 2 - iw - HYDROGEN_GAP : side === 'right' ? x + ew / 2 + HYDROGEN_GAP : x,
            hy = side === 'top' ? y - s.size * 1.15 : side === 'bottom' ? y + s.size * 1.15 : y;
          out += text(value, hx, hy, s.size, side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle');
        }
        out += `<rect class="hit" x="${q.box.x}" y="${q.box.y}" width="${q.box.w}" height="${q.box.h}" fill="transparent"/>`;
      }

      out += `<circle class="hit" cx="${a.x}" cy="${a.y}" r="10" fill="transparent"/></g>`;
      if (opts.issueAtoms?.includes(a.id))
        out += `<circle class="chem-issue ${opts.flash ? 'flash' : ''}" cx="${a.x}" cy="${a.y}" r="17" fill="#ed70451a" stroke="#d64f3d" stroke-width="2" pointer-events="none"/>`;
      if (opts.stereoLabels && a.cip)
        out += `<text x="${a.x + 10}" y="${a.y - 20}" font-size="10" fill="#386b98" font-family="Helvetica">${esc(a.cip)}</text>`;
      if (opts.atomMaps && a.atomMap && (!opts.atomMapNumbers || opts.atomMapNumbers.includes(a.atomMap)))
        out += `<text class="atom-map" x="${a.x - 10}" y="${a.y + 24}" font-size="11" fill="${a.highlightColor || opts.highlightColor || '#8057a2'}" font-family="Helvetica" stroke="white" stroke-width="2" paint-order="stroke">${a.atomMap}</text>`;
    }
    for (const q of labels.coordination || []) {
      out += `<g class="coordination-bracket" fill="none" stroke="${s.ink || '#162927'}" stroke-width="${s.line}"><path d="M${q.x + 7},${q.y} H${q.x} V${q.bottom} H${q.x + 7} M${q.right - 7},${q.y} H${q.right} V${q.bottom} H${q.right - 7}"/></g>`;
      if (q.charge)
        out += `<text class="coordination-charge" x="${q.right + 4}" y="${q.y + 5}" font-size="${s.size * 0.72}" font-family="${esc(s.font)}" fill="${s.ink || '#162927'}">${Math.abs(q.charge) > 1 ? Math.abs(q.charge) : ''}${q.charge > 0 ? '+' : '−'}</text>`;
    }
    for (const n of labels.oxidationLabels || [])
      out += `<text class="oxidation-number" data-oxidation-atom="${esc(n.atom)}" x="${n.box.x}" y="${n.box.y + n.size * 0.8}" font-size="${n.size}" font-family="${esc(s.font)}" fill="#274a68" stroke="white" stroke-width="2" paint-order="stroke">${n.value}</text>`;
    for (const n of labels.partialLabels || [])
      out += root.StudioMarks.wrap(
        n.atom,
        'partial',
        n.box,
        `<text class="partial-charge" data-partial-atom="${esc(n.atom)}" x="${n.box.x + n.box.w / 2}" y="${n.box.y + n.size * 0.8}" text-anchor="middle" font-size="${n.size}" font-family="${esc(s.font)}" fill="${s.ink || '#162927'}" stroke="white" stroke-width="2" paint-order="stroke">${esc(n.value)}</text>`,
        opts.interactiveMarks,
      );
    for (const n of labels.stereoNotes)
      out += `<text data-stereo-note="${n.id}" x="${n.x + n.w / 2}" y="${n.y + 10}" text-anchor="middle" font-family="Helvetica" font-size="10" fill="currentColor" stroke="white" stroke-width="3" paint-order="stroke">E/Z offen</text>`;
    for (const q of labels.items.filter(q => q.charge)) {
      const svg = `<text x="${q.chargeX}" y="${q.chargeY}" dominant-baseline="central" font-family="${esc(s.font)}" font-size="${q.chargeSize}" fill="currentColor">${q.charge}</text>`;
      out += root.StudioMarks.wrap(q.a.id, 'charge', q.chargeBox, svg, opts.interactiveMarks);
    }
    for (const unit of labels.electrons?.items || [])
      out += root.StudioMarks.wrap(
        unit.atom,
        unit.key,
        { x: unit.center.x - 4, y: unit.center.y - 4, w: 8, h: 8 },
        `<g class="nonbonding-electrons" data-electron-atom="${unit.atom}" data-electron-kind="${unit.kind}">${unit.kind === 'pair' && g.presentation?.electronPairStyle === 'line' ? `<path class="electron-pair-line" d="M${unit.dots[0].x},${unit.dots[0].y} L${unit.dots[1].x},${unit.dots[1].y}" fill="none" stroke="${map[unit.atom]?.highlightColor || opts.highlightColor || 'currentColor'}" stroke-width="${s.line}" stroke-linecap="round"/>` : unit.dots.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${labels.electrons.radius}" fill="${map[unit.atom]?.highlightColor || opts.highlightColor || 'currentColor'}"/>`).join('')}</g>`,
        opts.interactiveMarks,
      );
    const graphics =
      sourceGraph.presentation?.viewMode === 'spatial'
        ? []
        : (sourceGraph.graphics || []).filter(o => o.kind === 'symbol');
    const behind = graphics.filter(o => o.behind),
      front = graphics.filter(o => !o.behind);
    if (behind.length) out = reactionSVG({ objects: behind }, opts) + out;
    if (front.length) out += reactionSVG({ objects: front }, opts);
    return s.ink ? `<g style="color:${s.ink}">${out}</g>` : out;
  }
  function arrowSVG(o, opts = {}) {
    if (o.highlightColor && !opts.ignoreObjectHighlight)
      return `<g style="color:${o.highlightColor}" data-highlight="${o.highlightColor}">${arrowSVG(o, { ...opts, ignoreObjectHighlight: true })}</g>`;
    if (root.StudioObjects?.supports(o)) return root.StudioObjects.render(o, opts);
    const x = o.x,
      y = o.y,
      x2 = o.x2 ?? x + 130,
      y2 = o.y2 ?? y,
      dx = x2 - x,
      dy = y2 - y,
      ang = Math.atan2(dy, dx),
      ux = Math.cos(ang),
      uy = Math.sin(ang),
      px = -uy,
      py = ux;
    const path = (d, w = 1.6) =>
      `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const head = (xx, yy, ux, uy, one = false, length = 10, width = 4, stroke = 1.6) =>
      path(
        `M${xx - ux * length - uy * width},${yy - uy * length + ux * width} L${xx},${yy}${one ? '' : ` L${xx - ux * length + uy * width},${yy - uy * length - ux * width}`}`,
        stroke,
      );
    const text = (txt, xx, yy, size = 18) =>
      `<text x="${xx}" y="${yy}" text-anchor="middle" dominant-baseline="central" font-family="${esc(opts.font || 'Helvetica')}" font-size="${size}" fill="currentColor">${esc(txt)}</text>`;
    let out = '';
    if (o.octetArrow && root.StudioObjects?.supports({ ...o, type: 'gfx:import-arrow' }))
      out = root.StudioObjects.render({ ...o, type: 'gfx:import-arrow', artwork: o.octetArrow });
    else if (o.type === 'text' || o.type === 'plus' || o.type === 'minus' || o.type === 'charge')
      out = text(
        o.type === 'plus' ? '+' : o.type === 'minus' ? '−' : o.text || '',
        x,
        y,
        o.size || (['plus', 'minus'].includes(o.type) ? 26 : 18),
      );
    else if (o.type === 'radical' || o.type === 'lonePair') {
      out = `<circle cx="${x}" cy="${y}" r="2.2" fill="currentColor"/>`;
      if (o.type === 'lonePair') out += `<circle cx="${x + 7}" cy="${y}" r="2.2" fill="currentColor"/>`;
    } else if (o.type === 'bracket') {
      out = path(
        `M${x + 10},${y} L${x},${y} L${x},${y2} L${x + 10},${y2} M${x2 - 10},${y} L${x2},${y} L${x2},${y2} L${x2 - 10},${y2}`,
      );
      if (o.text) out += text(o.text, x2 + 12, y2, 14);
    } else if (o.type === 'electron' || o.type === 'fishhook') {
      let bend = o.bend ?? -50,
        cx = (x + x2) / 2 + (o.control?.dx ?? px * bend),
        cy = (y + y2) / 2 + (o.control?.dy ?? py * bend);
      const stroke = o.lineWidth || Math.max(0.5, (opts.renderStyle?.line || 1.6) * 0.58);
      const single = o.type === 'fishhook';
      const length = Math.min(single ? 14 : 11.4, Math.hypot(dx, dy) * (single ? 0.44 : 0.36));
      const barb = length * (single ? 0.46 : 0.34);
      out = path(`M${x},${y} Q${cx},${cy} ${x2},${y2}`, stroke);
      const theta = Math.atan2(y2 - cy, x2 - cx);
      if (length > 0) out += head(x2, y2, Math.cos(theta), Math.sin(theta), single, length, barb, stroke);
    } else if (o.type === 'equilibrium') {
      const stroke = o.lineWidth || opts.renderStyle?.line || 1.6;
      const length = Math.hypot(dx, dy),
        gap = Math.max(stroke * 1.75, (opts.bondLength || 40) * 0.11),
        ratio = o.ratio > 0 ? o.ratio : 1;
      for (const direction of [1, -1]) {
        const fraction = direction === 1 ? Math.min(1, ratio) : Math.min(1, 1 / ratio);
        const half = (length * fraction) / 2,
          barb = Math.min(stroke * 10, half * 1.06);
        const mx = (x + x2) / 2 - px * gap * direction,
          my = (y + y2) / 2 - py * gap * direction;
        const vx = ux * direction,
          vy = uy * direction,
          tx = mx + vx * half,
          ty = my + vy * half;
        if (barb > 0)
          out += path(
            `M${mx - vx * half},${my - vy * half} L${tx},${ty} L${tx - vx * barb + vy * barb * 0.47},${ty - vy * barb - vx * barb * 0.47}`,
            stroke,
          );
      }
    } else if (o.type === 'retro') {
      out =
        path(
          `M${x + px * 3},${y + py * 3} L${x2 - ux * 12 + px * 3},${y2 - uy * 12 + py * 3} M${x - px * 3},${y - py * 3} L${x2 - ux * 12 - px * 3},${y2 - uy * 12 - py * 3}`,
        ) + head(x2, y2, ux, uy);
    } else {
      out = path(`M${x},${y} L${x2},${y2}`);
      if (o.type !== 'line') out += head(x2, y2, ux, uy);
      if (o.type === 'resonance') out += head(x, y, -ux, -uy);
    }
    if (!['text', 'plus', 'charge', 'bracket', 'radical', 'lonePair'].includes(o.type)) {
      if (o.text) {
        const lines = String(o.text).split('\n');
        lines.forEach((line, i) => {
          out += text(line, (x + x2) / 2, (y + y2) / 2 - 23 - 18 * (lines.length - 1 - i), 15);
        });
      }
      if (o.below)
        String(o.below)
          .split('\n')
          .forEach((line, i) => {
            out += text(line, (x + x2) / 2, (y + y2) / 2 + 24 + 18 * i, 15);
          });
    }
    return out;
  }
  function reactionSVG(r, opts = {}) {
    let out = '';
    for (let o of r.objects || []) {
      out += `<g data-object="${o.id}"${o.highlightColor ? ` style="color:${o.highlightColor}"` : ''}>`;
      if (o.kind === 'molecule')
        out +=
          `<g transform="translate(${o.x} ${o.y}) scale(${o.scale || 1})"${o.highlightColor ? ` style="color:${o.highlightColor}"` : ''}>${graphSVG(o.graph, { ...opts, highlightColor: o.highlightColor, ...root.Workflows?.reactionView(r, o) })}</g>` +
          (objectLabel(o)
            ? `<text class="molecule-caption" data-molecule-label="${esc(o.id)}" pointer-events="bounding-box" x="${labelBounds(o, opts).cx}" y="${labelBounds(o, opts).baseline}" text-anchor="middle" font-size="14" font-family="${esc(opts.renderStyle?.font || opts.font || 'Arial')}">${esc(objectLabel(o))}</text>`
            : '');
      else out += arrowSVG(o, opts);
      if (o.kind === 'molecule' && Number(o.coefficient) > 0 && Number(o.coefficient) !== 1) {
        let b = moleculeBox(o);
        out += `<text x="${b.x - 8}" y="${o.y}" text-anchor="end" dominant-baseline="central" font-family="${esc(opts.font || 'Helvetica')}" font-size="18">${Number(o.coefficient)}</text>`;
      }
      out += '</g>';
    }
    return out;
  }
  function svg(content, w, h, viewBox) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox || `0 0 ${w} ${h}`}" style="color:#162927">${content}</svg>`;
  }
  function setBondAngle(g, bid, degrees) {
    let b = g.bonds.find(x => x.id === bid);
    if (!b) throw Error(tr('Zuerst eine Bindung wählen.', 'Choose a bond first.'));
    let a = g.atoms.find(x => x.id === b.a),
      z = g.atoms.find(x => x.id === b.b),
      visited = new Set([z.id]),
      stack = [z.id];
    while (stack.length) {
      let cur = stack.pop();
      for (let edge of g.bonds) {
        if (edge.id === bid) continue;
        if (edge.a !== cur && edge.b !== cur) continue;
        let id = edge.a === cur ? edge.b : edge.a;
        if (!visited.has(id)) {
          visited.add(id);
          stack.push(id);
        }
      }
    }
    if (visited.has(a.id))
      throw Error(
        tr(
          'Eine Ringbindung kann nicht unabhängig gedreht werden. Atome manuell verschieben oder den Ring aufräumen.',
          'A ring bond cannot be rotated on its own. Move atoms by hand or tidy up the ring.',
        ),
      );
    let old = Math.atan2(z.y - a.y, z.x - a.x),
      delta = (degrees * Math.PI) / 180 - old;
    g.atoms
      .filter(p => visited.has(p.id))
      .forEach(p => {
        let x = p.x - a.x,
          y = p.y - a.y;
        p.x = a.x + x * Math.cos(delta) - y * Math.sin(delta);
        p.y = a.y + x * Math.sin(delta) + y * Math.cos(delta);
      });
  }
  function deleteAtoms(g, ids) {
    let set = new Set(ids);
    g.atoms = g.atoms.filter(a => !set.has(a.id));
    g.bonds = g.bonds.filter(b => !set.has(b.a) && !set.has(b.b));
    if (g.spectra)
      for (const row of g.spectra)
        if (row.links)
          for (const key of Object.keys(row.links)) row.links[key] = row.links[key].filter(id => !set.has(id));
    P.prune(g);
    return g;
  }
  function setValenceAngle(g, ids, degrees) {
    if (ids.length !== 3 || !(degrees > 0 && degrees <= 180))
      throw Error(
        tr(
          'Drei aufeinanderfolgende Atome und einen Winkel größer als 0° bis einschließlich 180° wählen.',
          'Choose three consecutive atoms and an angle greater than 0° up to and including 180°.',
        ),
      );
    const [a, c, z] = ids.map(id => g.atoms.find(a => a.id === id));
    const first = g.bonds.find(b => (b.a === a.id && b.b === c.id) || (b.b === a.id && b.a === c.id));
    const bond = g.bonds.find(b => (b.a === z.id && b.b === c.id) || (b.b === z.id && b.a === c.id));
    if (!first || !bond)
      throw Error(
        tr(
          'Die drei gewählten Atome müssen nacheinander verbunden sein; das zweite Atom ist der Scheitel.',
          'The three chosen atoms must be bonded in sequence; the second atom is the vertex.',
        ),
      );
    const ref = Math.atan2(a.y - c.y, a.x - c.x),
      cur = Math.atan2(z.y - c.y, z.x - c.x),
      sign = Math.sin(cur - ref) >= 0 ? 1 : -1,
      target = ref + (sign * degrees * Math.PI) / 180;
    const flipped = bond.a !== c.id;
    if (flipped) [bond.a, bond.b] = [bond.b, bond.a];
    try {
      setBondAngle(g, bond.id, (target * 180) / Math.PI);
    } finally {
      if (flipped) [bond.a, bond.b] = [bond.b, bond.a];
    }
  }
  function findCycle(g, b) {
    let queue = [[b.a]],
      seen = new Set([b.a]);
    while (queue.length) {
      let path = queue.shift(),
        id = path.at(-1);
      if (path.length > 12) continue;
      for (let e of g.bonds) {
        if (e.id === b.id || B.contact(e) || (e.a !== id && e.b !== id)) continue;
        let next = e.a === id ? e.b : e.a;
        if (next === b.b) return [...path, next];
        if (!seen.has(next)) {
          seen.add(next);
          queue.push([...path, next]);
        }
      }
    }
    return null;
  }
  function segmentDistance(p, a, b) {
    let dx = b.x - a.x,
      dy = b.y - a.y,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function pickGraph(g, p, tolerance = 10, opts = {}) {
    const d = depictionLayout(g, opts);
    g = d.graph;
    let near = g.atoms
      .filter(a => !a.displayHidden)
      .map(a => ({ a, d: Math.hypot(a.x - p.x, a.y - p.y) }))
      .filter(x => x.d <= tolerance)
      .sort((a, b) => a.d - b.d)[0];
    if (near) return { atom: near.a.displayOwner || near.a.id };
    for (const q of [...d.items].reverse()) {
      let b = q.box;
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return { atom: q.a.displayOwner || q.a.id };
    }
    const map = Object.fromEntries(g.atoms.map(a => [a.id, a]));
    let bond = g.bonds
      .map(b => ({ b, d: map[b.a] && map[b.b] ? segmentDistance(p, map[b.a], map[b.b]) : Infinity }))
      .filter(x => x.d < tolerance * 0.7)
      .sort((a, b) => a.d - b.d)[0];
    return bond ? (bond.b.displayOwner ? { atom: bond.b.displayOwner } : { bond: bond.b.id }) : {};
  }
  function moleculeBox(o) {
    let b = bounds(o.graph),
      s = o.scale || 1;
    return { x: o.x + b.x * s, y: o.y + b.y * s, w: b.w * s, h: b.h * s };
  }
  function objectLabel(o) {
    return o.showLabel === false ? '' : String(o.label ?? (o.showLabel ? (o.name ?? '') : ''));
  }
  function labelBounds(o, opts = root.MoleculeRenderOptions?.() || {}) {
    if (o.kind !== 'molecule' || !objectLabel(o)) return null;
    const b = moleculeBox(o),
      offset = o.labelOffset || {},
      dx = Number.isFinite(offset.x) ? offset.x : 0,
      dy = Number.isFinite(offset.y) ? offset.y : 0,
      cx = o.x + dx,
      baseline = b.y + b.h + 22 + dy,
      half = textWidth(objectLabel(o), 14, opts.renderStyle?.font || opts.font || 'Arial') / 2 + 8;
    return { x: cx - half, y: baseline - 16, w: half * 2, h: 28, cx, baseline };
  }
  function objectBounds(o, opts = root.MoleculeRenderOptions?.() || {}) {
    if (root.StudioObjects?.supports(o)) return root.StudioObjects.bounds(o);
    if (o.kind === 'molecule') {
      const b = moleculeBox(o),
        caption = labelBounds(o, opts);
      let left = b.x,
        right = b.x + b.w,
        top = b.y,
        bottom = b.y + b.h;
      if (caption) {
        left = Math.min(left, caption.x);
        right = Math.max(right, caption.x + caption.w);
        top = Math.min(top, caption.y);
        bottom = Math.max(bottom, caption.y + caption.h);
      }
      if (Number(o.coefficient) > 0 && Number(o.coefficient) !== 1)
        left -= String(Number(o.coefficient)).length * 12 + 12;
      return { x: left, y: top, w: right - left, h: bottom - top };
    }
    if (['text', 'plus', 'charge'].includes(o.type)) {
      let w = Math.max(16, (o.text?.length || 1) * (o.size || 18) * 0.65);
      return { x: o.x - w / 2 - 5, y: o.y - 16, w: w + 10, h: 32 };
    }
    if (['radical', 'lonePair'].includes(o.type))
      return { x: o.x - 10, y: o.y - 10, w: o.type === 'lonePair' ? 27 : 20, h: 20 };
    if (['electron', 'fishhook'].includes(o.type)) {
      let pts = curvePoints(o);
      return rectForPoints(pts, 10);
    }
    if (o.type === 'bracket')
      return rectForPoints(
        [
          { x: o.x, y: o.y },
          { x: o.x2 ?? o.x + 80, y: o.y2 ?? o.y + 80 },
        ],
        12,
      );
    return rectForPoints(
      [
        { x: o.x, y: o.y },
        { x: o.x2 ?? o.x + 130, y: o.y2 ?? o.y },
      ],
      o.text || o.below ? 34 : 12,
    );
  }
  function rectForPoints(pts, pad = 0) {
    let x = Math.min(...pts.map(p => p.x)) - pad,
      y = Math.min(...pts.map(p => p.y)) - pad;
    return { x, y, w: Math.max(...pts.map(p => p.x)) - x + pad, h: Math.max(...pts.map(p => p.y)) - y + pad };
  }
  function curvePoints(o) {
    let x2 = o.x2 ?? o.x + 130,
      y2 = o.y2 ?? o.y,
      a = Math.atan2(y2 - o.y, x2 - o.x),
      cx = (o.x + x2) / 2 + (o.control?.dx ?? -Math.sin(a) * (o.bend ?? -50)),
      cy = (o.y + y2) / 2 + (o.control?.dy ?? Math.cos(a) * (o.bend ?? -50));
    return Array.from({ length: 25 }, (_, i) => {
      let t = i / 24;
      return {
        x: (1 - t) ** 2 * o.x + 2 * (1 - t) * t * cx + t * t * x2,
        y: (1 - t) ** 2 * o.y + 2 * (1 - t) * t * cy + t * t * y2,
      };
    });
  }
  function hitObject(o, p, tol = 10, opts = {}) {
    if (root.StudioObjects?.supports(o)) return root.StudioObjects.hit(o, p);
    let b = objectBounds(o);
    if (o.kind === 'molecule') {
      if (!o.graph.atoms.length) return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
      let q = { x: (p.x - o.x) / (o.scale || 1), y: (p.y - o.y) / (o.scale || 1) };
      return (
        Object.keys(pickGraph(o.graph, q, tol / (o.scale || 1), opts)).length > 0 ||
        !!pickObject(o.graph.graphics || [], q, tol / (o.scale || 1), opts) ||
        (() => {
          const label = labelBounds(o, opts);
          return label && p.x >= label.x && p.x <= label.x + label.w && p.y >= label.y && p.y <= label.y + label.h;
        })()
      );
    }
    if (['electron', 'fishhook'].includes(o.type)) {
      let pts = curvePoints(o);
      return pts.slice(1).some((q, i) => segmentDistance(p, pts[i], q) < tol);
    }
    if (['arrow', 'equilibrium', 'retro', 'resonance', 'line'].includes(o.type)) {
      if (segmentDistance(p, o, { x: o.x2 ?? o.x + 130, y: o.y2 ?? o.y }) < tol) return true;
      if (o.text || o.below) return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
      return false;
    }
    return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  }
  function pickObject(objects, p, tol = 10, opts = {}) {
    return [...objects].reverse().find(o => hitObject(o, p, tol, opts));
  }
  function translateObject(o, dx, dy) {
    o.x += dx;
    o.y += dy;
    if (Number.isFinite(o.x2)) o.x2 += dx;
    if (Number.isFinite(o.y2)) o.y2 += dy;
  }
  function alignObjects(objects, ids, mode) {
    let selected = objects.filter(o => ids.includes(o.id));
    if (selected.length < 2)
      throw Error(tr('Mindestens zwei Komponenten mit ⇧ auswählen.', 'Select at least two components with ⇧.'));
    let boxes = selected.map(objectBounds),
      left = Math.min(...boxes.map(b => b.x)),
      right = Math.max(...boxes.map(b => b.x + b.w)),
      top = Math.min(...boxes.map(b => b.y)),
      bottom = Math.max(...boxes.map(b => b.y + b.h));
    if (mode === 'distributeX' || mode === 'distributeY') {
      if (selected.length < 3)
        throw Error(
          tr('Zum Verteilen mindestens drei Komponenten auswählen.', 'Select at least three components to distribute.'),
        );
      let horiz = mode === 'distributeX',
        key = horiz ? 'x' : 'y',
        dim = horiz ? 'w' : 'h',
        items = selected.map((o, i) => ({ o, b: boxes[i] })).sort((a, b) => a.b[key] - b.b[key]),
        start = items[0].b[key],
        end = items.at(-1).b[key] + items.at(-1).b[dim],
        gap = (end - start - items.reduce((s, v) => s + v.b[dim], 0)) / (items.length - 1),
        cursor = start;
      for (let it of items) {
        translateObject(it.o, horiz ? cursor - it.b[key] : 0, horiz ? 0 : cursor - it.b[key]);
        cursor += it.b[dim] + gap;
      }
      return;
    }
    selected.forEach((o, i) => {
      let b = boxes[i],
        dx = 0,
        dy = 0;
      if (mode === 'horizontal') dy = (top + bottom) / 2 - (b.y + b.h / 2);
      if (mode === 'vertical') dx = (left + right) / 2 - (b.x + b.w / 2);
      if (mode === 'left') dx = left - b.x;
      if (mode === 'right') dx = right - b.x - b.w;
      if (mode === 'top') dy = top - b.y;
      if (mode === 'bottom') dy = bottom - b.y - b.h;
      translateObject(o, dx, dy);
    });
  }
  function pasteGraph(target, fragment) {
    const source = freshGraph(fragment);
    for (const a of source.atoms) {
      a.x += 40;
      a.y += 40;
    }
    for (const o of source.graphics || []) translateObject(o, 40, 40);
    const result = joinedGraph(target, source);
    if (source.graphics?.length) result.graphics = [...(target.graphics || []), ...source.graphics];
    return result;
  }
  const api = {
    pasteGraph,
    formulaLabel,
    depictionLayout,
    displayGraph,
    uid,
    clone,
    esc,
    styles,
    bounds,
    freshGraph,
    neighbors,
    components,
    eraseBond,
    freeAngle,
    appendTemplate,
    implicitH,
    graphSVG,
    reactionSVG,
    arrowSVG,
    svg,
    setBondAngle,
    setValenceAngle,
    deleteAtoms,
    findCycle,
    pickGraph,
    pickObject,
    moleculeBox,
    objectLabel,
    labelBounds,
    objectBounds,
    curvePoints,
    segmentDistance,
    translateObject,
    alignObjects,
  };
  if (typeof module !== 'undefined') module.exports = api;
  root.ChemDraw = api;
})(typeof window !== 'undefined' ? window : globalThis);
