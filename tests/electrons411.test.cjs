const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path');
global.StudioBonding = require('../src/vendor/bonding.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.ChemDraw = require('../src/vendor/engine.js');
const E = (global.ElectronView = require('../src/vendor/electron-view.js'));
test('electron cache distinguishes every typed contact and donor direction', () => {
  const g = {
      atoms: [
        { id: 'a', element: 'N' },
        { id: 'b', element: 'B' },
      ],
      bonds: [{ a: 'a', b: 'b', order: 1 }],
    },
    keys = new Set();
  for (const kind of ['covalent', 'coordinate', 'ionic', 'hydrogen']) {
    g.bonds[0].kind = kind;
    keys.add(E.key(g));
  }
  assert.equal(keys.size, 4);
  g.bonds[0] = { a: 'b', b: 'a', kind: 'coordinate', order: 1 };
  assert(!keys.has(E.key(g)));
});
test('explicit user paths are kept atomically and reserved program metadata cannot be overwritten', async () => {
  const { UserFiles } = require('../desktop/user-files.cjs'),
    dir = path.resolve('.test-data/user-files411');
  await fs.mkdir(dir, { recursive: true });
  await fs.rm(path.join(dir, 'user-files.json'), { force: true });
  const u = new UserFiles(dir);
  await u.init();
  await Promise.all(Array.from({ length: 30 }, (_, i) => u.protect(path.join(dir, 'saved', 'file' + i + '.anything'))));
  const reopened = new UserFiles(dir);
  await reopened.init();
  assert.equal(reopened.paths.size, 30);
  assert(!(await fs.readdir(dir)).some(n => n.endsWith('.pending')));
  await assert.rejects(() => u.protect(path.join(dir, 'session.json')), /reserviert/);
});
test('development or unpacked build cannot launch another installation uninstaller', async () => {
  const { uninstallInfo } = require('../desktop/uninstall.cjs');
  assert.equal((await uninstallInfo(process.execPath, false)).available, false);
  assert.equal((await uninstallInfo(path.resolve('.test-data/no-installer411/Studio.exe'), true)).available, false);
});

test('linear triple bonds and cumulenes have separate parallel rails without transverse closures', () => {
  for (const orders of [
    [1, 3, 1],
    [2, 2],
  ]) {
    const g = {
      atoms: Array.from({ length: orders.length + 1 }, (_, i) => ({ id: 'a' + i, element: 'C', x: i * 40, y: 0 })),
      bonds: orders.map((order, i) => ({ id: 'b' + i, a: 'a' + i, b: 'a' + (i + 1), order })),
    };
    for (const cap of ['butt', 'round']) {
      const svg = ChemDraw.graphSVG(g, { renderStyle: { gap: 6, line: 1.5, cap } });
      assert(!/junction-bevel|bond-junction/.test(svg));
      for (const m of svg.matchAll(
        /class="bond-stroke"[^>]*>|<path d="M([^,]+),([^ ]+) L([^,]+),([^"]+)"[^>]*class="bond-stroke"/g,
      )) {
        if (m[2] !== undefined) assert.equal(Number(m[2]), Number(m[4]));
      }
    }
  }
});
