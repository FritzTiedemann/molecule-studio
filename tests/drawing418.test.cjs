const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../src/vendor/engine'),
  M = require('../src/vendor/atom-marks'),
  P = require('../src/vendor/presentation'),
  G = require('../src/vendor/geometry'),
  E = require('../src/vendor/electron-view'),
  A = require('../src/vendor/annotations'),
  O = require('../src/vendor/drawing-objects');
global.StudioObjects = O;
const copy = x => JSON.parse(JSON.stringify(x));
const chain = order => ({
  atoms: [
    { id: 'a', element: 'C', x: -40, y: 30 },
    { id: 'b', element: 'C', x: 0, y: 0 },
    { id: 'c', element: 'C', x: 50, y: 0 },
    { id: 'd', element: 'C', x: 90, y: 30 },
  ],
  bonds: [
    { id: 'ab', a: 'a', b: 'b', order: 1 },
    { id: 'bc', a: 'b', b: 'c', order },
    { id: 'cd', a: 'c', b: 'd', order: 1 },
  ],
});
const strokes = (svg, id) =>
  [
    ...svg
      .split('<g data-bond="' + id + '"')[1]
      .split('</g>')[0]
      .matchAll(/class="bond-stroke[^"]*" d="M([^,]+),([^ ]+) L([^,]+),([^"]+)"/g),
  ].map(m => m.slice(1).map(Number));
test('a centred double bond joins only the nearest stroke to each adjoining single bond', () => {
  const g = chain(2);
  for (const y of [30, -30])
    for (const cap of ['butt', 'round']) {
      g.atoms[3].y = y;
      const svg = D.graphSVG(g, { renderStyle: { multiplePosition: 'centered', gap: 6, line: 1.5, cap } });
      const left = strokes(svg, 'ab')[0],
        right = strokes(svg, 'cd')[0],
        lines = strokes(svg, 'bc');
      assert.equal(lines.length, 2);
      assert(lines.some(([x, z]) => Math.hypot(x - left[2], z - left[3]) < 1e-8));
      assert(lines.some(([, , x, z]) => Math.hypot(x - right[0], z - right[1]) < 1e-8));
      assert(lines.some(([x, z]) => Math.abs(x) < 1e-8 && z === -3));
      assert(lines.some(([, , x, z]) => Math.abs(x - 50) < 1e-8 && z === -Math.sign(y) * 3));
    }
});
test('offset strokes keep clearance on the substituted side and reach the trans or terminal end', () => {
  const g = chain(2);
  g.atoms[3].y = -30;
  for (const cap of ['butt', 'round']) {
    const svg = D.graphSVG(g, { renderStyle: { multiplePosition: 'offset', gap: 6, line: 1.5, cap } });
    const [axis, side] = strokes(svg, 'bc');
    assert.deepEqual(axis, [0, 0, 50, 0]);
    assert.equal(side[1], 6);
    assert(D.segmentDistance({ x: side[0], y: side[1] }, g.atoms[0], g.atoms[1]) > 1.5);
    assert.equal(side[2], 50);
  }
});
test('carbonyl is centred, cumulenes retain aligned lines, and a linear alkyne has two full side strokes', () => {
  const g = chain(2);
  g.atoms[2].element = 'O';
  g.atoms[3] = { ...g.atoms[3], x: -40, y: -30 };
  g.bonds[2] = { ...g.bonds[2], a: 'b' };
  const svg = D.graphSVG(g, { renderStyle: { gap: 6, line: 1.5 } });
  assert.deepEqual(
    strokes(svg, 'bc').map(p => p[1]),
    [-3, 3],
  );
  assert(strokes(svg, 'bc').every(p => p[2] < 50));
  const h = chain(3);
  h.atoms[0].y = h.atoms[3].y = 0;
  assert.deepEqual(strokes(D.graphSVG(h, { renderStyle: { gap: 6 } }), 'bc'), [
    [0, 0, 50, 0],
    [0, -6, 50, -6],
    [0, 6, 50, 6],
  ]);
  h.bonds[0].order = h.bonds[1].order = 2;
  h.bonds[2].order = 1;
  const cumulene = D.graphSVG(h, { renderStyle: { gap: 6 } });
  const left = strokes(cumulene, 'ab'),
    right = strokes(cumulene, 'bc');
  assert.deepEqual(
    left.map(p => p[3]),
    right.map(p => p[1]),
  );
  assert(left.every(p => p[2] < 0) && right.every(p => p[0] > 0));
});
test('manual electron positions keep occupancies, persist in copies, rotate and export without editing handles', () => {
  const g = {
    atoms: [{ id: 'o', element: 'O', x: 0, y: 0, radicals: 1, noImplicit: true }],
    bonds: [],
    presentation: { nonbonding: true },
  };
  const before = JSON.stringify(g.atoms);
  M.set(g, 'o', 'pair0', -24, -20);
  M.set(g, 'o', 'radical0', 25, 17);
  const counts = { o: { supported: true, pairs: 2 } },
    labels = D.depictionLayout(g),
    layout = E.layout(g, labels, counts, g);
  assert.equal(layout.items.length, 3);
  assert.deepEqual(layout.items.find(i => i.key === 'pair0').center, { x: -24, y: -20 });
  assert.deepEqual(layout.items.find(i => i.key === 'radical0').center, { x: 25, y: 17 });
  assert.equal(JSON.stringify(g.atoms), before);
  const fresh = D.freshGraph(g);
  assert.deepEqual(fresh.presentation.markPositions[fresh.atoms[0].id], g.presentation.markPositions.o);
  assert(!fresh.presentation.markPositions.o);
  G.rotateGraph(fresh, null, 90, { x: 0, y: 0 });
  assert(Math.abs(fresh.presentation.markPositions[fresh.atoms[0].id].pair0.dx - 20) < 1e-8);
  const svg = D.graphSVG(g);
  assert(!svg.includes('mark-hit'));
  assert(D.graphSVG(g, { interactiveMarks: true }).includes('mark-hit'));
  const merged = D.appendTemplate(chain(1), fresh, { x: 200, y: 0 });
  assert(Object.keys(merged.presentation.markPositions).length);
});
test('moved formal and partial charges extend export bounds but do not enlarge atom picking into blank space', () => {
  const g = {
    atoms: [{ id: 'n', element: 'N', charge: 1, x: 0, y: 0 }],
    bonds: [],
    presentation: { partialCharges: { manual: { n: '+' }, visible: true } },
  };
  M.set(g, 'n', 'charge', 160, -50);
  M.set(g, 'n', 'partial', -80, 60);
  const labels = D.depictionLayout(g),
    b = D.bounds(g);
  assert(labels.items[0].chargeX > 140);
  assert(labels.partialLabels[0].box.x < -70);
  assert(b.x < -80 && b.x + b.w > 160);
  assert(!D.pickGraph(g, { x: 80, y: -20 }).atom);
});
test('presentation settings survive fresh atom and bond IDs and deleted atom metadata is pruned', () => {
  const g = chain(2);
  g.presentation = {
    multipleBonds: { bc: 'right' },
    aromaticDisplay: 'selected',
    aromaticCircles: [['a', 'b', 'c']],
    markPositions: { a: { charge: { dx: 20, dy: 20 } } },
  };
  const n = D.freshGraph(g);
  assert.equal(n.presentation.multipleBonds[n.bonds[1].id], 'right');
  assert.deepEqual(
    n.presentation.aromaticCircles[0],
    n.atoms.slice(0, 3).map(a => a.id),
  );
  D.deleteAtoms(n, [n.atoms[0].id]);
  assert.equal(n.presentation.aromaticCircles.length, 0);
  assert.equal(Object.keys(n.presentation.markPositions).length, 0);
  assert(P.validMetadata(n, () => true));
});
test('all 34 drawing variants have finite geometry and export bounds contain all ink at arbitrary rotation', () => {
  assert.equal(O.groups.flatMap(g => g.items).length, 34);
  for (const [id] of O.groups.flatMap(g => g.items))
    for (const rotation of [0, 37, 180]) {
      const o = { ...O.create('gfx:' + id, { x: 30, y: 50 }, null, 'obj'), rotation },
        svg = D.reactionSVG({ objects: [o] }),
        b = D.objectBounds(o);
      assert(svg.includes('<path'));
      assert(!/NaN|undefined|Infinity/.test(svg), id);
      for (const p of O.geometry(o).flatMap(p => p.points)) {
        assert(p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h, id);
      }
      const n = copy(o);
      D.translateObject(n, 25, -13);
      const q = O.bounds(n);
      assert(Math.abs(q.x - b.x - 25) < 1e-7);
      assert(Math.abs(q.y - b.y + 13) < 1e-7);
    }
});
test('rotated shape resize follows pointer exactly; moving start preserves the opposite corner', () => {
  const o = { ...O.create('gfx:rect', { x: 10, y: 20 }, null, 'a'), rotation: 47 };
  O.resize(o, 'end', { x: 240, y: 180 });
  let h = O.handles(o);
  assert(Math.hypot(h.end.x - 240, h.end.y - 180) < 1e-8);
  O.resize(o, 'start', { x: 50, y: 70 });
  h = O.handles(o);
  assert.deepEqual(h.start, { x: 50, y: 70 });
  assert(Math.hypot(h.end.x - 240, h.end.y - 180) < 1e-8);
});

test('aromatic circles use the chemical source, also in the explicit-H view, and hidden rings are excluded', () => {
  const g = {
    atoms: Array.from({ length: 6 }, (_, i) => ({
      id: 'a' + i,
      element: 'C',
      x: 40 * Math.cos((i * Math.PI) / 3),
      y: 40 * Math.sin((i * Math.PI) / 3),
    })),
    bonds: Array.from({ length: 6 }, (_, i) => ({
      id: 'b' + i,
      a: 'a' + i,
      b: 'a' + ((i + 1) % 6),
      order: i % 2 ? 1 : 2,
    })),
    depiction: 'valence',
    presentation: { aromaticDisplay: 'circles' },
  };
  let seen;
  const old = global.StudioAromatic;
  global.StudioAromatic = {
    circles: graph => {
      seen = graph;
      return [g.atoms.map(a => a.id)];
    },
  };
  try {
    const svg = D.graphSVG(g);
    assert.equal(seen, g);
    assert(svg.includes('aromatic-circle'));
    assert.equal(g.atoms.length, 6);
    g.presentation.viewMode = 'spatial';
    assert(!D.graphSVG(g).includes('aromatic-circle'));
  } finally {
    global.StudioAromatic = old;
  }
});
