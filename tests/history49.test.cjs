const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { History, scope } = require('../src/vendor/document-history.js');
const copy = x => JSON.parse(JSON.stringify(x));
const document = () => ({
  formatVersion: 3,
  projects: [
    {
      id: 'p',
      molecules: [
        { id: 'a', name: 'A', graph: { atoms: [], bonds: [] } },
        { id: 'b', name: 'B', graph: { atoms: [], bonds: [] } },
      ],
      reactions: [{ id: 'r', objects: [], joints: [] }],
    },
  ],
  settings: { style: 'acs' },
});
const a = scope('p', 'molecule', 'a'),
  b = scope('p', 'molecule', 'b'),
  r = scope('p', 'schema', 'r');
function edit(h, d, key, fn, label = 'edit') {
  const next = copy(d);
  fn(next);
  h.record(d, next, label, key);
  return next;
}
test('molecule history jumps preserve another molecule and restore all skipped steps with redo', () => {
  const h = new History();
  let d = document();
  d = edit(h, d, a, x => (x.projects[0].molecules[0].name = 'A1'), 'first');
  d = edit(h, d, b, x => (x.projects[0].molecules[1].name = 'B1'));
  d = edit(h, d, a, x => (x.projects[0].molecules[0].name = 'A2'), 'second');
  assert.equal(h.past(a).length, 2);
  d = h.apply(d, a, h.past(a)[0].id).document;
  assert.equal(d.projects[0].molecules[0].name, 'A');
  assert.equal(d.projects[0].molecules[1].name, 'B1');
  for (let i = 0; i < 2; i++) d = h.apply(d, a, h.future(a).at(-1).id, true).document;
  assert.equal(d.projects[0].molecules[0].name, 'A2');
  assert.equal(d.projects[0].molecules[1].name, 'B1');
});
test('schema history keeps source molecule and chemical annotations separate', () => {
  const h = new History();
  let d = document();
  d = edit(h, d, r, x => x.projects[0].reactions[0].objects.push({ id: 'arrow', x: 20 }));
  d = edit(h, d, a, x => (x.projects[0].molecules[0].name = 'A1'));
  d = h.apply(d, r, h.past(r).at(-1).id).document;
  assert.equal(d.projects[0].reactions[0].objects.length, 0);
  assert.equal(d.projects[0].molecules[0].name, 'A1');
});
test('multi-document actions remain atomic and refuse to overwrite later dependent edits', () => {
  const h = new History();
  let d = document();
  d = edit(h, d, r, x => {
    x.projects[0].reactions.push({ id: 's1', objects: [] }, { id: 's2', objects: [] });
  });
  d = edit(h, d, scope('p', 'schema', 's2'), x => x.projects[0].reactions[2].objects.push({ id: 'changed' }));
  const original = copy(d);
  assert.throws(() => h.apply(d, r, h.past(r).at(-1).id), /später/);
  assert.deepEqual(d, original);
  d = h.apply(d, scope('p', 'schema', 's2'), h.past(scope('p', 'schema', 's2')).at(-1).id).document;
  d = h.apply(d, r, h.past(r).at(-1).id).document;
  assert.equal(d.projects[0].reactions.length, 1);
});
test('transient hydrogen and CIP updates do not invalidate undo, while branch edits preserve other histories', () => {
  const h = new History();
  let d = document();
  d = edit(h, d, a, x => x.projects[0].molecules[0].graph.atoms.push({ id: 'atom', element: 'C' }));
  d.projects[0].molecules[0].graph.atoms[0].displayHs = 4;
  d.projects[0].molecules[0].graph.atoms[0].cip = '';
  d = h.apply(d, a, h.past(a).at(-1).id).document;
  d = edit(h, d, b, x => (x.projects[0].molecules[1].name = 'B1'));
  assert.equal(h.future(a).length, 1);
  d = h.apply(d, a, h.future(a).at(-1).id, true).document;
  assert.equal(d.projects[0].molecules[0].graph.atoms.length, 1);
});

test('creating a document stays in its own history and can be restored from its origin after undo', () => {
  const h = new History();
  let d = document();
  const created = scope('p', 'molecule', 'c');
  d = edit(h, d, a, x => x.projects[0].molecules.push({ id: 'c', name: 'C', graph: { atoms: [], bonds: [] } }));
  assert.equal(h.past(a).length, 0);
  assert.equal(h.past(created).length, 1);
  d = h.apply(d, created, h.past(created).at(-1).id).document;
  assert(!d.projects[0].molecules.some(m => m.id === 'c'));
  assert.equal(h.future(a).length, 1);
  const restored = h.apply(d, a, h.future(a).at(-1).id, true);
  assert.equal(restored.created.id, 'c');
  assert(restored.document.projects[0].molecules.some(m => m.id === 'c'));
});

test('one continuous property gesture is one reversible step and a return to its origin is a no-op', () => {
  const h = new History();
  let d = document();
  for (let i = 1; i <= 20; i++) {
    const next = copy(d);
    next.settings.ratio = i;
    h.record(d, next, 'ratio', a, 'drag');
    d = next;
  }
  assert.equal(h.past(a).length, 1);
  d = h.apply(d, a, h.past(a).at(-1).id).document;
  assert(!('ratio' in d.settings));
  d = h.apply(d, a, h.future(a).at(-1).id, true).document;
  assert.equal(d.settings.ratio, 20);
  const h2 = new History();
  let x = document(),
    y = copy(x);
  y.settings.style = 'book';
  h2.record(x, y, 'style', a, 'gesture');
  h2.record(y, x, 'style', a, 'gesture');
  assert.equal(h2.past(a).length, 0);
});
