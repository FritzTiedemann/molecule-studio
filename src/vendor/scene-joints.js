/* Scene joints constrain illustrations, never molecular connectivity. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  function arrow(o) {
    return o?.kind === 'symbol' && ['arrow', 'equilibrium', 'retro'].includes(o.type) && Number.isFinite(o.x2);
  }
  function dockArrow(o) {
    return arrow(o) || (o?.kind === 'symbol' && o.type === 'resonance' && Number.isFinite(o.x2));
  }
  const sides = ['links', 'rechts', 'oben', 'unten'];
  function spacing(o) {
    return o.dockSpacing ?? (arrow(o) ? 8 : 3);
  }
  function inkBounds(o) {
    const D = root.ChemDraw;
    if (o.kind === 'molecule') {
      const v = D.depictionLayout(o.graph, root.MoleculeRenderOptions?.() || {}),
        glyphs = v.items.flatMap(q => q.glyphBoxes),
        points = v.graph.atoms.filter(a => !a.displayHidden),
        scale = o.scale || 1;
      const xs = [...points.map(p => p.x), ...glyphs.flatMap(b => [b.x, b.x + b.w])],
        ys = [...points.map(p => p.y), ...glyphs.flatMap(b => [b.y, b.y + b.h])];
      if (xs.length) {
        const axisX = o.x + ((Math.min(...xs) + Math.max(...xs)) / 2) * scale,
          axisY = o.y + ((Math.min(...ys) + Math.max(...ys)) / 2) * scale;
        const extra = [
          ...(v.coordination || []).map(q => q.box),
          ...(v.electrons?.boxes || []),
          ...(v.oxidationLabels || []).map(q => q.box),
        ];
        for (const b of extra) {
          xs.push(b.x, b.x + b.w);
          ys.push(b.y, b.y + b.h);
        }
        const x = Math.min(...xs),
          y = Math.min(...ys);
        return {
          x: o.x + x * scale,
          y: o.y + y * scale,
          w: (Math.max(...xs) - x) * scale,
          h: (Math.max(...ys) - y) * scale,
          ...(extra.length ? { axisX, axisY } : {}),
        };
      }
    }
    if (o.type === 'plus') return { x: o.x - 7, y: o.y - 9, w: 14, h: 18 };
    if (o.type === 'text') {
      const w = Math.max(8, (o.text?.length || 1) * (o.size || 18) * 0.56);
      return { x: o.x - w / 2, y: o.y - 10, w, h: 20 };
    }
    return D.objectBounds(o);
  }
  function ports(o) {
    if (!root.ChemDraw || o.anchor || o.flow || root.StudioObjects?.supports(o)) return [];
    const gap = spacing(o);
    if (dockArrow(o)) {
      const dx = o.x2 - o.x,
        dy = (o.y2 ?? o.y) - o.y,
        d = Math.hypot(dx, dy) || 1,
        ux = dx / d,
        uy = dy / d,
        cx = (o.x + o.x2) / 2,
        cy = (o.y + (o.y2 ?? o.y)) / 2;
      return [
        {
          x: o.x - ux * gap,
          y: o.y - uy * gap,
          nx: -ux,
          ny: -uy,
          role: o.type === 'resonance' ? null : o.type === 'retro' ? 'product' : 'reactant',
        },
        {
          x: o.x2 + ux * gap,
          y: (o.y2 ?? o.y) + uy * gap,
          nx: ux,
          ny: uy,
          role: o.type === 'resonance' ? null : o.type === 'retro' ? 'reactant' : 'product',
        },
        { x: cx + uy * (gap + 20), y: cy - ux * (gap + 20), nx: uy, ny: -ux, role: 'reagent' },
        { x: cx - uy * (gap + 20), y: cy + ux * (gap + 20), nx: -uy, ny: ux, role: 'reagent' },
      ].map((p, index) => ({ ...p, index, type: 'layout', side: sides[index] }));
    }
    const b = inkBounds(o),
      caption =
        o.kind === 'molecule' && root.ChemDraw.objectLabel(o)
          ? root.ChemDraw.objectBounds({ ...o, labelOffset: undefined })
          : b,
      cx = b.axisX ?? b.x + b.w / 2,
      cy = b.axisY ?? b.y + b.h / 2;
    return [
      { x: Math.min(b.x, caption.x) - gap, y: cy, nx: -1, ny: 0 },
      { x: Math.max(b.x + b.w, caption.x + caption.w) + gap, y: cy, nx: 1, ny: 0 },
      { x: cx, y: b.y - gap, nx: 0, ny: -1 },
      { x: cx, y: Math.max(b.y + b.h, caption.y + caption.h) + gap, nx: 0, ny: 1 },
    ].map((p, index) => ({ ...p, index, type: 'layout', side: sides[index] }));
  }
  function clean(r) {
    r.joints = (r.joints || []).filter(
      j =>
        j &&
        ['a', 'b'].every(k => {
          const o = r.objects.find(o => o.id === j[k]?.objectId);
          return o && Number.isInteger(j[k].port) && ports(o).some(p => p.index === j[k].port);
        }) &&
        j.a.objectId !== j.b.objectId,
    );
  }
  function cluster(r, ids, exclude = null) {
    const set = new Set(ids);
    let changed = true;
    while (changed) {
      changed = false;
      for (const j of r.joints || []) {
        if (j === exclude) continue;
        const a = j.a.objectId,
          b = j.b.objectId;
        if (set.has(a) !== set.has(b)) {
          set.add(a);
          set.add(b);
          changed = true;
        }
      }
    }
    return [...set];
  }
  function snap(r, ids, threshold = 18) {
    let best = null;
    const used = new Set((r.joints || []).flatMap(j => [j.a, j.b]).map(p => p.objectId + ':' + p.port));
    for (const o of r.objects.filter(o => ids.includes(o.id)))
      for (const a of ports(o)) {
        if (used.has(o.id + ':' + a.index)) continue;
        for (const other of r.objects.filter(o => !ids.includes(o.id)))
          for (const b of ports(other)) {
            if (
              used.has(other.id + ':' + b.index) ||
              a.type !== b.type ||
              a.nx * b.nx + a.ny * b.ny > -0.5 ||
              cluster(r, [o.id]).includes(other.id)
            )
              continue;
            const distance = Math.hypot(a.x - b.x, a.y - b.y);
            if (distance < threshold && (!best || distance < best.distance))
              best = {
                dx: b.x - a.x,
                dy: b.y - a.y,
                distance,
                from: o.id,
                to: other.id,
                a: { objectId: o.id, port: a.index },
                b: { objectId: other.id, port: b.index },
              };
          }
      }
    return best;
  }
  function commit(r, ids, hit) {
    if (!hit) return;
    for (const o of r.objects.filter(o => ids.includes(o.id))) root.ChemDraw.translateObject(o, hit.dx, hit.dy);
    r.joints = r.joints || [];
    r.joints.push({ a: hit.a, b: hit.b });
    inferRoles(r);
  }
  function detach(r, ids, crossingOnly = false) {
    const selected = new Set(ids);
    r.joints = (r.joints || []).filter(j =>
      crossingOnly
        ? selected.has(j.a.objectId) === selected.has(j.b.objectId)
        : !selected.has(j.a.objectId) && !selected.has(j.b.objectId),
    );
  }
  function rotate(r, ids, degrees, pivotMode = 'center') {
    clean(r);
    const selected = new Set(ids),
      crossing = (r.joints || []).find(j => selected.has(j.a.objectId) !== selected.has(j.b.objectId));
    let moving = ids,
      pivot;
    if (pivotMode === 'joint') {
      const j = crossing || (r.joints || []).find(j => selected.has(j.a.objectId));
      if (!j) throw Error(tr('Zuerst eine angedockte Komponente auswählen.', 'Select a docked component first.'));
      const side = selected.has(j.a.objectId) ? j.a : j.b,
        o = r.objects.find(o => o.id === side.objectId);
      pivot = ports(o).find(p => p.index === side.port);
      moving = cluster(r, [side.objectId], j);
    } else {
      moving = cluster(r, ids);
      const objects = r.objects.filter(o => moving.includes(o.id));
      pivot = pivotMode === 'first' ? ports(objects[0])[0] || objects[0] : root.StudioGeometry.center(objects);
    }
    for (const o of r.objects.filter(o => moving.includes(o.id) && !o.anchor)) {
      delete o.layoutPorts;
      delete o.conditionSide;
      const previous = { x: o.x, y: o.y };
      root.StudioGeometry.rotatePoints([o], degrees, pivot);
      if (o.kind === 'molecule') {
        root.StudioGeometry.rotateGraph(o.graph, null, degrees, { x: 0, y: 0 });
        const sp = o.graph.presentation?.spatial;
        if (sp) {
          root.StudioGeometry.rotateGraph(sp.graph, null, degrees, { x: 0, y: 0 });
          sp.sourceSignature = root.StudioPresentation.signature(o.graph);
        }
      } else if (root.StudioObjects.supports(o)) {
        o.x2 += o.x - previous.x;
        o.y2 += o.y - previous.y;
        o.rotation = (o.rotation || 0) + degrees;
      } else if (Number.isFinite(o.x2)) {
        const p = { x: o.x2, y: o.y2 };
        root.StudioGeometry.rotatePoints([p], degrees, pivot);
        o.x2 = p.x;
        o.y2 = p.y;
      }
    }
    for (const o of r.objects.filter(o => o.anchor && moving.includes(o.anchor.objectId))) {
      const p = { x: o.anchor.dx || 0, y: o.anchor.dy || 0 };
      root.StudioGeometry.rotatePoints([p], degrees, { x: 0, y: 0 });
      o.anchor.dx = p.x;
      o.anchor.dy = p.y;
    }
    const fixed = pivotMode === 'joint' ? crossing || r.joints.find(j => selected.has(j.a.objectId)) : null;
    const rootId = fixed ? (moving.includes(fixed.a.objectId) ? fixed.b.objectId : fixed.a.objectId) : ids[0];
    reflow(
      r,
      r.objects.find(o => o.id === rootId),
    );
    inferRoles(r);
    return moving;
  }

  function align(r, ids, mode) {
    const groups = [],
      used = new Set();
    for (const id of ids) {
      if (used.has(id)) continue;
      const members = cluster(r, [id]);
      members.forEach(id => used.add(id));
      const boxes = r.objects.filter(o => members.includes(o.id) && !o.anchor).map(root.ChemDraw.objectBounds),
        x = Math.min(...boxes.map(b => b.x)),
        y = Math.min(...boxes.map(b => b.y));
      groups.push({
        members,
        x,
        y,
        w: Math.max(...boxes.map(b => b.x + b.w)) - x,
        h: Math.max(...boxes.map(b => b.y + b.h)) - y,
      });
    }
    if (groups.length < 2)
      throw Error(
        tr(
          'Mindestens zwei unabhängige Komponenten oder Verbünde auswählen.',
          'Select at least two independent components or groups.',
        ),
      );
    const move = (g, dx, dy) =>
      r.objects
        .filter(o => g.members.includes(o.id) && !o.anchor)
        .forEach(o => root.ChemDraw.translateObject(o, dx, dy));
    if (['distributeX', 'distributeY'].includes(mode)) {
      if (groups.length < 3)
        throw Error(
          tr(
            'Zum Verteilen mindestens drei unabhängige Komponenten auswählen.',
            'Select at least three independent components to distribute.',
          ),
        );
      const horizontal = mode === 'distributeX',
        k = horizontal ? 'x' : 'y',
        dim = horizontal ? 'w' : 'h';
      groups.sort((a, b) => a[k] - b[k]);
      const start = groups[0][k],
        end = groups.at(-1)[k] + groups.at(-1)[dim],
        gap = (end - start - groups.reduce((s, g) => s + g[dim], 0)) / (groups.length - 1);
      let cursor = start;
      for (const g of groups) {
        move(g, horizontal ? cursor - g[k] : 0, horizontal ? 0 : cursor - g[k]);
        cursor += g[dim] + gap;
      }
      return;
    }
    const left = Math.min(...groups.map(g => g.x)),
      right = Math.max(...groups.map(g => g.x + g.w)),
      top = Math.min(...groups.map(g => g.y)),
      bottom = Math.max(...groups.map(g => g.y + g.h));
    for (const g of groups) {
      let dx = 0,
        dy = 0;
      if (mode === 'horizontal') dy = (top + bottom) / 2 - g.y - g.h / 2;
      if (mode === 'vertical') dx = (left + right) / 2 - g.x - g.w / 2;
      if (mode === 'left') dx = left - g.x;
      if (mode === 'right') dx = right - g.x - g.w;
      if (mode === 'top') dy = top - g.y;
      if (mode === 'bottom') dy = bottom - g.y - g.h;
      move(g, dx, dy);
    }
  }
  function inferRoles(r) {
    const objects = new Map(r.objects.map(o => [o.id, o])),
      adj = new Map(r.objects.map(o => [o.id, []]));
    for (const joint of r.joints || []) {
      adj.get(joint.a.objectId)?.push({ other: joint.b, here: joint.a });
      adj.get(joint.b.objectId)?.push({ other: joint.a, here: joint.b });
    }
    for (const o of r.objects.filter(o => o.kind === 'molecule')) {
      if (o.roleMode === 'manual' && ['manual', 'computed'].includes(o.roleSource)) continue;
      const legacyManual = o.roleMode === 'manual' && !o.roleSource && o.role;
      o.roleMode = 'auto';
      const assignments = [],
        visited = new Set([o.id]),
        queue = [o.id];
      while (queue.length) {
        const id = queue.shift();
        for (const { other } of adj.get(id) || []) {
          const target = objects.get(other.objectId);
          if (!target) continue;
          if (dockArrow(target)) {
            const port = ports(target).find(p => p.index === other.port);
            if (port?.role) assignments.push({ arrow: target.id, role: port.role });
          } else if (!visited.has(target.id)) {
            visited.add(target.id);
            queue.push(target.id);
          }
        }
      }
      if (!assignments.length && legacyManual) {
        o.roleMode = 'manual';
        continue;
      }
      o.dockedRoles = assignments;
      const roles = new Set(assignments.map(a => a.role));
      if (roles.size === 1) o.role = [...roles][0];
      else delete o.role;
    }
  }
  function followers(r, ids) {
    const selected = new Set(ids);
    for (const o of r.objects.filter(o => selected.has(o.id) && arrow(o)))
      for (const j of r.joints || []) {
        const side = j.a.objectId === o.id ? j.a : j.b.objectId === o.id ? j.b : null;
        if (side?.port >= 2) {
          const other = side === j.a ? j.b : j.a;
          for (const id of cluster(r, [other.objectId], j)) selected.add(id);
        }
      }
    return [...selected];
  }
  function reflow(r, o) {
    if (!o) return;
    clean(r);
    const visited = new Set([o.id]),
      queue = [o.id],
      objects = new Map(r.objects.map(q => [q.id, q]));
    while (queue.length) {
      const id = queue.shift(),
        parent = objects.get(id);
      for (const j of r.joints || []) {
        const here = j.a.objectId === id ? j.a : j.b.objectId === id ? j.b : null;
        if (!here) continue;
        const there = here === j.a ? j.b : j.a;
        if (visited.has(there.objectId)) continue;
        visited.add(there.objectId);
        const child = objects.get(there.objectId),
          target = ports(parent).find(p => p.index === here.port),
          source = child && ports(child).find(p => p.index === there.port);
        if (!source || !target) continue;
        const dx = target.x - source.x,
          dy = target.y - source.y;
        if (Math.hypot(dx, dy) > 1e-7) root.ChemDraw.translateObject(child, dx, dy);
        queue.push(child.id);
      }
    }
  }
  function setSpacing(r, o, value) {
    if (!Number.isFinite(value) || value < 0 || value > 160)
      throw Error(tr('Andockabstand zwischen 0 und 160 wählen.', 'Choose a docking distance between 0 and 160.'));
    o.dockSpacing = value;
    delete o.layoutPorts;
    reflow(r, o);
  }
  function resize(r, o, handle, p) {
    if (!arrow(o) || !['start', 'end'].includes(handle)) return false;
    o.y2 ??= o.y;
    const fixed = handle === 'start' ? { x: o.x2, y: o.y2 } : { x: o.x, y: o.y },
      old = handle === 'start' ? { x: o.x, y: o.y } : { x: o.x2, y: o.y2 };
    let dx = p.x - fixed.x,
      dy = p.y - fixed.y,
      length = Math.hypot(dx, dy);
    if (length < 32) {
      if (length < 0.001) {
        dx = old.x - fixed.x;
        dy = old.y - fixed.y;
        length = Math.hypot(dx, dy) || 1;
      }
      dx *= 32 / length;
      dy *= 32 / length;
    }
    if (handle === 'start') {
      o.x = fixed.x + dx;
      o.y = fixed.y + dy;
    } else {
      o.x2 = fixed.x + dx;
      o.y2 = fixed.y + dy;
    }
    reflow(r, o);
    return true;
  }
  function singleStep(r) {
    return r.objects.filter(arrow).length <= 1;
  }
  root.StudioJoints = {
    spacing,
    inkBounds,
    setSpacing,
    resize,
    singleStep,
    ports,
    dockArrow,
    clean,
    cluster,
    snap,
    commit,
    detach,
    rotate,
    align,
    arrow,
    inferRoles,
    followers,
    reflow,
  };
})(typeof window !== 'undefined' ? window : globalThis);
