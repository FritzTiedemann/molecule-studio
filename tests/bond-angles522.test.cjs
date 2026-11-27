const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  bondAngle,
  ringAnglePositions,
  rotationFor,
  signedAngle,
  changedAngle,
  continuousTurn,
} = require('../src/bond-angles.ts');

const ring = n => ({
  atoms: Array.from({ length: n }, (_, i) => ({
    location: [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n), 0],
  })),
  bonds: Array.from({ length: n }, (_, i) => ({ atoms: [i, (i + 1) % n] })),
});
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('adjusts a cyclohexane drawing without moving the first bond or shortening any edge', () => {
  const m = ring(6),
    angle = bondAngle(m, 0, 5);
  const next = ringAnglePositions(m, angle, 112);
  assert(next);
  const geometry = { ...m, atoms: m.atoms.map((atom, i) => (next.has(i) ? { location: next.get(i) } : atom)) };
  const loc = i => geometry.atoms[i].location;
  assert.equal(geometry.atoms[0], m.atoms[0]);
  assert.equal(geometry.atoms[1], m.atoms[1]);
  assert(Math.abs(Math.abs(signedAngle(loc(1), loc(0), loc(5))) - 112) < 1e-8);
  for (const {
    atoms: [a, b],
  } of m.bonds)
    assert(Math.abs(distance(loc(a), loc(b)) - distance(m.atoms[a].location, m.atoms[b].location)) < 1e-8);
  assert(changedAngle(geometry, [bondAngle(m, 3, 4)]));
});
test('retains triangular or constrained ring lengths instead of applying an impossible angle', () => {
  const triangle = ring(3),
    angle = bondAngle(triangle, 0, 2);
  assert.equal(rotationFor(triangle, angle, 90), undefined);
  assert.equal(ringAnglePositions(triangle, angle, 90), undefined);
  const substituted = ring(6);
  substituted.atoms.push({ location: [0, -2, 0] });
  substituted.bonds.push({ atoms: [5, 6] });
  assert.equal(ringAnglePositions(substituted, bondAngle(substituted, 0, 5), 95), undefined);
});
test('continuously reports rotation across both sides of 180 degrees', () => {
  assert.equal(continuousTurn(170, 170, -170), 190);
  assert.equal(continuousTurn(-175, -175, 170), -190);
  assert.equal(continuousTurn(179, 539, -179), 541);
});
