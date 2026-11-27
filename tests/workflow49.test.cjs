const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path');
global.StudioBonding = require('../src/vendor/bonding.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.ChemDraw = require('../src/vendor/engine.js');
require('../src/vendor/scene-joints.js');
require('../src/vendor/flow-geometry.js');
const A = require('../src/vendor/schema-arrange.js'),
  H = require('../src/vendor/mechanism-highlights.js'),
  { Queue } = require('../src/vendor/task-queue.js'),
  { ManagedStorage } = require('../desktop/storage.cjs');
const graph = () => ({ atoms: [{ id: 'a', element: 'O', x: 0, y: 0, explicitHs: 2, noImplicit: true }], bonds: [] });
const molecule = (id, x, y = 0) => ({ id, kind: 'molecule', graph: graph(), x, y, scale: 1 });
test('already arranged schema stays byte-identical; source and graphs never mutate', () => {
  const scene = { objects: [molecule('a', 0), molecule('b', 300)], joints: [] },
    before = JSON.stringify(scene),
    result = A.plan(scene);
  assert.equal(result.moves.length, 0);
  assert.equal(JSON.stringify(scene), before);
  assert.deepEqual(result.scene, scene);
});
test('only overlapping groups move while protected positions stay fixed', () => {
  const scene = {
      objects: [{ ...molecule('a', 0), layoutLocked: true }, molecule('b', 0), molecule('c', 600)],
      joints: [],
    },
    r = A.plan(scene);
  assert.equal(r.scene.objects[0].x, 0);
  assert.equal(r.scene.objects[0].y, 0);
  assert.equal(r.scene.objects[2].x, 600);
  assert.equal(r.moves.length, 1);
  assert.equal(r.unresolved.length, 0);
  assert.deepEqual(r.scene.objects[1].graph, scene.objects[1].graph);
});
test('selection boundary and locked overlaps are respected and disclosed', () => {
  const scene = {
      objects: [
        { ...molecule('a', 0), layoutLocked: true },
        { ...molecule('b', 0), layoutLocked: true },
        molecule('c', 0),
      ],
      joints: [],
    },
    r = A.plan(scene, { scope: 'selection', selected: ['c'] });
  assert(r.unresolved.length);
  assert.deepEqual(r.scene.objects.slice(0, 2), scene.objects.slice(0, 2));
  assert(r.moves.length);
});
test('docked subgraphs and electron references are kept as units', () => {
  const scene = {
      objects: [molecule('a', 0), molecule('b', 0), molecule('c', 0)],
      joints: [{ a: { objectId: 'a', port: 1 }, b: { objectId: 'b', port: 0 } }],
    },
    r = A.plan(scene, { selected: ['a'], scope: 'selection' });
  const delta = id => {
    const old = scene.objects.find(o => o.id === id),
      next = r.scene.objects.find(o => o.id === id);
    return [next.x - old.x, next.y - old.y];
  };
  assert.deepEqual(delta('a'), delta('b'));
  assert.deepEqual(delta('c'), [0, 0]);
  assert.deepEqual(r.scene.joints, scene.joints);
});
test('mechanism color overlay is reversible and leaves original and manual markings unchanged', () => {
  const g = graph(),
    scene = {
      showMechanismHighlights: true,
      objects: [
        { id: 'm', kind: 'molecule', graph: g },
        { id: 'f', flow: { start: { objectId: 'm', atom: 'a' }, end: { objectId: 'm', atom: 'a' } } },
      ],
    },
    before = JSON.stringify(scene);
  const r = H.decorate(scene);
  assert.equal(r.objects[0].graph.atoms[0].highlightSource, 'mechanism');
  assert.equal(JSON.stringify(scene), before);
  scene.showMechanismHighlights = false;
  assert.equal(H.decorate(scene), scene);
  scene.showMechanismHighlights = true;
  g.atoms[0].highlightColor = '#ff0000';
  assert.equal(H.decorate(scene).objects[0].graph.atoms[0].highlightColor, '#ff0000');
});
test('queue serializes actual work, cancels pending work without executing it and bounds results', async () => {
  let running = 0,
    max = 0,
    executed = [];
  const q = new Queue(
    async row => {
      max = Math.max(max, ++running);
      executed.push(row.id);
      await new Promise(r => setTimeout(r, 3));
      running--;
      return { id: row.id };
    },
    { maxResults: 2 },
  );
  const a = q.submit('x', { requestId: 'a' }, {}, 'A'),
    b = q.submit('x', { requestId: 'b' }, {}, 'B'),
    c = q.submit('x', { requestId: 'c' }, {}, 'C');
  const cancelled = assert.rejects(b.promise, /abgebrochen/);
  q.cancel('b');
  await Promise.all([a.promise, c.promise, cancelled]);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(max, 1);
  assert.deepEqual(executed, ['a', 'c']);
  assert(q.rows.length <= 2);
});
test('changed source is rejected and a full queue reports a useful error', async () => {
  let release;
  const q = new Queue(async () => new Promise(r => (release = r)), { matches: () => false, maxPending: 1 });
  const task = q.submit('x', { requestId: 'a' }, {}, 'A'),
    failed = assert.rejects(task.promise, /verändert/);
  assert.throws(() => q.submit('x', { requestId: 'b' }, {}, 'B'), /voll/);
  release({ value: 1 });
  await failed;
  assert.equal(q.rows[0].status, 'stale');
});
test('maintenance and starting scratch jobs are serialized to protect live data', async () => {
  const parent = path.resolve(__dirname, '../.test-data/storage49');
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'case-')),
    storage = new ManagedStorage(root);
  for (let i = 0; i < 20; i++) {
    const cleanup = storage.maintain(),
      job = storage.job();
    await cleanup;
    const dir = await job;
    await fs.writeFile(path.join(dir, 'keep'), 'live');
    await storage.maintain();
    assert.equal(await fs.readFile(path.join(dir, 'keep'), 'utf8'), 'live');
    await storage.finish(dir);
  }
  assert.equal((await storage.status()).workBytes, 0);
});

test('chemistry and assistant lanes can run together while same-lane work stays serial', async () => {
  let active = new Set(),
    overlap = false;
  const q = new Queue(
    async row => {
      assert(!active.has(row.action));
      active.add(row.action);
      if (active.size === 2) overlap = true;
      await new Promise(r => setTimeout(r, 8));
      active.delete(row.action);
      return row.id;
    },
    { maxConcurrent: 2, lane: r => r.action },
  );
  const requests = ['chem', 'chem', 'ai', 'ai'].map((a, i) => q.submit(a, { requestId: String(i) }, {}, a).promise);
  await Promise.all(requests);
  assert(overlap);
});

test('row cleanup keeps an unconnected product on its original reaction-arrow side', () => {
  const p = molecule('p', 180),
    scene = {
      objects: [
        { ...molecule('fixed', 180), layoutLocked: true },
        p,
        { id: 'arrow', kind: 'symbol', type: 'arrow', x: 0, y: 0, x2: 200, y2: 0, layoutLocked: true },
      ],
      joints: [],
    },
    r = A.plan(scene, { mode: 'row', scope: 'selection', selected: ['p'] });
  const next = r.scene.objects.find(o => o.id === 'p'),
    box = global.ChemDraw.objectBounds(next);
  assert(box.x + box.w / 2 > 100);
  assert.deepEqual(next.graph, p.graph);
});
