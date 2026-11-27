const { test } = require('node:test');
const assert = require('node:assert/strict');
const { contourAnchor, contourAngle } = require('../src/atom-mark-contour.ts');

test('a label mark follows the asymmetric outline of an atom with hydrogens', () => {
  const outline = [
    [-4, -3],
    [-4, 3],
    [4, -3],
    [4, 3],
    [10, -4],
    [10, 0],
    [10, 4],
    [14, -4],
    [14, 0],
    [14, 4],
  ];
  const anchor = angle => contourAnchor([0, 0], outline, angle, [2, 1], 1);
  assert.deepEqual(anchor(0), [17, 0]);
  assert.ok(Math.abs(anchor(180)[0] + 3) < 1e-8);
  assert.ok(Math.abs(anchor(90)[1] + 2) < 1e-8);
  assert.equal(contourAnchor([0, 0], outline, 0, [2, 2], 1, 'circle')[0], 17);
});

test('an empty skeletal position and a pointer on the atom keep predictable clearance and direction', () => {
  assert.deepEqual(contourAnchor([2, 5], [], 0, [2, 2], 1, 'circle', 4), [9, 5]);
  assert.equal(contourAngle([0, 0], [0, 0], 75, 15), 75);
  assert.equal(contourAngle([0, 0], [10, 11], 0, 15), 45);
});
