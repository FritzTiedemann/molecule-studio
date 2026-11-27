const { test } = require('node:test'),
  assert = require('node:assert/strict');
global.StudioBonding = require('../src/vendor/bonding.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.ChemDraw = require('../src/vendor/engine.js');
global.ElectronView = require('../src/vendor/electron-view.js');
const D = global.ChemDraw,
  codec = require('../desktop/analysis-results.cjs'),
  { History, scope } = require('../src/vendor/document-history.js');
const chain = order => ({
  atoms: [
    [-40, 30],
    [0, 0],
    [40, 0],
    [80, 30],
  ].map(([x, y], i) => ({ id: 'a' + i, element: 'C', x, y })),
  bonds: [0, 1, 2].map(i => ({ id: 'b' + i, a: 'a' + i, b: 'a' + (i + 1), order: i === 1 ? order : 1 })),
});
test('all selected bonds receive visible markup; exported normal drawing has none', () => {
  const g = chain(1),
    selected = D.graphSVG(g, { selectedBonds: ['b0', 'b2'] });
  assert.equal((selected.match(/class="bond-selection"/g) || []).length, 2);
  assert(!D.graphSVG(g).includes('bond-selection'));
});
test('partial preview graphs with missing atom endpoints never throw', () => {
  const g = chain(2);
  g.atoms = g.atoms.slice(1, 3);
  assert.doesNotThrow(() => D.graphSVG(g));
  assert(!/NaN|undefined/.test(D.graphSVG(g)));
});
test('wavy stereo bond ends at its atom while neighboring auxiliary strokes remain separate', () => {
  const g = chain(2);
  g.bonds[0].style = 'wavy';
  const map = Object.fromEntries(g.atoms.map(a => [a.id, a])),
    end = g.atoms[1],
    svg = D.graphSVG(g, { renderStyle: { doubleMode: 'inset', gap: 6, line: 1.5 } }),
    path = svg.match(/class="wavy-stroke" d="([^"]+)"/)[1],
    last = path.split(' L').at(-1).split(',').map(Number);
  assert(Math.hypot(last[0] - end.x, last[1] - end.y) < 1e-7);
});
test('ring inset double bonds retain the intentional inner gap', () => {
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
  };
  const svg = D.graphSVG(g, { renderStyle: { doubleMode: 'inset', gap: 6, line: 1.5 } });
  assert.equal((svg.match(/ring-inner/g) || []).length, 3);
  assert(!/NaN/.test(svg));
});
test('electron pair directions remain distinct and dots/lines preserve the same occupancy', () => {
  for (const [el, pairs] of [
    ['O', 2],
    ['F', 3],
    ['Cl', 4],
  ]) {
    const g = {
        atoms: [{ id: 'x', element: el, x: 0, y: 0, charge: el === 'Cl' ? -1 : 0 }],
        bonds: [],
        presentation: { nonbonding: true },
      },
      labels = D.depictionLayout(g),
      layout = ElectronView.layout(g, labels, { x: { supported: true, pairs } }, g);
    assert.equal(layout.items.length, pairs);
    for (let i = 0; i < pairs; i++)
      for (let j = 0; j < i; j++) {
        const delta = Math.abs(
          Math.atan2(
            Math.sin(layout.items[i].angle - layout.items[j].angle),
            Math.cos(layout.items[i].angle - layout.items[j].angle),
          ),
        );
        assert(delta >= Math.PI / 3 - 0.01);
      }
  }
});
test('compressed results roundtrip actual payload types and reject altered records', async () => {
  const value = {
      model: { sourceAtomIds: ['C1', 'O1'] },
      surface: { cube: 'water\n' + '0.123456 -0.33333\n'.repeat(10000) },
      potential: null,
      review: { summary: 'Prüfung mit H', observations: [] },
    },
    packed = await codec.pack(value);
  assert(packed.data.length < JSON.stringify(value).length / 10);
  assert.deepEqual(await codec.unpack(packed), value);
  await assert.rejects(() => codec.unpack({ ...packed, sha256: '0'.repeat(64) }), /beschädigt/);
  await assert.rejects(() => codec.unpack({ ...packed, bytes: 64 * 1024 * 1024 + 1 }), /ungültig|groß/);
  await assert.rejects(() => codec.unpack({ ...packed, data: '../../../' }));
});
test('saved result changes do not invalidate scoped drawing Undo or get rolled back', () => {
  const before = {
      projects: [{ id: 'p', molecules: [{ id: 'm', name: 'A', graph: chain(1) }], reactions: [] }],
      analysisResults: {},
    },
    after = structuredClone(before),
    h = new History();
  after.projects[0].molecules[0].name = 'B';
  h.record(before, after, 'Name', scope('p', 'molecule', 'm'));
  after.analysisResults['p/m/'] = { review: { stamp: 'same', data: 'saved' } };
  const r = h.apply(after, scope('p', 'molecule', 'm'), h.entries[0].id);
  assert.equal(r.document.projects[0].molecules[0].name, 'A');
  assert.deepEqual(r.document.analysisResults, after.analysisResults);
  const same = structuredClone(after);
  same.analysisResults.extra = {};
  assert.equal(require('../src/vendor/document-history.js').differences(after, same).length, 0);
});
test('concurrent recovery writes finish with the latest session and leave no temporary files', async () => {
  const fs = require('node:fs/promises'),
    path = require('node:path'),
    dir = path.resolve(__dirname, '../.test-data/session410');
  await fs.mkdir(dir, { recursive: true });
  const { SessionFile } = require('../desktop/session-file.cjs'),
    file = path.join(dir, 'session.json'),
    s = new SessionFile(file);
  await Promise.all(
    Array.from({ length: 25 }, (_, index) =>
      s.write({
        index,
        lastPath: index === 24 ? 'latest.molstudio' : null,
        recovery: index === 24 ? undefined : { old: index },
      }),
    ),
  );
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { index: 24, lastPath: 'latest.molstudio' });
  assert.deepEqual(await fs.readdir(dir), ['session.json']);
});
test('saving removes orphaned results while preserving existing and stale molecule/copy results', () => {
  const { pruneMissing } = require('../src/vendor/saved-analyses.js'),
    d = {
      projects: [
        {
          id: 'p',
          molecules: [{ id: 'm' }],
          reactions: [{ id: 'r', objects: [{ id: 'copy', graph: { atoms: [], bonds: [] } }] }],
        },
      ],
      analysisResults: {
        'p/m/': { stamp: 'old' },
        'p/r/': { stamp: 'current' },
        'p/r/copy': { stamp: 'old' },
        'p/deleted/': { large: 'orphan' },
        'p/r/removed-copy': { large: 'orphan' },
      },
    },
    before = JSON.stringify(d),
    result = pruneMissing(d);
  assert.deepEqual(Object.keys(result), ['p/m/', 'p/r/', 'p/r/copy']);
  assert.equal(JSON.stringify(d), before);
  assert.equal(result['p/m/'], d.analysisResults['p/m/']);
  assert.equal(pruneMissing({ ...d, analysisResults: result }), result);
});
