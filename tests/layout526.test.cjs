const assert = require('node:assert/strict');
const { test } = require('node:test');
const { applyLayoutLocks, angleArc, bondAngle, changeBondLength } = require('../src/bond-angles.ts');
const { arrowDock } = require('../src/arrow-docking.ts');

const chain = {
  atoms: [
    [0, 0],
    [1.4, 0],
    [1.7, 0.9],
    [2.3, 0.7],
    [2.9, 1.6],
  ].map(location => ({ location })),
  bonds: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
  ].map(atoms => ({ atoms })),
};
const tidy = {
  ...chain,
  atoms: [
    [0, 0],
    [1, 0],
    [1.5, 0.866],
    [2.5, 0.866],
    [3, 1.732],
  ].map(location => ({ location })),
};
const dist = (m, a, b) =>
  Math.hypot(m.atoms[a].location[0] - m.atoms[b].location[0], m.atoms[a].location[1] - m.atoms[b].location[1]);

test('cleanup improves free bonds while respecting one angle and one length', () => {
  const angle = bondAngle(chain, 0, 1);
  const laid = applyLayoutLocks(chain, tidy, [angle], [{ bond: 0, length: 1.4 }]);
  assert.ok(Math.abs(bondAngle(laid, 0, 1).degrees - angle.degrees) < 0.15);
  assert.ok(Math.abs(dist(laid, 0, 1) - 1.4) < 0.002);
  assert.ok(Math.abs(dist(laid, 2, 3) - 1) < Math.abs(dist(chain, 2, 3) - 1));
  assert.match(angleArc(laid, angle, 20).path, / A/);
});

test('editing a length moves the downstream branch without turning its bonds', () => {
  const moves = changeBondLength(chain, 0, 2);
  const next = { ...chain, atoms: chain.atoms.map((a, i) => (moves[i] ? { location: moves[i] } : a)) };
  assert.equal(dist(next, 0, 1), 2);
  assert.ok(Math.abs(dist(next, 2, 3) - dist(chain, 2, 3)) < 1e-9);
  assert.equal(changeBondLength({ ...chain, bonds: [...chain.bonds, { atoms: [0, 4] }] }, 0, 2), undefined);
});

test('arrow docking prioritizes electron sources and distinguishes atom centre, rim and bond', () => {
  const atoms = [{ point: [0, 0], box: [-0.25, -0.25, 0.35, 0.25] }];
  const bonds = [
    {
      ends: [
        [1, 0],
        [2, 0],
      ],
    },
  ];
  const electrons = [[0.1, 0.5]];
  const dock = (point, free) => arrowDock(point, atoms, bonds, electrons, 0.15, 0.19, free);
  assert.deepEqual(dock([0, 0.03]), { kind: 'atom', point: [0, 0] });
  assert.deepEqual(dock([0.55, 0]), { kind: 'rim', point: [0.5, 0] });
  assert.deepEqual(dock([1.55, 0.06]), { kind: 'bond', point: [1.5, 0] });
  assert.deepEqual(dock([0.13, 0.55]), { kind: 'electron', point: [0.1, 0.5] });
  assert.equal(dock([1.55, 0.06], true), undefined);
});
