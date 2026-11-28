const tr = (de, en) => (window.StudioLabel ? window.StudioLabel(de, en) : de);
const D = window.ChemDraw,
  StudioGeometry = window.StudioGeometry,
  StudioPresentation = window.StudioPresentation,
  StudioFlow = window.StudioFlow,
  StudioColors = window.StudioColors;
const opts = () => (window.MoleculeRenderOptions ? window.MoleculeRenderOptions() : { style: 'acs' });
const chem = (...args) => window.chem(...args);
('use strict');
/* Search, chemistry and drawing share one draft; no mutation before Apply. */
const MechanismUI = (window.MechanismUI = { catalog: null, catalogPromise: null });
MechanismUI.load = () =>
  MechanismUI.catalogPromise ||
  (MechanismUI.catalogPromise = chem('mechanismCatalog')
    .then(r => (MechanismUI.catalog = r.entries))
    .catch(e => {
      MechanismUI.catalogPromise = null;
      throw e;
    }));
MechanismUI.frames = data =>
  data.steps?.length
    ? data.steps
    : [{ label: data.label, sources: data.sources, products: data.products, flows: data.flows, index: 0 }];
MechanismUI.frame = (data, view) =>
  view === 'overall'
    ? {
        label: 'Gesamtreaktion',
        sources: data.displayNet?.sources || data.sources,
        products: data.displayNet?.products || data.products,
        flows: [],
      }
    : MechanismUI.frames(data)[Math.max(0, Number(view) || 0)];
