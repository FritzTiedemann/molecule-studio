const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
global.StudioBonding = require('../src/vendor/bonding.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioAnnotations = require('../src/vendor/annotations.js');
const D = (global.ChemDraw = require('../src/vendor/engine.js'));
const fixtures = JSON.parse(
  fs.readFileSync(require('node:path').join(__dirname, 'fixtures/revision412-fixtures.json'), 'utf8'),
);
for (const f of fixtures.slice(0, 5))
  test('closed ring perimeter: ' + f.name, () => {
    for (const cap of ['round', 'butt']) {
      const g = f.graph,
        svg = D.graphSVG(g, {
          renderStyle: { ringClosure: 'closed', doubleMode: 'joined', cap, size: 18, gap: 6, line: 1.7 },
        }),
        map = new Map(g.atoms.map(a => [a.id, a]));
      assert(!/NaN|bond-junction/.test(svg));
      for (const b of g.bonds.filter(b => D.findCycle(g, b))) {
        const a = map.get(b.a),
          z = map.get(b.b);
        if (a.element !== 'C' || z.element !== 'C') continue;
        const group = svg.split('<g data-bond="' + b.id + '"')[1].split('</g>')[0],
          paths = [
            ...group.matchAll(
              /class="bond-stroke"[^>]*d="M([^,]+),([^ ]+) L([^,]+),([^" ]+)"|d="M([^,]+),([^ ]+) L([^,]+),([^" ]+)"[^>]*class="bond-stroke"/g,
            ),
          ].map(m => m.slice(m[1] ? 1 : 5, m[1] ? 5 : 9).map(Number));
        assert(
          paths.some(p => Math.hypot(p[0] - a.x, p[1] - a.y) < 1e-7 && Math.hypot(p[2] - z.x, p[3] - z.y) < 1e-7),
          f.name + ' ring edge ' + b.id + ' is not connected at both actual vertices',
        );
      }
    }
  });
for (const f of fixtures.filter(f => f.oxidation))
  test('valence H oxidation labels: ' + f.name, () => {
    const g = structuredClone(f.graph);
    g.presentation.oxidation.stamp = StudioAnnotations.stamp(g);
    g.depiction = 'valence';
    const expected = f.oxidation.atoms.reduce((n, a) => n + a.hydrogens, 0),
      view = D.depictionLayout(g);
    const annotated = view.oxidationLabels.reduce(
      (n, a) =>
        n +
        (a.atom.includes('__displayH')
          ? 1
          : a.atom.endsWith('__labelH')
            ? view.items.find(q => q.a.id === a.atom.replace('__labelH', '')).h
            : 0),
      0,
    );
    assert.equal(annotated, expected);
    const before = JSON.stringify(g),
      svg = D.graphSVG(g);
    assert(svg.includes('oxidation-number'));
    assert.equal(JSON.stringify(g), before);
    g.atoms[0].charge = (g.atoms[0].charge || 0) + 1;
    assert.equal(D.depictionLayout(g).oxidationLabels.length, 0);
  });
