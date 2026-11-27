const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { readCompletion } = require('../desktop/ai-runtime.cjs'),
  { runAssistant } = require('../desktop/ai-reactions.cjs');
const base = () => ({
  context: 'facts',
  problem: { state: null, targets: ['CO'] },
  knowledge: { version: 'test', cards: [] },
  candidates: [
    {
      id: 'c1',
      kind: 'known',
      mode: 'mechanism',
      preview: { notes: [] },
      checks: { electrons: true },
      assessmentInput: { id: 'c1' },
    },
  ],
});
function runtime(complete, limit = 3) {
  return {
    config: { mode: 'local', maxCalls: limit },
    emit: () => {},
    withJob: async (id, work) => work(new AbortController().signal),
    complete,
  };
}
test('streamed UTF8 output is assembled; reasoning is never returned as result text', async () => {
  const parts = [
    { choices: [{ delta: { reasoning_content: 'private reasoning trace' } }] },
    { choices: [{ delta: { content: '{"ok":"ä' } }] },
    { choices: [{ delta: { content: 'ö"}' }, finish_reason: 'stop' }] },
    { choices: [], usage: { completion_tokens: 42 } },
  ];
  const bytes = Buffer.from(
    parts.map(p => 'data: ' + JSON.stringify(p) + '\r\n\r\n').join('') + 'data: [DONE]\r\n\r\n',
  );
  const stream = new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.subarray(i, i + 3));
        c.close();
      },
    }),
    phases = [];
  const r = await readCompletion(
    new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
    new AbortController().signal,
    p => phases.push(p.phase),
  );
  assert.deepEqual(JSON.parse(r.choices[0].message.content), { ok: 'äö' });
  assert.equal(r.usage.completion_tokens, 42);
  assert(!JSON.stringify(r).includes('private reasoning'));
  assert(phases.length);
});
test('interrupted and malformed streaming responses cannot become a passed model check', async () => {
  for (const text of ['data: {"choices":[{"delta":{"content":"{}"}}]}\n\n', 'data: invalid\n\n'])
    await assert.rejects(
      readCompletion(
        new Response(text, { headers: { 'content-type': 'text/event-stream' } }),
        new AbortController().signal,
      ),
    );
});
test('provider failure preserves certified candidates with open AI status', async () => {
  const r = await runAssistant({
    runtime: runtime(async () => {
      throw Object.assign(Error('Provider unavailable'), { code: 'provider-503' });
    }),
    chem: async () => base(),
    cancelChem: () => {},
    request: { items: [] },
  });
  assert.equal(r.status, 'partial');
  assert.equal(r.candidates[0].checks.plausibility, 'not-assessed');
  assert.equal(r.assistant.failure.code, 'provider-503');
});
test('output limit gets one compact retry within the saved request limit', async () => {
  let n = 0;
  const modes = [];
  const r = await runAssistant({
    runtime: runtime(async (m, s, o) => {
      modes.push(o.compact);
      if (!n++) throw Object.assign(Error('short output'), { code: 'output-limit' });
      return {
        value: { verdicts: [{ id: 'c1', plausible: true, reason: 'Passend', missingConditions: [] }], note: '' },
        usage: {},
      };
    }),
    chem: async () => base(),
    cancelChem: () => {},
    request: { items: [] },
  });
  assert.deepEqual(modes, [false, true]);
  assert.equal(r.assistant.calls, 2);
  assert.equal(r.assistant.retries, 1);
  assert.equal(r.status, 'matched');
});
test('wrong IDs cannot replace real candidate checks even after retry', async () => {
  const r = await runAssistant({
    runtime: runtime(
      async () => ({
        value: { verdicts: [{ id: 'invented', plausible: true, reason: 'wrong', missingConditions: [] }], note: '' },
        usage: {},
      }),
      2,
    ),
    chem: async () => base(),
    cancelChem: () => {},
    request: { items: [] },
  });
  assert.equal(r.candidates[0].checks.plausibility, 'not-assessed');
  assert.equal(r.assistant.calls, 2);
});
test('bounded search explores the second branch when the first is a dead end', async () => {
  const b = base();
  b.candidates = [];
  b.problem.state = 'root';
  const chem = async r => {
    if (r.action === 'aiPrepare') return b;
    if (r.action === 'aiNextMoves') {
      if (r.state === 'dead') return { generated: 0, candidates: [] };
      return {
        generated: 2,
        candidates:
          r.state === 'root'
            ? [
                { id: 'a', state: 'dead', kind: 'step', moves: [], distance: 0 },
                { id: 'b', state: 'useful', kind: 'step', moves: [], distance: 0.1 },
              ]
            : [{ id: 'c', state: 'target', kind: 'step', moves: [], distance: 0, reached: true }],
      };
    }
    return {
      accepted: true,
      preview: {
        steps: [{ label: 'Executed', electronValidation: { states: { before: 'B', after: 'A' } } }],
        notes: [],
      },
    };
  };
  const ai = runtime(async messages => {
    const data = JSON.parse(messages[1].content);
    if (data.candidates[0].id === 'a')
      return { value: { rankedIds: ['a', 'b'], reason: 'candidate steps' }, usage: {} };
    if (data.candidates[0].id === 'c') return { value: { rankedIds: ['c'], reason: 'next step' }, usage: {} };
    return {
      value: {
        verdicts: [
          { id: data.candidates[0].id, plausible: true, reason: 'complete path assessed', missingConditions: [] },
        ],
        note: '',
      },
      usage: {},
    };
  }, 6);
  const r = await runAssistant({ runtime: ai, chem, cancelChem: () => {}, request: { items: [] } });
  assert.equal(r.status, 'matched');
  assert.equal(r.candidates[0].kind, 'ai-electron-path');
  assert.equal(r.assistant.calls, 3);
});
test('structure review cannot invent atom IDs or overwrite deterministic data', async () => {
  const ai = runtime(async () => ({
    value: {
      summary: 'Hint',
      observations: [{ category: 'stereo', text: 'Check', atoms: ['made-up'] }],
      questions: [],
    },
    usage: {},
  }));
  await assert.rejects(
    runAssistant({
      runtime: ai,
      chem: async () => ({
        atomIds: ['real'],
        validation: { valid: true },
        knowledge: { context: '', cards: [] },
        description: { formula: 'CH4' },
      }),
      cancelChem: () => {},
      request: { task: 'structure-review', graph: {} },
    }),
    /ungültige Strukturdaten/,
  );
});

test('invalid formal structures never trigger an LLM request', async () => {
  let calls = 0;
  const b = base();
  b.issues = [{ code: 'structure', message: 'invalid water atom' }];
  b.status = 'incomplete';
  const r = await runAssistant({
    runtime: runtime(async () => {
      calls++;
      throw Error('unexpected');
    }),
    chem: async () => b,
    cancelChem: () => {},
    request: { items: [] },
  });
  assert.equal(calls, 0);
  assert.equal(r.status, 'incomplete');
});
