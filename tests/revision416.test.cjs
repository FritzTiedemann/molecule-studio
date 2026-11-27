const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs/promises');
const D = require('../src/vendor/engine');
require('../src/vendor/flow-geometry');
const C = require('../src/vendor/cycle-layout'),
  A = require('../src/vendor/annotations');
const graph = () => ({ atoms: [{ id: 'o', element: 'O', x: 0, y: 0, displayHs: 2 }], bonds: [] });
test('A manual cycle is explicitly unverified, editable, independently cloned and its two return arrows do not overlap', () => {
  const g = graph(),
    r = C.build(null, [
      { graph: g, name: 'A' },
      { graph: g, name: 'B' },
    ]);
  assert.equal(r.mechanism.verified, false);
  assert.equal(r.objects.filter(o => o.kind === 'molecule').length, 2);
  const arrows = r.objects.filter(o => o.type === 'arrow');
  assert.equal(arrows.length, 2);
  assert(Math.abs(arrows[0].x - arrows[1].x) > 20);
  r.objects.find(o => o.graph).graph.atoms[0].element = 'N';
  assert.equal(g.atoms[0].element, 'O');
  assert(D.reactionSVG(r).includes('Neuer Umsatz'));
});
test('An automatic cycle rejects a merely unchanged or consumed catalyst', () => {
  for (const status of ['unchanged', 'consumed'])
    assert.throws(() => C.build({ steps: [{}], catalystChecks: [{ status }] }), /regenerierter/);
});
test('Calculated delta suggestions omit remote alkyl sites and survive fresh-copy atom remapping', () => {
  const g = {
    atoms: [
      { id: 'c', element: 'C', x: 0, y: 0, displayHs: 3 },
      { id: 'o', element: 'O', x: 40, y: 0, displayHs: 1 },
    ],
    bonds: [{ id: 'b', a: 'c', b: 'o', order: 1 }],
  };
  g.presentation = {
    partialCharges: {
      visible: true,
      stamp: A.stamp(g),
      values: { c: 0.1, o: -0.4 },
      eligible: ['o'],
      hydrogenValues: { o: [0.2] },
    },
  };
  let svg = D.graphSVG(g);
  assert.equal((svg.match(/class="partial-charge"/g) || []).length, 1);
  const copy = D.freshGraph(g);
  assert.equal(copy.presentation.partialCharges.eligible[0], copy.atoms[1].id);
  assert.deepEqual(copy.presentation.partialCharges.hydrogenValues[copy.atoms[1].id], [0.2]);
  assert.equal((D.graphSVG(copy).match(/class="partial-charge"/g) || []).length, 1);
});
test('Higher AI token limits and 32k local context persist without silently activating the assistant', async () => {
  const { AIRuntime } = require('../desktop/ai-runtime.cjs'),
    dir = path.resolve(__dirname, '../.test-data/416-unit/budget-' + Date.now()),
    args = { dataDir: dir, resourceRoot: path.resolve(__dirname, '..'), safeStorage: {}, test: true };
  const r = new AIRuntime(args);
  await r.init();
  await r.configure({ mode: 'off', maxTokens: 65536, contextTokens: 32768 });
  const reopened = new AIRuntime(args);
  const status = await reopened.init();
  assert.equal(status.maxTokens, 65536);
  assert.equal(status.contextTokens, 32768);
  assert.equal(status.enabled, false);
  await fs.rm(dir, { recursive: true });
});

test('Unproven catalytic participation gets a full-path proposal and cannot become a matched cycle on AI opinion alone', async () => {
  const { runAssistant } = require('../desktop/ai-reactions.cjs');
  const calls = [];
  const base = {
    context: 'facts',
    problem: { state: 'root', targets: ['CO'], description: {} },
    knowledge: { version: 'test', cards: [] },
    candidates: [
      {
        id: 'c1',
        kind: 'known',
        mode: 'mechanism',
        preview: { notes: [] },
        checks: { electrons: true },
        catalystChecks: [{ status: 'unchanged' }],
        assessmentInput: { id: 'c1' },
      },
    ],
  };
  const runtime = {
    config: { mode: 'local', maxCalls: 3 },
    emit: () => {},
    withJob: async (id, f) => f(new AbortController().signal),
    complete: async messages => {
      const data = JSON.parse(messages[1].content);
      if (data.candidates)
        return {
          value: {
            verdicts: data.candidates.map(c => ({
              id: c.id,
              plausible: true,
              reason: 'Hypothesis',
              missingConditions: [],
            })),
            note: '',
          },
          usage: {},
        };
      return { value: { status: 'proposal', notes: [], steps: [] }, usage: {} };
    },
  };
  const chem = async r => {
    calls.push(r.action);
    if (r.action === 'aiPrepare') return base;
    if (r.action === 'aiCompile')
      return {
        accepted: true,
        catalystChecks: [{ status: 'unchanged' }],
        preview: { notes: [], steps: [{ label: 'A', electronValidation: { states: {} } }] },
      };
    throw Error('Unexpected search');
  };
  const r = await runAssistant({ runtime, chem, cancelChem: () => {}, request: { items: [] } });
  assert.equal(r.status, 'partial');
  assert(calls.includes('aiCompile'));
  assert(!calls.includes('aiNextMoves'));
  assert(r.candidates.every(c => c.checks.catalysis === false));
  assert.match(r.summary, /Katalysators/);
});

test('Large manual cycle states stay separate rather than colliding at two-node layouts', () => {
  const g = {
    atoms: [
      { id: 'a', element: 'C', x: 0, y: 0 },
      { id: 'b', element: 'C', x: 950, y: 950 },
    ],
    bonds: [],
  };
  const r = C.build(null, [{ graph: g }, { graph: g }]);
  const [a, b] = r.objects.filter(o => o.kind === 'molecule').map(o => D.objectBounds(o));
  assert(a.y + a.h < b.y || b.y + b.h < a.y || a.x + a.w < b.x || b.x + b.w < a.x);
});
