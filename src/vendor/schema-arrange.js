(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  function references(o) {
    const ids = [];
    function walk(v) {
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v))
        if (k === 'objectId' && typeof x === 'string') ids.push(x);
        else if (typeof x === 'object') walk(x);
    }
    walk(o.flow);
    walk(o.anchor);
    return ids;
  }
  function groups(scene) {
    const D = root.ChemDraw,
      J = root.StudioJoints,
      sets = scene.objects.map(o => new Set([o.id])),
      merge = (a, b) => {
        const x = sets.find(s => s.has(a)),
          y = sets.find(s => s.has(b));
        if (x && y && x !== y) {
          for (const id of y) x.add(id);
          sets.splice(sets.indexOf(y), 1);
        }
      };
    for (const j of scene.joints || []) merge(j.a.objectId, j.b.objectId);
    for (const o of scene.objects) for (const id of references(o)) merge(o.id, id);
    return sets.map(s => {
      const objects = scene.objects.filter(o => s.has(o.id)),
        boxes = objects.map(o => D.objectBounds(o, root.MoleculeRenderOptions?.() || {})),
        x = Math.min(...boxes.map(b => b.x)),
        y = Math.min(...boxes.map(b => b.y));
      return {
        ids: [...s],
        x,
        y,
        w: Math.max(...boxes.map(b => b.x + b.w)) - x,
        h: Math.max(...boxes.map(b => b.y + b.h)) - y,
        locked: objects.some(o => o.layoutLocked),
        axis: J.ports(objects.find(o => o.kind === 'molecule') || objects[0])[0]?.y ?? y,
      };
    });
  }
  function overlaps(a, b, gap) {
    return (
      a.x < b.x + b.w + gap - 1e-6 &&
      a.x + a.w + gap > b.x + 1e-6 &&
      a.y < b.y + b.h + gap - 1e-6 &&
      a.y + a.h + gap > b.y + 1e-6
    );
  }
  function plan(scene, { selected = [], scope = 'all', mode = 'overlap', gap = 24 } = {}) {
    const copy = JSON.parse(JSON.stringify(scene));
    if (copy.objects.some(o => o.flow && root.StudioFlow && !root.StudioFlow.valid(copy, o.flow)))
      return {
        scene: copy,
        moves: [],
        protected: 0,
        unresolved: [],
        groups: 0,
        note: tr(
          'Ein Elektronenpfeil besitzt unvollständige Anker. Diese zuerst prüfen; die Anordnung bleibt erhalten.',
          'An electron arrow has incomplete anchors. Check them first; the arrangement is kept.',
        ),
      };
    const all = groups(copy),
      chosen = g => scope !== 'selection' || g.ids.some(id => selected.includes(id)),
      fixed = all.filter(g => g.locked || !chosen(g)),
      moving = all.filter(g => !g.locked && chosen(g)).sort((a, b) => a.x - b.x || a.y - b.y),
      placed = [...fixed],
      moves = [];
    gap = Math.max(0, Math.min(120, Number(gap) || 0));
    const base = moving[0]?.axis;
    const arrows = scene.objects.filter(o => o.kind === 'symbol' && ['arrow', 'equilibrium', 'retro'].includes(o.type));
    const sidesOK = (g, c) =>
      arrows
        .filter(o => !g.ids.includes(o.id))
        .every(o => {
          const dx = (o.x2 ?? o.x + 100) - o.x,
            dy = (o.y2 ?? o.y) - o.y,
            cx = (o.x + (o.x2 ?? o.x + 100)) / 2,
            cy = (o.y + (o.y2 ?? o.y)) / 2,
            before = (g.x + g.w / 2 - cx) * dx + (g.y + g.h / 2 - cy) * dy,
            after = (c.x + c.w / 2 - cx) * dx + (c.y + c.h / 2 - cy) * dy;
          return Math.abs(before) < 1e-6 || before * after > 0;
        });

    for (const g of moving) {
      let target = { ...g };
      if (mode === 'row') target.y += base - g.axis;
      if (!sidesOK(g, target)) target = { ...g };
      if (placed.some(b => overlaps(target, b, gap))) {
        const xs = new Set([target.x]),
          ys = new Set([target.y]);
        for (const b of placed) {
          xs.add(b.x + b.w + gap);
          xs.add(b.x - g.w - gap);
          ys.add(b.y + b.h + gap);
          ys.add(b.y - g.h - gap);
        }
        const candidates = [];
        for (const x of xs)
          for (const y of ys) {
            const c = { ...target, x, y };
            if (sidesOK(g, c) && !placed.some(b => overlaps(c, b, gap))) candidates.push(c);
          }
        candidates.sort(
          (a, b) =>
            (a.x - g.x) ** 2 +
              (a.y - g.y) ** 2 * (mode === 'row' ? 1e5 : 1) -
              ((b.x - g.x) ** 2 + (b.y - g.y) ** 2 * (mode === 'row' ? 1e5 : 1)) ||
            a.x - b.x ||
            a.y - b.y,
        );
        if (candidates[0]) target = candidates[0];
      }
      const dx = target.x - g.x,
        dy = target.y - g.y;
      if (Math.hypot(dx, dy) > 1e-6) {
        for (const o of copy.objects.filter(o => g.ids.includes(o.id) && !o.anchor && !o.flow))
          root.ChemDraw.translateObject(o, dx, dy);
        moves.push({ ids: g.ids, dx, dy });
      }
      placed.push(target);
    }
    root.StudioFlow?.sync(copy);
    const unresolved = [];
    for (let i = 0; i < placed.length; i++)
      for (let j = 0; j < i; j++)
        if (overlaps(placed[i], placed[j], 0)) unresolved.push([...placed[i].ids, ...placed[j].ids]);
    return { scene: copy, moves, protected: fixed.filter(g => g.locked).length, unresolved, groups: all.length };
  }
  const api = { plan, groups, overlaps };
  root.StudioArrange = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
