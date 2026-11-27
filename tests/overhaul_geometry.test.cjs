const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.ChemDraw = require('../src/vendor/engine.js');
global.StudioObjects = { supports: () => false };
require('../src/vendor/scene-joints.js');
const I = require('../src/vendor/insertion.js'),
  D = ChemDraw,
  J = StudioJoints;
const atom = (id, x, y = 0) => ({
  id,
  element: 'C',
  x,
  y,
  noImplicit: false,
  charge: 0,
  isotope: 0,
  explicitHs: 0,
  radicals: 0,
});
const ethane = { atoms: [atom('a', 0), atom('b', 40)], bonds: [{ id: 'ab', a: 'a', b: 'b', order: 1 }] };
const ring = {
  atoms: Array.from({ length: 6 }, (_, i) =>
    atom('r' + i, 40 * Math.cos((i * Math.PI) / 3), 40 * Math.sin((i * Math.PI) / 3)),
  ),
  bonds: Array.from({ length: 6 }, (_, i) => ({ id: 'e' + i, a: 'r' + i, b: 'r' + ((i + 1) % 6), order: 1 })),
};
test('atom fusion, bond fusion, disabled docking and open H policy', () => {
  const source = D.clone(ethane);
  source.atoms[0].noImplicit = true;
  const p = I.plan(source, ring, { x: 0, y: 0 }, { docking: true, length: 40 });
  assert(p.valid, p.error);
  assert.equal(p.graph.atoms.length, 7);
  assert.equal(p.graph.bonds.length, 7);
  assert.equal(p.graph.atoms.find(a => a.id === 'a').noImplicit, true);
  assert.equal(
    JSON.stringify(source),
    JSON.stringify({ ...ethane, atoms: [{ ...ethane.atoms[0], noImplicit: true }, ethane.atoms[1]] }),
  );
  const bond = I.plan(ethane, ring, { x: 20, y: 0 }, { docking: true, tolerance: 8 });
  assert(bond.valid, bond.error);
  assert.equal(bond.graph.atoms.length, 6);
  assert.equal(bond.graph.bonds.length, 6);
  const free = I.plan(ethane, ring, { x: 0, y: 0 }, { docking: false });
  assert.equal(free.graph.atoms.length, 8);
  fs.mkdirSync(path.resolve('.test-data/overhaul'), { recursive: true });
  fs.writeFileSync('.test-data/overhaul/fused-graphs.json', JSON.stringify({ atom: p.graph, bond: bond.graph }));
});
test('over-valent snap rejected without altering the source', () => {
  const g = {
    atoms: [
      atom('c', 0),
      ...Array.from({ length: 4 }, (_, i) =>
        atom('a' + i, 40 * Math.cos((i * Math.PI) / 2), 40 * Math.sin((i * Math.PI) / 2)),
      ),
    ],
    bonds: Array.from({ length: 4 }, (_, i) => ({ id: 'b' + i, a: 'c', b: 'a' + i, order: 1 })),
  };
  const before = JSON.stringify(g);
  const result = I.plan(g, ring, { x: 0, y: 0 }, { docking: true });
  assert.equal(result.valid, false);
  assert.equal(JSON.stringify(g), before);
});
test('existing whole fragments can fuse or attach without disturbing individual atom editing', () => {
  const g = {
    atoms: [atom('a', 0), atom('b', 40), atom('x', 2), atom('y', -38)],
    bonds: [
      { id: 'ab', a: 'a', b: 'b', order: 1 },
      { id: 'xy', a: 'x', b: 'y', order: 1 },
    ],
  };
  const result = I.movePlan(g, ['x', 'y'], 8, 40);
  assert(result.valid);
  assert.equal(result.graph.atoms.length, 3);
  assert.equal(result.graph.bonds.length, 2);
  assert.equal(I.movePlan(g, ['x'], 8), null);
  const h = D.clone(g);
  h.atoms[2].element = 'O';
  const connected = I.movePlan(h, ['x', 'y'], 8, 40);
  assert(connected.valid);
  assert.equal(connected.graph.atoms.length, 4);
  assert.equal(connected.graph.bonds.length, 3);
});
test('visible zero spacing and preview use exactly the committed target', () => {
  const a = { id: 'a', kind: 'molecule', x: 0, y: 0, graph: D.clone(ethane), dockSpacing: 0 },
    b = { id: 'b', kind: 'symbol', type: 'plus', x: 100, y: 0, dockSpacing: 0 },
    scene = { objects: [a, b], joints: [] };
  const p = J.ports(a)[1],
    q = J.ports(b)[0];
  D.translateObject(a, q.x - p.x - 4, q.y - p.y);
  const hit = J.snap(scene, ['a'], 10);
  assert(hit);
  const ghost = D.clone(scene);
  J.commit(ghost, ['a'], hit);
  J.commit(scene, ['a'], hit);
  assert.deepEqual(scene, ghost);
  const inkA = J.inkBounds(a),
    inkB = J.inkBounds(b);
  assert(Math.abs(inkA.x + inkA.w - inkB.x) < 1e-8);
});
test('roles propagate over plus chains and stop at reaction arrows', () => {
  const objects = ['a', 'b', 'c'].map((id, i) => ({
    id,
    kind: 'molecule',
    x: i * 100,
    y: 0,
    graph: D.clone(ethane),
    roleMode: 'auto',
  }));
  objects.push(
    { id: 'plus', kind: 'symbol', type: 'plus', x: 50, y: 0 },
    { id: 'arrow', kind: 'symbol', type: 'arrow', x: 250, y: 0, x2: 380, y2: 0 },
  );
  const joint = (a, ap, b, bp) => ({ a: { objectId: a, port: ap }, b: { objectId: b, port: bp } }),
    scene = {
      objects,
      joints: [
        joint('a', 1, 'plus', 0),
        joint('plus', 1, 'b', 0),
        joint('b', 1, 'arrow', 0),
        joint('arrow', 1, 'c', 0),
      ],
    };
  J.inferRoles(scene);
  assert.deepEqual(
    objects.slice(0, 3).map(o => o.role),
    ['reactant', 'reactant', 'product'],
  );
});
