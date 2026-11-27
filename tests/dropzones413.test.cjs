const { test } = require('node:test'),
  assert = require('node:assert/strict');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
const D = (global.ChemDraw = require('../src/vendor/engine.js')),
  I = require('../src/vendor/insertion.js');
const atom = (id, x, y, element = 'C') => ({
    id,
    x,
    y,
    element,
    charge: 0,
    explicitHs: 0,
    noImplicit: true,
    radicals: 0,
  }),
  g = { atoms: [atom('a', 0, 0), atom('b', -40, 0)], bonds: [{ id: 'ab', a: 'a', b: 'b', order: 1, style: 'plain' }] },
  part = { atoms: [atom('n', 0, 0, 'N')], bonds: [] };
test('atomic drop offers a 12px centre and a 34.2px outer area at standard screen tolerance', () =>
  assert.deepEqual(I.atomZones(18), { replaceRadius: 12, connectRadius: 34.199999999999996 }));
test('an off-centre drop replaces the target and preserves every original bond', () => {
  const before = JSON.stringify(g),
    r = I.plan(g, part, { x: 9, y: 0 }, { tolerance: 18 });
  assert(r.valid);
  assert.equal(r.mode, 'replace');
  assert.equal(r.graph.atoms.length, 2);
  assert.equal(r.graph.atoms[0].element, 'N');
  assert.deepEqual(r.graph.bonds, g.bonds);
  assert.equal(JSON.stringify(g), before);
});
test('the enlarged outer area attaches with a plain single bond at the standard length', () => {
  for (const distance of [13, 20, 29, 34]) {
    const r = I.plan(g, part, { x: distance, y: 0 }, { tolerance: 18, length: 40 });
    assert(r.valid);
    assert.equal(r.mode, 'connect');
    assert.equal(r.graph.atoms.length, 3);
    assert.equal(r.graph.bonds.at(-1).order, 1);
    assert.equal(Math.hypot(r.graph.atoms[2].x, r.graph.atoms[2].y), 40);
  }
});
test('free placement and disabled docking do not silently replace or attach atoms', () => {
  for (const [p, settings] of [
    [{ x: 35, y: 0 }, { tolerance: 18 }],
    [
      { x: 0, y: 0 },
      { tolerance: 18, docking: false },
    ],
  ]) {
    const r = I.plan(g, part, p, settings);
    assert(r.valid);
    assert.equal(r.target, null);
    assert.equal(r.zones, undefined);
    assert.equal(r.graph.atoms.length, 3);
    assert.equal(r.graph.bonds.length, 1);
  }
});
test('moving a free atom uses exactly the same replacement and connection zones', () => {
  for (const [distance, mode] of [
    [9, 'replace'],
    [29, 'connect'],
  ]) {
    const r = I.movePlan({ ...D.clone(g), atoms: [...D.clone(g.atoms), atom('n', distance, 0, 'N')] }, ['n'], 18, 40);
    assert(r.valid);
    assert.equal(r.mode, mode);
    assert.deepEqual(r.zones, { ...I.atomZones(18), x: 0, y: 0 });
    assert.equal(r.graph.atoms.length, mode === 'replace' ? 2 : 3);
  }
});
test('invalid replacement retains its visible intent and an explanatory valence error', () => {
  const graph = {
      atoms: [atom('a', 0, 0), atom('b', -40, 0), atom('c', 40, 0)],
      bonds: [
        { id: 'ab', a: 'a', b: 'b', order: 1 },
        { id: 'ac', a: 'a', b: 'c', order: 1 },
      ],
    },
    before = JSON.stringify(graph),
    r = I.plan(graph, { atoms: [atom('f', 0, 0, 'F')], bonds: [] }, { x: 9, y: 0 }, { tolerance: 18 });
  assert.equal(r.valid, false);
  assert.equal(r.mode, 'replace');
  assert(r.zones);
  assert.match(r.error, /Valenz/);
  assert.equal(JSON.stringify(graph), before);
});
