const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
const D = (global.ChemDraw = require('../src/vendor/engine.js'));
require('../src/vendor/flow-geometry.js');
require('../src/vendor/scene-joints.js');
require('../src/vendor/scene-insertion.js');
const J = global.StudioJoints,
  I = global.StudioSceneInsertion;
const { ManagedStorage } = require('../desktop/storage.cjs'),
  { runAssistant } = require('../desktop/ai-reactions.cjs');
const graph = { atoms: [{ id: 'a', element: 'O', x: 0, y: 0, explicitHs: 2, noImplicit: true }], bonds: [] };
test('schema captions preserve old visibility; hidden text leaves identity intact and is absent from export/bounds', () => {
  const o = { id: 'm', kind: 'molecule', name: 'Water', graph, x: 0, y: 0 },
    r = { objects: [o] };
  assert(!D.reactionSVG(r).includes('molecule-caption'));
  const centerY = J.ports(o)[1].y;
  o.showLabel = true;
  assert.equal(J.ports(o)[1].y, centerY);
  assert(D.reactionSVG(r).includes('Water'));
  const bounds = D.objectBounds(o),
    original = JSON.stringify(o.graph);
  o.showLabel = false;
  assert(!D.reactionSVG(r).includes('Water'));
  assert.equal(bounds.h - D.objectBounds(o).h, 34);
  assert.equal(o.name, 'Water');
  assert.equal(JSON.stringify(o.graph), original);
  o.label = '<script>';
  delete o.showLabel;
  assert(D.reactionSVG(r).includes('&lt;script&gt;'));
});
test('all draggable schema symbols snap without moving existing drawings; preview and committed coordinates agree', () => {
  for (const type of I.types) {
    const r = { objects: [{ id: 'm', kind: 'molecule', graph, x: 0, y: 0 }], joints: [] },
      original = JSON.stringify(r),
      target = J.ports(r.objects[0])[1],
      free = I.plan(r, type, { x: 0, y: 0 }, { docking: false }),
      left = J.ports(free.scene.objects.at(-1))[0],
      point = { x: target.x - left.x, y: target.y - left.y };
    const a = I.plan(r, type, point),
      b = I.plan(r, type, point, { id: 'final' });
    assert(a.hit, type);
    assert.equal(a.scene.joints.length, 1);
    assert.equal(a.scene.objects[1].x, b.scene.objects[1].x);
    assert.equal(a.scene.objects[1].y, b.scene.objects[1].y);
    assert.equal(JSON.stringify(r), original);
    if (type === 'resonance') assert(!a.scene.objects[0].role);
    else if (type !== 'plus') assert.equal(a.scene.objects[0].role, type === 'retro' ? 'product' : 'reactant');
    for (const options of [{ docking: false }, { alt: true }]) assert.equal(I.plan(r, type, point, options).hit, null);
  }
});
test('publication line caps and distinct hash geometry are applied without changing chemistry', () => {
  const g = {
      atoms: [
        { id: 'a', element: 'C', x: 0, y: 0 },
        { id: 'b', element: 'O', x: 64, y: 0 },
      ],
      bonds: [{ id: 'b', a: 'a', b: 'b', order: 1 }],
    },
    before = JSON.stringify(g);
  assert(D.graphSVG(g, { renderStyle: { cap: 'butt' } }).includes('stroke-linecap="butt"'));
  g.bonds[0].style = 'hash';
  const a = D.graphSVG(g, { renderStyle: { hashSpacing: 4.8, wedgeWidth: 4.5 } }),
    b = D.graphSVG(g, { renderStyle: { hashSpacing: 7, wedgeWidth: 6 } });
  assert.notEqual(a, b);
  delete g.bonds[0].style;
  assert.equal(JSON.stringify(g), before);
});
async function fixture() {
  const base = path.resolve(__dirname, '../.test-data/storage47');
  await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, 'case-'));
  return new ManagedStorage(root, { cacheBytes: 100, historyBytes: 80, cacheAge: 10000, historyAge: 10000 });
}
async function write(s, n, bytes, age = 0) {
  const p = path.join(s.root, n);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, Buffer.alloc(bytes));
  if (age) await fs.utimes(p, new Date(Date.now() - age), new Date(Date.now() - age));
  return p;
}
test('cache and history limits remove old/raw files while keeping projects, recovery, keys and model', async () => {
  const s = await fixture();
  for (const n of ['project.molstudio', 'session.json', 'reaction-assistant.json', 'reaction-local/pack/model.gguf'])
    await write(s, n, 140);
  await write(s, 'cache/new.json', 70);
  await write(s, 'cache/older.json', 50, 1000);
  await write(s, 'cache/stale.json', 10, 20000);
  await write(s, 'cache/raw.cube', 20);
  await write(s, 'history/new/a.json', 50);
  await write(s, 'history/old/b.json', 50, 1000);
  await s.maintain();
  assert.equal((await s.status()).cacheBytes, 70);
  assert.equal((await s.status()).historyBytes, 50);
  await s.maintain({ clearCache: true });
  assert.equal((await s.status()).cacheBytes, 0);
  for (const n of ['project.molstudio', 'session.json', 'reaction-assistant.json', 'reaction-local/pack/model.gguf'])
    assert.equal((await fs.stat(path.join(s.root, n))).size, 140);
});
test('active scratch survives maintenance but is immediately removed on job completion', async () => {
  const s = await fixture(),
    dir = await s.job();
  await fs.writeFile(path.join(dir, 'raw.log'), 'temporary');
  await assert.rejects(s.maintain({ clearCache: true }), /Berechnungen/);
  assert((await fs.stat(dir)).isDirectory());
  await s.finish(dir);
  await assert.rejects(fs.stat(dir), { code: 'ENOENT' });
  const stale = await write(s, 'work/old/crash.dat', 3);
  await s.maintain({ startup: true });
  await assert.rejects(fs.stat(stale), { code: 'ENOENT' });
});
test('cleanup refuses outside paths and does not follow a cache junction', async () => {
  const s = await fixture(),
    outside = path.join(path.dirname(s.root), 'outside-' + path.basename(s.root));
  await fs.mkdir(outside);
  const sentinel = path.join(outside, 'keep.txt');
  await fs.writeFile(sentinel, 'keep');
  await assert.rejects(s.erase(outside), /Pfad/);
  await fs.symlink(outside, path.join(s.root, 'cache'), 'junction');
  await s.maintain({ clearCache: true });
  assert.equal(await fs.readFile(sentinel, 'utf8'), 'keep');
});
const ai = value => ({
  config: { mode: 'local', maxCalls: 3 },
  emit: () => {},
  withJob: async (id, fn) => fn(new AbortController().signal),
  complete: async () => ({ value, usage: {} }),
});
test('name review cannot overrule an independent mismatch or mark an unparsed alternative as verified', async () => {
  const result = await runAssistant({
    runtime: ai({ verdict: 'consistent', reason: 'model says yes', alternatives: ['wrong'] }),
    chem: async r =>
      r.action === 'aiNameContext'
        ? { description: {}, nameChecks: [{ status: 'mismatch' }] }
        : [{ name: 'wrong', verified: false }],
    cancelChem: () => {},
    request: { task: 'name-review', graph: {} },
  });
  assert.equal(result.verdict, 'concern');
  assert.equal(result.alternatives[0].verified, false);
  assert(!('name' in result));
});
test('name review rejects undeclared fields and oversized name suggestions', async () => {
  for (const value of [
    { verdict: 'consistent', reason: 'ok', alternatives: [], name: 'injected' },
    { verdict: 'consistent', reason: 'ok', alternatives: ['X'.repeat(501)] },
  ])
    await assert.rejects(
      runAssistant({
        runtime: ai(value),
        chem: async () => ({ description: {}, nameChecks: [] }),
        cancelChem: () => {},
        request: { task: 'name-review', graph: {} },
      }),
      /Format/,
    );
});
