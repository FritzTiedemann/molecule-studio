const test = require('node:test'),
  assert = require('node:assert/strict'),
  G = require('../src/vendor/geometry'),
  D = require('../src/vendor/engine');
const chain = () => ({
  atoms: [
    [0, 0],
    [40, 0],
    [70, 30],
    [100, 30],
  ].map(([x, y], i) => ({ id: '' + i, x, y, element: 'C' })),
  bonds: [0, 1, 2].map(i => ({ id: 'b' + i, a: '' + i, b: '' + (i + 1), order: 1, style: 'plain' })),
});
const distance = (g, i) => Math.hypot(g.atoms[i].x - g.atoms[i + 1].x, g.atoms[i].y - g.atoms[i + 1].y);
test('Editing one length translates the entire attached branch without stretching its other bonds', () => {
  const g = chain(),
    before = g.atoms.map(a => ({ ...a }));
  G.setLength(g, 'b1', 87);
  assert(Math.abs(distance(g, 1) - 87) < 1e-8);
  assert.equal(distance(g, 0), 40);
  assert(Math.abs(distance(g, 2) - 30) < 1e-8);
  assert.deepEqual(g.atoms.slice(0, 2), before.slice(0, 2));
  g.bonds.push({ id: 'r', a: '0', b: '3' });
  const old = structuredClone(g);
  assert.throws(() => G.setLength(g, 'b1', 51), /Ring/);
  assert.deepEqual(g, old);
});
test('Length normalization preserves a protected wedge length and direction while equalizing free bonds', () => {
  const g = chain();
  g.bonds[1].layoutLocked = true;
  g.bonds[1].style = 'hash';
  const n = G.normalizeLengths(g, 70);
  assert.equal(n.bonds[1].style, 'hash');
  assert(Math.abs(distance(g, 1) - distance(n, 1)) < 1e-8);
  assert(Math.abs(distance(n, 0) - 70) < 1e-8);
  assert(Math.abs(distance(n, 2) - 70) < 1e-8);
});
test('A three-atom angle may be set to tetrahedral or exactly linear without altering neighboring lengths', () => {
  const g = chain();
  for (const deg of [109.47, 180]) {
    D.setValenceAngle(g, ['0', '1', '2'], deg);
    const [a, c, z] = g.atoms;
    const cos = ((a.x - c.x) * (z.x - c.x) + (a.y - c.y) * (z.y - c.y)) / (distance(g, 0) * distance(g, 1));
    assert(Math.abs(cos - Math.cos((deg * Math.PI) / 180)) < 1e-8);
    assert(Math.abs(distance(g, 2) - 30) < 1e-8);
  }
});
