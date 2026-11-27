(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const clone = v => JSON.parse(JSON.stringify(v)),
    D = root.ChemDraw;
  function formula(value) {
    return D.formulaLabel(value)
      .replace(/([+-])(\d*)$/, (_, s, n) => [...n].map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('') + (s === '+' ? '⁺' : '⁻'))
      .replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
  }
  function bounds(objects) {
    if (!objects.length) return { x: 0, y: 0, w: 1, h: 1 };
    const b = objects.map(o => D.objectBounds(o));
    const x = Math.min(...b.map(q => q.x)),
      y = Math.min(...b.map(q => q.y));
    return { x, y, w: Math.max(...b.map(q => q.x + q.w)) - x, h: Math.max(...b.map(q => q.y + q.h)) - y };
  }
  function compact(rows) {
    const objects = clone(rows).map(m => ({
      ...m,
      id: D.uid(),
      kind: 'molecule',
      graph: D.freshGraph(m.graph),
      x: 0,
      y: 0,
      scale: 1,
      label: '',
      showLabel: false,
      role: 'reagent',
      roleMode: 'manual',
    }));
    // One common geometric scale for every state; no individual molecule shrinking.
    for (const o of objects) {
      const map = new Map(o.graph.atoms.map(a => [a.id, a])),
        ls = o.graph.bonds
          .map(b => Math.hypot(map.get(b.a).x - map.get(b.b).x, map.get(b.a).y - map.get(b.b).y))
          .filter(v => v > 0.01)
          .sort((a, b) => a - b),
        scale = ls.length ? 42 / ls[Math.floor(ls.length / 2)] : 1;
      for (const a of o.graph.atoms) {
        a.x *= scale;
        a.y *= scale;
      }
      o.graph.presentation = { ...o.graph.presentation, nonbonding: false, electronAtoms: {} };
      if (o.graph.presentation.partialCharges) o.graph.presentation.partialCharges.visible = false;
    }
    let x = 0,
      y = 0,
      rowHeight = 0,
      first = true;
    for (const o of [...objects]) {
      const b = D.objectBounds(o);
      if (x && x + b.w > 300) {
        x = 0;
        y += rowHeight + 24;
        rowHeight = 0;
      }
      o.x = x - b.x;
      o.y = y - b.y;
      if (!first) {
        objects.push({
          id: D.uid(),
          kind: 'symbol',
          type: 'plus',
          x: x ? x - 12 : o.x + b.x + b.w / 2,
          y: x ? y + b.h / 2 : y - 12,
          size: 13,
        });
      }
      x += b.w + 28;
      rowHeight = Math.max(rowHeight, b.h);
      first = false;
      if (objects.filter(q => q.kind === 'symbol').length > 30) break;
    }
    return objects;
  }
  function build(data, manual = []) {
    let groups = [],
      verified = false;
    if (data?.steps?.length) {
      verified = !!data.catalystChecks?.length && data.catalystChecks.every(c => c.status === 'regenerated');
      if (!verified)
        throw Error(
          tr(
            'Für diesen Vorschlag ist noch kein vollständig regenerierter Katalysator belegt. Die fehlenden Schritte zuerst ergänzen oder einen eigenen Zyklus entwerfen.',
            'A fully regenerated catalyst is not yet shown for this suggestion. Add the missing steps first or draw a cycle of your own.',
          ),
        );
      const catalystMaps = new Set(data.catalystChecks.flatMap(c => c.atomMaps || []));
      function overview(rows, active) {
        const isCatalyst = r => r.graph.atoms.some(a => catalystMaps.has(a.atomMap)),
          carbon = r => r.graph.atoms.filter(a => a.element === 'C').length;
        const main = [...rows].sort(
          (a, b) =>
            Number(isCatalyst(a)) - Number(isCatalyst(b)) ||
            carbon(b) - carbon(a) ||
            Number(active.includes(b)) - Number(active.includes(a)) ||
            b.graph.atoms.length - a.graph.atoms.length,
        )[0];
        const objects = compact([main]),
          box = bounds(objects),
          others = active.filter(r => r !== main),
          carrier = rows.filter(r => r !== main && isCatalyst(r));
        const labels = [...new Set([...others, ...carrier])].map(
          r => (isCatalyst(r) ? 'Kat.: ' : '+ ') + (r.formula ? formula(r.formula) : r.name || r.smiles),
        );
        for (const [i, text] of labels.entries())
          objects.push({
            id: D.uid(),
            kind: 'symbol',
            type: 'text',
            x: box.x + box.w / 2,
            y: box.y + box.h + 13 + i * 25,
            text,
            size: 20,
          });
        return objects;
      }
      for (let i = 0; i < data.steps.length; i++) {
        const f = data.steps[i],
          used = new Set(
            (f.flows || []).flatMap(v => [
              v.start.objectId,
              v.end.objectId,
              ...(v.end.between || []).map(r => r.objectId),
            ]),
          ),
          rows = f.sources.filter(r => used.has(r.id));
        groups.push({
          label: i + 1 + '. ' + f.label,
          objects: overview(f.sources, rows.length ? rows : f.sources),
          step: i,
        });
      }
      const last = data.steps.at(-1);
      groups.push({
        label: 'Produkte · Katalysator regeneriert',
        objects: overview(last.products, last.products),
        step: data.steps.length,
      });
    } else
      groups = manual.map((r, i) => ({
        label: r.label || r.name || 'Zustand ' + (i + 1),
        objects: compact([{ graph: r.graph, name: r.name }]),
        step: i,
      }));
    if (groups.length < 2 || groups.length > 18)
      throw Error(
        tr(
          'Zwei bis achtzehn Zustände für einen übersichtlichen Zyklus verwenden.',
          'Use two to eighteen states for a clear cycle.',
        ),
      );
    // Caption boxes participate in spacing and arrow clipping, just like structures.
    for (const g of groups) {
      const b = bounds(g.objects),
        words = g.label.split(' '),
        lines = [''],
        limit = Math.max(20, Math.floor((b.w + 50) / 12));
      for (const word of words) {
        const n = lines.length - 1;
        if ((lines[n] + ' ' + word).length > limit && lines[n]) lines.push(word);
        else lines[n] += (lines[n] ? ' ' : '') + word;
      }
      const count = Math.min(lines.length, 3);
      for (const [n, text] of lines.slice(0, 3).entries())
        g.objects.push({
          id: D.uid(),
          kind: 'symbol',
          type: 'text',
          x: b.x + b.w / 2,
          y: b.y - 25 - count * 25 + n * 25,
          text,
          size: 21,
        });
    }
    const boxes = groups.map(g => bounds(g.objects)),
      maxWidth = Math.max(...boxes.map(b => b.w)),
      maxHeight = Math.max(...boxes.map(b => b.h)),
      size = Math.max(210, Math.hypot(maxWidth + 24, maxHeight + 24)),
      radius = Math.max(280, size / (2 * Math.sin(Math.PI / groups.length))),
      objects = [],
      placed = [];
    groups.forEach((g, i) => {
      const theta = -Math.PI / 2 + (i * 2 * Math.PI) / groups.length,
        b = boxes[i],
        p = { x: Math.cos(theta) * radius * 1.55, y: Math.sin(theta) * radius },
        dx = p.x - b.x - b.w / 2,
        dy = p.y - b.y - b.h / 2;
      g.objects.forEach(o => {
        D.translateObject(o, dx, dy);
        o.cycleStep = g.step;
        objects.push(o);
      });
      placed.push({ x: p.x - b.w / 2, y: p.y - b.h / 2, w: b.w, h: b.h, cx: p.x, cy: p.y });
    });
    const port = (a, b) => {
      const dx = b.cx - a.cx,
        dy = b.cy - a.cy,
        k = Math.min((a.w / 2 + 16) / Math.max(0.01, Math.abs(dx)), (a.h / 2 + 16) / Math.max(0.01, Math.abs(dy)));
      return { x: a.cx + dx * k, y: a.cy + dy * k };
    };
    placed.forEach((a, i) => {
      const b = placed[(i + 1) % placed.length],
        p = port(a, b),
        q = port(b, a);
      if (placed.length === 2) {
        const len = Math.hypot(q.x - p.x, q.y - p.y),
          dx = (-(q.y - p.y) / len) * 24,
          dy = ((q.x - p.x) / len) * 24;
        p.x += dx;
        p.y += dy;
        q.x += dx;
        q.y += dy;
      }
      objects.push({
        id: D.uid(),
        kind: 'symbol',
        type: 'arrow',
        x: p.x,
        y: p.y,
        x2: q.x,
        y2: q.y,
        text: '',
        cycleStep: i,
      });
    });
    const title = data ? 'Katalytischer Reaktionsweg' : 'Eigener Zyklus';
    objects.push({ id: D.uid(), kind: 'symbol', type: 'text', x: 0, y: -12, text: title, size: 24 });
    objects.push({
      id: D.uid(),
      kind: 'symbol',
      type: 'text',
      x: 0,
      y: 16,
      text: 'Neuer Umsatz nach Produktabgabe',
      size: 18,
    });
    const scene = {
      id: D.uid(),
      name: data?.label ? data.label + ' · Katalysezyklus' : 'Eigener Katalysezyklus',
      objects,
      joints: [],
      mechanism: {
        mode: 'cycle',
        verified,
        catalystChecks: data?.catalystChecks || [],
        cycleData: data ? clone(data) : undefined,
        notes: [
          tr(
            'Reduzierte Übersicht der beteiligten Spezies. Vollständige Zustände und Elektronenpfeile stehen in den ' +
              'Einzelschritten. Die Rückführung bedeutet Produktabgabe und neue Edukte, keine Rückreaktion des vollständigen Gemisches.',
            'Reduced overview of the species involved. Complete states and electron arrows are in the individual steps. ' +
              'The return means product release and new starting materials, not a back-reaction of the complete mixture.',
          ),
        ],
      },
    };
    return scene;
  }
  root.StudioCycle = { build, compact };
  if (typeof module !== 'undefined') module.exports = root.StudioCycle;
})(typeof window !== 'undefined' ? window : globalThis);