MechanismUI.route = function (scene, arrow, bend) {
  const obstacles = [],
    segments = [],
    otherCurves = scene.objects.filter(o => o.flow && o !== arrow && o.routed).map(D.curvePoints);
  const view = {
    ...opts(),
    atomMaps: scene.showAtomMaps,
    atomMapNumbers: scene.atomMapScope === 'reactive' ? scene.mechanism.reactiveMaps : null,
  };
  for (const o of scene.objects.filter(o => o.kind === 'molecule')) {
    const scale = o.scale || 1,
      layout = D.depictionLayout(o.graph, view);
    for (const q of [...layout.items, ...(layout.partialLabels || []).map(q => ({ glyphBoxes: [q.box] }))])
      for (const b of q.glyphBoxes)
        obstacles.push({ x: o.x + b.x * scale, y: o.y + b.y * scale, w: b.w * scale, h: b.h * scale });
    if (scene.showAtomMaps)
      for (const a of o.graph.atoms)
        if (a.atomMap && (!view.atomMapNumbers || view.atomMapNumbers.includes(a.atomMap)))
          obstacles.push({ x: o.x + (a.x - 12) * scale, y: o.y + (a.y + 12) * scale, w: 22 * scale, h: 16 * scale });
    const map = new Map(o.graph.atoms.map(a => [a.id, a]));
    for (const b of o.graph.bonds) {
      const a = map.get(b.a),
        z = map.get(b.b);
      segments.push([
        { x: o.x + a.x * scale, y: o.y + a.y * scale },
        { x: o.x + z.x * scale, y: o.y + z.y * scale },
      ]);
    }
  }
  for (const o of scene.objects.filter(o => o.type === 'plus' || o.type === 'text')) obstacles.push(D.objectBounds(o));
  const unit = (Number(bend) || 65) / 65;
  let best = null;
  for (const value of [-24, 24, -40, 40, -65, 65, -90, 90, -125, 125, -165, 165].map(n => n * unit)) {
    let score = Math.abs(value) * 0.035;
    const points = D.curvePoints({ ...arrow, bend: value });
    for (const point of points.slice(3, -3)) {
      for (const b of obstacles) {
        const d = Math.hypot(
          Math.max(b.x - point.x, 0, point.x - b.x - b.w),
          Math.max(b.y - point.y, 0, point.y - b.y - b.h),
        );
        score += Math.max(0, 6 - d) ** 2 * 90;
      }
      for (const [a, z] of segments) score += Math.max(0, 3 - D.segmentDistance(point, a, z)) ** 2 * 30;
      for (const curve of otherCurves)
        for (let i = 1; i < curve.length; i++)
          score += Math.max(0, 4 - D.segmentDistance(point, curve[i - 1], curve[i])) ** 2 * 4;
    }
    if (!best || score < best.score) best = { score, value };
  }
  arrow.bend = best.value;
  arrow.routed = true;
};
MechanismUI.scene = function (data, settings = {}) {
  const frame = MechanismUI.frame(data, settings.view ?? 0),
    sources = D.clone(frame.sources),
    products = D.clone(frame.products),
    flows = D.clone(frame.flows || []),
    refs = flows.flatMap(f => [f.start, f.end]);
  const certified = frame.electronValidation?.operations;
  if (certified?.length === flows.length)
    for (let i = 0; i < flows.length; i++)
      if ([1, 2].includes(certified[i].electrons)) flows[i].electrons = certified[i].electrons;
  const unchanged = settings.view === 'overall' ? [...(data.displayNet?.regenerated || [])].map(D.formulaLabel) : [];
  if (!settings.showUnchanged && settings.view !== 'overall' && data.mode !== 'net') {
    const used = new Set(
      flows.flatMap(f => [f.start.objectId, f.end.objectId, ...(f.end.between || []).map(r => r.objectId)]),
    );
    for (let i = sources.length - 1; i >= 0; i--) {
      const a = sources[i],
        maps = m =>
          m.graph.atoms
            .map(a => a.atomMap || 0)
            .sort((a, b) => a - b)
            .join(',');
      const j = products.findIndex(b => a.smiles && a.smiles === b.smiles && maps(a) === maps(b));
      if (j >= 0 && !used.has(a.id)) {
        unchanged.push(D.formulaLabel(a.formula || a.name));
        sources.splice(i, 1);
        products.splice(j, 1);
      }
    }
  }
  const reactiveMaps = data.reactiveMaps?.length
    ? data.reactiveMaps
    : [
        ...new Set(
          refs
            .flatMap(ref => {
              const m = sources.find(m => m.id === ref.objectId);
              return ref.atom
                ? [m?.graph.atoms.find(a => a.id === ref.atom)?.atomMap]
                : m?.graph.bonds
                    .filter(b => b.id === ref.bond)
                    .flatMap(b => m.graph.atoms.filter(a => [b.a, b.b].includes(a.id)).map(a => a.atomMap)) || [];
            })
            .filter(Boolean),
        ),
      ];
  const scene = {
    id: 'preview',
    name: data.label,
    objects: [],
    joints: [],
    showAtomMaps: settings.view !== 'overall' && settings.numbers !== false,
    atomMapScope: settings.mapScope || 'reactive',
    mechanism: {
      expectedFlows: flows.length,
      kind: data.kind,
      mode: data.mode || 'mechanism',
      candidate: data.candidate,
      geometry: data.geometry,
      notes: data.notes,
      reactiveMaps,
      proposal: true,
      hiddenUnchanged: unchanged,
      verified: !!data.electronVerified,
      evidence: data.evidence,
      catalogVersion: data.catalogVersion || 1,
      step: settings.view === 'overall' ? 'overall' : Number(settings.view) || 0,
    },
  };
  for (const m of [...sources, ...products]) {
    const map = new Map(m.graph.atoms.map(a => [a.id, a])),
      lengths = m.graph.bonds
        .map(b => Math.hypot(map.get(b.a).x - map.get(b.b).x, map.get(b.a).y - map.get(b.b).y))
        .filter(n => n > 0.1)
        .sort((a, b) => a - b);
    if (lengths.length) {
      const factor = (Number(settings.bondLength) || 64) / lengths[Math.floor(lengths.length / 2)];
      for (const a of m.graph.atoms) {
        a.x *= factor;
        a.y *= factor;
      }
    }
    const unknown = new Set(
      m.graph.bonds.filter(b => b.order === 2 && b.stereo === 'STEREOANY').flatMap(b => [b.a, b.b]),
    );
    for (const b of m.graph.bonds) {
      if (b.style === 'wavy' && [b.a, b.b].some(id => unknown.has(id))) b.style = 'plain';
      if (b.order === 2 && b.stereo === 'STEREOANY') b.style = 'crossed';
    }
    m.scale = 1;
    m.label = '';
    m.graph.presentation = m.graph.presentation || {};
    m.graph.presentation.electronAtoms = {};
    StudioPresentation.ensureSpacing(m.graph, opts());
  }
  for (const f of flows)
    if (f.start.electron) {
      const m = sources.find(m => m.id === f.start.objectId);
      if (m) m.graph.presentation.electronAtoms[f.start.atom] = 'show';
    }
  const between = flows.find(f => f.start.objectId !== f.end.objectId),
    target = between && sources.find(m => m.id === between.end.objectId),
    attacker = between && sources.find(m => m.id === between.start.objectId);
  const refPoint = (m, ref) => {
    if (ref.atom) return m.graph.atoms.find(a => a.id === ref.atom);
    const b = m.graph.bonds.find(b => b.id === ref.bond),
      a = b && m.graph.atoms.find(a => a.id === b.a),
      z = b && m.graph.atoms.find(a => a.id === b.b);
    return a && z ? { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 } : null;
  };
  function face(m, ref, right) {
    const p = refPoint(m, ref);
    if (!p) return;
    const rest = m.graph.atoms.filter(a => a.element !== 'H' && Math.hypot(a.x - p.x, a.y - p.y) > 0.1);
    if (rest.length) {
      const center = StudioGeometry.center(rest),
        direction = (Math.atan2(center.y - p.y, center.x - p.x) * 180) / Math.PI;
      StudioGeometry.rotateGraph(m.graph, null, (right ? 0 : 180) - direction, p);
    }
  }
  if (target && attacker) {
    face(target, between.end, true);
    face(attacker, between.start, false);
  }
  if (settings.angle)
    for (const m of sources)
      StudioGeometry.rotateGraph(m.graph, null, Number(settings.angle), StudioGeometry.center(m.graph.atoms));
  const order =
    target && attacker ? [...sources.filter(m => m !== target && m !== attacker), attacker, target] : sources;
  let x = 0;
  for (const [i, m] of order.entries()) {
    const b = D.bounds(m.graph),
      prefix = Number(m.coefficient) > 1 ? 26 : 0,
      anchor = m === target ? refPoint(m, between.end) : m === attacker ? refPoint(m, between.start) : null;
    m.x = x + prefix - b.x;
    m.y = anchor ? -anchor.y : -b.y - b.h / 2;
    m.role = 'reactant';
    m.roleMode = 'manual';
    m.roleSource = 'computed';
    scene.objects.push(m);
    x += b.w + prefix;
    if (i < order.length - 1) {
      scene.objects.push({ id: 'plus' + i, kind: 'symbol', type: 'plus', x: x + 29, y: 0 });
      x += 58;
    }
  }
  // Products form a compact column; small coproducts do not shrink every glyph.
  const conditions = String(data.conditions || '').split('·'),
    arrowLength = data.conditions ? 180 : 115,
    arrow = {
      id: 'reactionArrow',
      kind: 'symbol',
      type: 'arrow',
      x: x + 45,
      y: 0,
      x2: x + 45 + arrowLength,
      y2: 0,
      text: conditions.shift()?.trim() || '',
      below: conditions.join(' · ').trim(),
    };
  scene.objects.push(arrow);
  const px = x + 90 + arrowLength;
  const productWidths = products.map(m => D.bounds(m.graph).w + (Number(m.coefficient) > 1 ? 26 : 0)),
    oneRow = productWidths.reduce((a, b) => a + b, 0) + 58 * Math.max(0, products.length - 1) <= 760;
  let py = 0,
    productX = px;
  for (const [i, m] of products.entries()) {
    const b = D.bounds(m.graph),
      prefix = Number(m.coefficient) > 1 ? 26 : 0;
    m.x = (oneRow ? productX : px) + prefix - b.x;
    m.y = py - b.y - b.h / 2;
    m.role = 'product';
    m.roleMode = 'manual';
    m.roleSource = 'computed';
    scene.objects.push(m);
    if (i)
      scene.objects.push({
        id: 'productPlus' + i,
        kind: 'symbol',
        type: 'plus',
        x: oneRow ? productX - 29 : px - 24,
        y: py,
      });
    if (oneRow) productX += b.w + prefix + 58;
    else py += Math.max(80, b.h + 54);
  }
  scene.mechanism.catalystChecks = data.catalystChecks || [];
  for (const m of sources.concat(products))
    if (m.graph.presentation?.partialCharges) {
      const p = m.graph.presentation.partialCharges;
      p.visible = !!settings.polarity;
      p.stamp = window.StudioAnnotations.stamp(m.graph);
    }
  for (const [i, f] of flows.entries())
    scene.objects.push({
      id: 'flow' + i,
      kind: 'symbol',
      type: f.electrons === 1 ? 'fishhook' : 'electron',
      x: 0,
      y: 0,
      x2: 1,
      y2: 1,
      bend: -45,
      flow: f,
    });
  if (settings.mark)
    for (const ref of refs) {
      const m = sources.find(m => m.id === ref.objectId),
        t = ref.atom ? m?.graph.atoms.find(a => a.id === ref.atom) : m?.graph.bonds.find(b => b.id === ref.bond);
      if (t) StudioColors.apply([t], ref.atom ? '#2563eb' : '#8551bb');
    }
  if (unchanged.length) {
    const bottom = Math.max(
      0,
      ...scene.objects
        .filter(o => o.graph)
        .map(o => {
          const b = D.bounds(o.graph);
          return o.y + b.y + b.h;
        }),
    );
    scene.objects.push({
      id: 'unchangedNote',
      kind: 'symbol',
      type: 'text',
      x: 0,
      y: bottom + 48,
      text:
        (settings.view === 'overall'
          ? tr('In Gesamtbilanz gekürzt: ', 'Cancelled in the overall balance: ')
          : tr('Unverändert: ', 'Unchanged: ')) +
        // Formulas with subscripts (C₂H₆O, not C2H6O).
        unchanged
          .map(f => String(f).replace(/(?<=[A-Za-z)])(\d+)/g, n => n.replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d])))
          .join(', '),
      size: 14,
    });
  }
  StudioFlow.sync(scene, opts());
  for (const a of scene.objects.filter(o => o.flow)) {
    MechanismUI.route(scene, a, settings.bend);
    delete a.routed;
  }
  // Re-run sequentially with previous curves present for collision scoring.
  for (const a of scene.objects.filter(o => o.flow)) a.routed = true;
  for (const a of scene.objects.filter(o => o.flow)) MechanismUI.route(scene, a, settings.bend);
  for (const a of scene.objects) delete a.routed;
  return scene;
};
MechanismUI.instantiate = figure => {
  const copy = D.clone(figure),
    ids = Object.fromEntries(copy.objects.map(o => [o.id, D.uid()])),
    references = new Map();
  for (const o of copy.objects) {
    StudioFlow.rekey(o, ids);
    o.id = ids[o.id];
    if (!o.graph) continue;
    const old = o.graph,
      graph = D.freshGraph(old);
    references.set(o.id, {
      atoms: new Map(old.atoms.map((a, i) => [a.id, graph.atoms[i].id])),
      bonds: new Map(old.bonds.map((b, i) => [b.id, graph.bonds[i].id])),
    });
    o.graph = graph;
  }
  const remap = ref => {
    if (!ref) return;
    const refs = references.get(ref.objectId);
    if (ref.atom && refs?.atoms.has(ref.atom)) ref.atom = refs.atoms.get(ref.atom);
    if (ref.bond && refs?.bonds.has(ref.bond)) ref.bond = refs.bonds.get(ref.bond);
    for (const child of ref.between || []) remap(child);
  };
  for (const o of copy.objects) {
    remap(o.anchor);
    remap(o.flow?.start);
    remap(o.flow?.end);
  }
  copy.id = D.uid();
  return copy;
};

