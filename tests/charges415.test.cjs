const test = require('node:test'),
  assert = require('node:assert/strict'),
  A = require('../src/vendor/annotations'),
  P = require('../src/vendor/presentation'),
  D = require('../src/vendor/engine'),
  { runAssistant } = require('../desktop/ai-reactions.cjs');
require('../src/vendor/flow-geometry');
const graph = () => ({ atoms: [{ id: 'o', element: 'O', x: 0, y: 0, displayHs: 2 }], bonds: [] });
test('Partial labels preserve chemical state, export bounds and stale computed values; manual labels can coexist with formal charges', () => {
  const g = graph();
  g.atoms[0].charge = -1;
  g.atoms[0].displayHs = 1;
  const chem = JSON.stringify(g.atoms);
  g.presentation = { partialCharges: { visible: true, values: { o: -0.5 }, stamp: A.stamp(g) } };
  assert.match(D.graphSVG(g), /δ−/);
  assert.equal(JSON.stringify(g.atoms), chem);
  g.atoms[0].charge = 0;
  assert(!D.graphSVG(g).includes('δ−'));
  g.presentation.partialCharges.manual = { o: '+' };
  assert.match(D.graphSVG(g), /δ\+/);
  g.presentation.partialCharges.visible = false;
  assert(!D.graphSVG(g).includes('partial-charge'));
});
test('A copied drawing remaps only current computed charges, never resurrects a stale charge map', () => {
  for (const stale of [false, true]) {
    const g = graph();
    g.presentation = { partialCharges: { stamp: A.stamp(g), visible: true, values: { o: -0.8 } } };
    if (stale) g.atoms[0].charge = -1;
    const copy = D.freshGraph(g);
    assert.equal(D.graphSVG(copy).includes('δ−'), !stale);
  }
});
test('A flow certificate determines one-electron versus two-electron arrow shapes after scene sync', () => {
  const g = graph();
  g.atoms.push({ id: 'h', element: 'H', x: 50, y: 0 });
  const r = {
    objects: [
      { id: 'm', kind: 'molecule', graph: g, x: 0, y: 0 },
      {
        id: 'f',
        kind: 'symbol',
        type: 'electron',
        flow: { start: { objectId: 'm', atom: 'o' }, end: { objectId: 'm', atom: 'h' }, electrons: 1 },
      },
    ],
  };
  global.StudioFlow.sync(r);
  assert.equal(r.objects[1].type, 'fishhook');
  r.objects[1].flow.electrons = 2;
  global.StudioFlow.sync(r);
  assert.equal(r.objects[1].type, 'electron');
});
test('AI polarity selection cannot add unsupported atom IDs or fabricated charge signs', async () => {
  const data = {
      atoms: [
        { id: 'a', value: -0.4 },
        { id: 'b', value: 0.001 },
      ],
    },
    ctx = { atomIds: ['a', 'b'], description: {} };
  const runtime = {
    config: { maxCalls: 1, mode: 'local' },
    withJob: async (_, fn) => fn(new AbortController().signal),
    complete: async () => ({ value: { summary: 'Polar', approvedAtoms: ['b'] }, usage: {} }),
    emit: () => {},
  };
  await assert.rejects(
    runAssistant({
      runtime,
      chem: async r => (r.action === 'partialCharges' ? data : ctx),
      cancelChem: () => {},
      request: { task: 'polarity-review', graph: {} },
    }),
    /unbelegte/,
  );
});
