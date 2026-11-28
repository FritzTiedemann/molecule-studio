// "Alle Suchen" (5.7.0): rules and reaction model are prepared together, the assistant assesses every route and then
// orders the plausible ones; the first one is the most likely. A broken ranking keeps the order and says why.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { runAssistant } = require('../desktop/ai-reactions.cjs');
const candidate = id => ({
  id,
  kind: id,
  mode: 'mechanism',
  preview: { notes: [] },
  checks: { electrons: true },
  assessmentInput: { id },
});
const base = () => ({
  context: 'facts',
  problem: { state: null, targets: ['CO'] },
  knowledge: { version: 'test', cards: [] },
  candidates: [candidate('rule-1'), candidate('model-0')],
  modelSearch: { summary: 'ok', routes: 1 },
});
const runtime = complete => ({
  config: { mode: 'local', maxCalls: 4 },
  emit: () => {},
  withJob: async (id, work) => work(new AbortController().signal),
  complete,
});
const verdicts = {
  value: {
    verdicts: [
      { id: 'rule-1', plausible: true, reason: 'gut', missingConditions: [] },
      { id: 'model-0', plausible: true, reason: 'auch gut', missingConditions: [] },
    ],
    note: '',
  },
  usage: {},
};

test('all searches: the model routes are requested and the ranking puts the most likely route first', async () => {
  const asked = [];
  const r = await runAssistant({
    runtime: runtime(async (messages, schema) =>
      schema.properties.rankedIds
        ? { value: { rankedIds: ['model-0', 'rule-1'], reason: 'Modellweg passt besser' }, usage: {} }
        : verdicts,
    ),
    chem: async request => {
      asked.push(request);
      return base();
    },
    cancelChem: () => {},
    request: { items: [], includeModel: true, thorough: true },
  });
  assert.equal(asked[0].includeModel, true);
  assert.equal(asked[0].thorough, true);
  assert.deepEqual(
    r.candidates.map(c => c.id),
    ['model-0', 'rule-1'],
  );
  assert.equal(r.ranking.first, 'model-0');
  assert.equal(r.ranking.reason, 'Modellweg passt besser');
  assert.equal(r.modelSearch.routes, 1);
});

test('all searches: a ranking with a missing or invented id keeps the order and names the problem', async () => {
  const r = await runAssistant({
    runtime: runtime(async (messages, schema) =>
      schema.properties.rankedIds ? { value: { rankedIds: ['invented', 'rule-1'], reason: 'x' }, usage: {} } : verdicts,
    ),
    chem: async () => base(),
    cancelChem: () => {},
    request: { items: [], includeModel: true },
  });
  assert.deepEqual(
    r.candidates.map(c => c.id),
    ['rule-1', 'model-0'],
  );
  assert.equal(r.ranking.first, null);
});

test('the assistant search alone neither requests the model nor ranks', async () => {
  const asked = [];
  let ranked = false;
  const r = await runAssistant({
    runtime: runtime(async (messages, schema) => {
      if (schema.properties.rankedIds) ranked = true;
      return verdicts;
    }),
    chem: async request => {
      asked.push(request);
      return base();
    },
    cancelChem: () => {},
    request: { items: [] },
  });
  assert.equal(asked[0].includeModel, false);
  assert.equal(ranked, false);
  assert.equal(r.ranking, null);
});