/* Geometric preflight is independent of model opinion and chemical validation. */
MechanismUI.audit = function (scene) {
  const issues = [],
    boxes = [],
    style = {
      ...opts(),
      atomMaps: scene.showAtomMaps,
      atomMapNumbers: scene.atomMapScope === 'reactive' ? scene.mechanism.reactiveMaps : null,
    };
  for (const o of scene.objects.filter(o => o.graph)) {
    const layout = D.depictionLayout(o.graph, style),
      scale = o.scale || 1;
    for (const q of layout.items)
      for (const b of q.glyphBoxes)
        boxes.push({
          x: o.x + b.x * scale,
          y: o.y + b.y * scale,
          w: b.w * scale,
          h: b.h * scale,
          object: o.id,
          atom: q.a.id,
        });
  }
  const overlap = (a, b) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if ((boxes[i].object !== boxes[j].object || boxes[i].atom !== boxes[j].atom) && overlap(boxes[i], boxes[j]))
        issues.push({
          code: 'label-overlap',
          message: tr('Atombeschriftungen liegen sehr nah beieinander.', 'Atom labels are very close together.'),
          objects: [boxes[i].object, boxes[j].object],
        });
  if (
    Number.isInteger(scene.mechanism.expectedFlows) &&
    scene.objects.filter(o => o.flow).length !== scene.mechanism.expectedFlows
  )
    issues.push({
      code: 'missing-flow',
      message: tr(
        'Ein vorgesehener Elektronenpfeil konnte nicht dargestellt werden.',
        'An intended electron arrow could not be drawn.',
      ),
      objects: [],
    });
  const signs = scene.objects.filter(o => o.type === 'plus').map(o => ({ ...D.objectBounds(o), object: o.id }));
  for (const o of scene.objects.filter(o => o.flow)) {
    if (!StudioFlow.valid(scene, o.flow))
      issues.push({
        code: 'anchor',
        message: tr(
          'Ein Elektronenpfeil hat keinen gültigen chemischen Anker.',
          'An electron arrow has no valid chemical anchor.',
        ),
        objects: [o.id],
      });
    const points = D.curvePoints(o);
    for (const b of [...boxes, ...signs])
      if (points.slice(3, -3).some(p => p.x > b.x + 1 && p.x < b.x + b.w - 1 && p.y > b.y + 1 && p.y < b.y + b.h - 1)) {
        issues.push({
          code: 'curve-label',
          message: tr(
            'Ein Pfeilbogen kreuzt eine Beschriftung; Bogen oder Abstände prüfen.',
            'An arrow curve crosses a label; check the curve or spacing.',
          ),
          objects: [o.id, b.object],
        });
        break;
      }
    if (![o.x, o.y, o.x2, o.y2, o.bend].every(Number.isFinite))
      issues.push({
        code: 'geometry',
        message: tr('Pfeilkoordinaten sind nicht vollständig.', 'Arrow coordinates are incomplete.'),
        objects: [o.id],
      });
  }
  return {
    passed: !issues.length,
    issues,
    scope: tr(
      'Geometrische Hinweise: Beschriftungen, Pfeilanker und Pfeilbögen. Keine vollständige IUPAC-Zertifizierung.',
      'Geometric hints: labels, arrow anchors and arrow curves. Not a complete IUPAC certification.',
    ),
  };
};

