const { test } = require('node:test'),
  assert = require('node:assert/strict');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
const D = (global.ChemDraw = require('../src/vendor/engine.js'));
const I = require('../src/vendor/insertion.js');
const atom = (id, x, y, element = 'C') => ({
  id,
  x,
  y,
  element,
  charge: 0,
  explicitHs: 0,
  noImplicit: true,
  radicals: 0,
});
const benzene = {
  atoms: Array.from({ length: 6 }, (_, i) =>
    atom('r' + i, 40 * Math.cos((i * Math.PI) / 3), 40 * Math.sin((i * Math.PI) / 3)),
  ),
  bonds: Array.from({ length: 6 }, (_, i) => ({
    id: 'b' + i,
    a: 'r' + i,
    b: 'r' + ((i + 1) % 6),
    order: i % 2 ? 1 : 2,
    style: 'plain',
  })),
};
test('publication ring has three detached inner strokes and an intact full outer polygon', () => {
  const svg = D.graphSVG(benzene, {
    renderStyle: { size: 17.5, line: 1.35, gap: 5.1, doubleMode: 'inset', cap: 'butt' },
  });
  const inner = [...svg.matchAll(/class="bond-stroke ring-inner" d="M([\d.e-]+),([\d.e-]+) L([\d.e-]+),([\d.e-]+)"/g)];
  assert.equal(inner.length, 3);
  for (const [i, m] of inner.entries()) {
    const x = +m[1],
      y = +m[2],
      ex = +m[3],
      ey = +m[4];
    assert(Math.hypot(ex - x, ey - y) < 31);
    assert(Math.min(...benzene.atoms.map(a => Math.hypot(x - a.x, y - a.y))) > 5);
    assert(Math.min(...benzene.atoms.map(a => Math.hypot(ex - a.x, ey - a.y))) > 5);
  }
  assert.equal((svg.match(/class="bond-stroke"/g) || []).length, 6);
  assert.equal((D.graphSVG(benzene, { renderStyle: { doubleMode: 'joined' } }).match(/ring-inner/g) || []).length, 3);
});
test('direct atomic drop replaces a ring vertex without changing its bonds; nearby drop adds a single bond', () => {
  const part = { atoms: [atom('N', 0, 0, 'N')], bonds: [] },
    source = JSON.stringify(benzene),
    target = benzene.atoms[0],
    direct = I.plan(benzene, part, target, { tolerance: 15 });
  assert(direct.valid, direct.error);
  assert.equal(direct.mode, 'replace');
  assert.equal(direct.graph.atoms.length, 6);
  assert.equal(direct.graph.atoms.find(a => a.id === target.id).element, 'N');
  assert.deepEqual(direct.graph.bonds, benzene.bonds);
  const near = I.plan(benzene, part, { x: target.x + 11, y: target.y }, { tolerance: 15, length: 40 });
  assert(near.valid, near.error);
  assert.equal(near.graph.atoms.length, 7);
  assert.equal(near.graph.bonds.length, 7);
  assert.equal(near.graph.bonds.at(-1).order, 1);
  assert.equal(JSON.stringify(benzene), source);
});
test('isolated dragged atom replaces the target; a nearby atom connects at standard length', () => {
  const g = { atoms: [atom('a', 0, 0), atom('N', 2, 0, 'N')], bonds: [] };
  assert.equal(I.movePlan(g, ['N'], 15, 40).mode, 'replace');
  g.atoms[1].x = 11;
  const r = I.movePlan(g, ['N'], 15, 40);
  assert.equal(r.mode, 'connect');
  assert.equal(r.graph.bonds.length, 1);
  assert(
    Math.abs(Math.hypot(r.graph.atoms[0].x - r.graph.atoms[1].x, r.graph.atoms[0].y - r.graph.atoms[1].y) - 40) < 1e-8,
  );
});
test('three-point arrow passes through the chosen midpoint, translates consistently, and retains control during export', () => {
  const o = { id: 'f', kind: 'symbol', type: 'electron', x: 0, y: 0, x2: 100, y2: 0, control: { dx: 30, dy: -80 } },
    p = D.curvePoints(o)[12];
  assert.deepEqual(p, { x: 65, y: -40 });
  const svg = D.arrowSVG(o);
  assert(svg.includes('Q80,-80 100,0'));
  D.translateObject(o, 20, 30);
  assert.deepEqual(D.curvePoints(o)[12], { x: 85, y: -10 });
  assert.deepEqual(o.control, { dx: 30, dy: -80 });
});
test('valence warnings decorate only a requested editor rendering', () => {
  const g = { atoms: [atom('o', 0, 0, 'O')], bonds: [] },
    plain = D.graphSVG(g),
    edit = D.graphSVG(g, { issueAtoms: ['o'], flash: true });
  assert(!plain.includes('chem-issue'));
  assert(edit.includes('chem-issue flash'));
  assert(!D.svg(plain, 100, 100).includes('chem-issue'));
});
test('forming-bond electron target follows both reactants and survives copying', () => {
  const F = require('../src/vendor/flow-geometry.js'),
    scene = {
      objects: [
        { id: 'a', kind: 'molecule', x: 0, y: 0, graph: { atoms: [atom('c', 0, 0)], bonds: [] } },
        { id: 'b', kind: 'molecule', x: 100, y: 0, graph: { atoms: [atom('cl', 0, 0, 'Cl')], bonds: [] } },
      ],
    },
    flow = {
      start: { objectId: 'a', atom: 'c', radical: true },
      end: {
        objectId: 'b',
        between: [
          { objectId: 'a', atom: 'c' },
          { objectId: 'b', atom: 'cl' },
        ],
      },
    };
  assert(F.valid(scene, flow));
  assert.deepEqual(F.raw(scene, flow.end), { x: 50, y: 0 });
  scene.objects[1].y = 40;
  assert.deepEqual(F.raw(scene, flow.end), { x: 50, y: 20 });
  const o = { flow: D.clone(flow) };
  F.rekey(o, { a: 'a2', b: 'b2' });
  assert.deepEqual(
    o.flow.end.between.map(r => r.objectId),
    ['a2', 'b2'],
  );
});
