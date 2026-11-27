const test = require('node:test'),
  assert = require('node:assert/strict');
const S = require('../src/vendor/spectral-layout'),
  D = require('../src/vendor/engine');
test('NMR labels do not overlap even for identical shifts, while peak coordinates are preserved', () => {
  const points = [10, 10, 11, 40, 41, 300, 301, 302, 600].map((x, index) => ({ x, index })),
    placed = S.labels(points, 0, 620, 32);
  for (const p of placed) assert.equal(p.x, points[p.index].x);
  for (const p of placed)
    for (const q of placed) if (p.index !== q.index && p.lane === q.lane) assert(Math.abs(p.labelX - q.labelX) >= 32);
});
test('Orbital energies use a true linear axis even for a narrow degenerate range', () => {
  const rows = [-0.041, -0.04, -0.04, 0.015, 0.01501, 0.019].map((energyEV, index) => ({
      energyEV,
      index,
      occupancy: index < 3 ? 2 : 0,
    })),
    layout = S.energy(rows, 2, 2);
  assert.equal(layout.rows.length, 6);
  const [a, b] = [layout.rows.find(r => r.index === 1), layout.rows.find(r => r.index === 2)];
  assert.equal(a.y, b.y);
  assert.notEqual(a.x, b.x);
  for (const r of layout.rows)
    assert(Math.abs(r.energyEV - (layout.min + ((294 - r.y) / 256) * (layout.max - layout.min))) < 1e-10);
  for (const t of layout.ticks)
    assert(Math.abs(t.energy - (layout.min + ((294 - t.y) / 256) * (layout.max - layout.min))) < 1e-10);
});
test('All ring outer edges retain geometric endpoints beside an exocyclic carbonyl in every drawing preset', () => {
  const g = {
    atoms: Array.from({ length: 6 }, (_, i) => ({
      id: 'a' + i,
      element: 'C',
      x: 60 * Math.cos((i * Math.PI) / 3),
      y: 60 * Math.sin((i * Math.PI) / 3),
    })),
    bonds: Array.from({ length: 6 }, (_, i) => ({
      id: 'b' + i,
      a: 'a' + i,
      b: 'a' + ((i + 1) % 6),
      order: i % 2 ? 2 : 1,
    })),
  };
  g.atoms.push({ id: 'o', element: 'O', x: 120, y: 0 });
  g.bonds.push({ id: 'co', a: 'a0', b: 'o', order: 2 });
  const before = JSON.stringify(g);
  for (const [closed, cap, line] of [
    [false, 'butt', 1.35],
    [false, 'round', 1.5],
    [false, 'round', 2.2],
    [true, 'round', 1.667],
  ]) {
    const svg = D.graphSVG(g, {
      renderStyle: {
        ringClosure: closed ? 'closed' : undefined,
        doubleMode: closed ? 'joined' : 'inset',
        cap,
        line,
        size: 18,
        gap: 6,
      },
    });
    for (const b of g.bonds.slice(0, 6)) {
      const a = g.atoms.find(a => a.id === b.a),
        z = g.atoms.find(a => a.id === b.b),
        group = svg.split('<g data-bond="' + b.id + '"')[1].split('</g>')[0];
      assert(group.includes('M' + a.x + ',' + a.y + ' L' + z.x + ',' + z.y), b.id);
    }
    assert(!svg.includes('NaN'));
    assert.equal(JSON.stringify(g), before);
  }
});