/* For the scheme (user report 5.7.0, "HO—H" instead of H₂O): a hydrogen atom that no electron arrow of this step
   starts or ends at is folded into its neighbour's label (OH, H₂O, HO⁺), as a textbook draws it. Hydrogens an arrow
   uses stay atoms, as do H⁺, H₂ and hydride. Arrows refer to atom ids, so they keep their anchors. */
MechanismUI.foldHydrogens = function (scene) {
  const used = new Set(),
    take = ref => {
      if (!ref) return;
      const m = scene.objects.find(o => o.id === ref.objectId);
      if (ref.atom) used.add(ref.atom);
      if (ref.bond && m?.graph) {
        const b = m.graph.bonds.find(b => b.id === ref.bond);
        if (b) (used.add(b.a), used.add(b.b));
      }
      for (const child of ref.between || []) take(child);
    };
  for (const o of scene.objects) if (o.flow) (take(o.flow.start), take(o.flow.end));
  for (const o of scene.objects) {
    const g = o.graph;
    if (!g) continue;
    const byId = new Map(g.atoms.map(a => [a.id, a])),
      drop = new Set();
    for (const h of g.atoms) {
      if (h.element !== 'H' || used.has(h.id) || h.charge || h.radicals || h.isotope) continue;
      const bonds = g.bonds.filter(b => b.a === h.id || b.b === h.id);
      if (bonds.length !== 1 || bonds[0].order !== 1 || (bonds[0].kind && bonds[0].kind !== 'covalent')) continue;
      const heavy = byId.get(bonds[0].a === h.id ? bonds[0].b : bonds[0].a);
      if (!heavy || heavy.element === 'H' || heavy.radicals || drop.has(heavy.id)) continue;
      if (heavy.noImplicit) heavy.explicitHs = (heavy.explicitHs || 0) + 1;
      drop.add(h.id);
    }
    if (!drop.size) continue;
    g.atoms = g.atoms.filter(a => !drop.has(a.id));
    g.bonds = g.bonds.filter(b => !drop.has(b.a) && !drop.has(b.b));
  }
  // C=O⁺–H (and C=N–H) carries "unknown E/Z" because of its H, drawn crossed. A configuration given only by an H
  // on the heteroatom is not drawn in a mechanism: a plain double bond, whether the H is folded or an arrow uses it.
  for (const o of scene.objects) {
    const g = o.graph;
    if (!g) continue;
    const element = new Map(g.atoms.map(a => [a.id, a.element]));
    for (const b of g.bonds) {
      if (b.order !== 2 || (b.stereo !== 'STEREOANY' && b.style !== 'crossed')) continue;
      const onlyH = [b.a, b.b].some(
        id =>
          element.get(id) !== 'C' &&
          g.bonds.every(x => x === b || (x.a !== id && x.b !== id) || element.get(x.a === id ? x.b : x.a) === 'H'),
      );
      if (!onlyH) continue;
      b.stereo = 'STEREONONE';
      b.style = 'plain';
    }
  }
  return scene;
};

/* A plus sign under an electron arrow's curve (user report 5.7.0) moves off it, to the side the curve does not
   bulge to, until it is clear of every curve. */
function clearSigns(scene) {
  const curves = scene.objects.filter(o => o.flow).map(D.curvePoints);
  if (!curves.length) return;
  // Distances in bond lengths: the drawing editor draws the sign larger than the preview does.
  const lengths = scene.objects
    .filter(o => o.graph)
    .flatMap(o => {
      const at = new Map(o.graph.atoms.map(a => [a.id, a]));
      return o.graph.bonds.map(
        b => Math.hypot(at.get(b.a).x - at.get(b.b).x, at.get(b.a).y - at.get(b.b).y) * (o.scale || 1),
      );
    })
    .filter(n => n > 0)
    .sort((a, b) => a - b);
  const bond = lengths[Math.floor(lengths.length / 2)] || 30;
  for (const sign of scene.objects.filter(o => o.type === 'plus')) {
    const near = () =>
      curves.filter(points => {
        const b = D.objectBounds(sign);
        return points.some(
          p =>
            Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h)) < 0.45 * bond,
        );
      });
    let hit = near();
    if (!hit.length) continue;
    const points = hit.flat(),
      above = points.reduce((s, p) => s + p.y, 0) / points.length < sign.y,
      start = sign.y;
    for (let shift = 0.1 * bond; shift <= 1.4 * bond && hit.length; shift += 0.1 * bond) {
      sign.y = start + (above ? shift : -shift);
      hit = near();
    }
    if (hit.length) sign.y = start;
  }
}

MechanismUI.finalize = function (scene, bend = 65) {
  StudioFlow.sync(scene, opts());
  const arrows = scene.objects.filter(o => o.flow);
  for (const a of arrows) delete a.routed;
  for (const a of arrows) MechanismUI.route(scene, a, bend);
  for (const a of arrows) a.routed = true;
  for (const a of arrows) MechanismUI.route(scene, a, bend);
  for (const a of arrows) delete a.routed;
  clearSigns(scene);
  scene.mechanism.layoutCheck = MechanismUI.audit(scene);
  return scene;
};
