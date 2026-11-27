const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs/promises'),
  crypto = require('node:crypto');
const { AIRuntime, inside, removeOwned } = require('../desktop/ai-runtime.cjs');
const { judgeAnswer, runAssistant } = require('../desktop/ai-reactions.cjs');
const root = path.resolve(__dirname, '../.test-data/assistant45-unit');
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from('TEST-CIPHER:' + s).reverse(),
  decryptString: b =>
    Buffer.from(b)
      .reverse()
      .toString()
      .replace(/^TEST-CIPHER:/, ''),
};
async function manager(name, fetcher) {
  const folder = path.join(root, name);
  await fs.mkdir(folder, { recursive: true });
  const ai = new AIRuntime({
    dataDir: folder,
    resourceRoot: path.resolve(__dirname, '..'),
    safeStorage: storage,
    fetcher,
    test: true,
  });
  await ai.init();
  return ai;
}
test('fresh opt-in state causes zero requests and rejects inference', async () => {
  let calls = 0;
  const ai = await manager('off-' + Date.now(), async () => {
    calls++;
    throw Error('unexpected request');
  });
  assert.equal(ai.status().mode, 'off');
  assert.equal(ai.status().local.exists, false);
  await assert.rejects(
    ai.withJob('x', () => Promise.resolve()),
    /aktivieren/,
  );
  await assert.rejects(ai.complete([], {}), /ausgeschaltet/);
  await ai.configure({ mode: 'off' });
  assert.equal(calls, 0);
});
test('local activation requires a verified installed package', async () => {
  const ai = await manager('not-installed');
  await assert.rejects(ai.configure({ mode: 'local' }), /installieren/);
  assert.equal(ai.status().enabled, false);
});
test('online key encrypted, never included in public status; off survives restart', async () => {
  const ai = await manager(
    'key-' + Date.now(),
    async () => new Response(JSON.stringify({ data: [{ id: 'test-model' }] }), { status: 200 }),
  );
  const key = 'secret-example-key-45';
  await ai.configure({ mode: 'online', baseUrl: 'http://127.0.0.1:18001/v1', model: 'test', apiKey: key });
  const raw = await fs.readFile(ai.configFile, 'utf8');
  assert(!raw.includes(key));
  assert(!JSON.stringify(ai.status()).includes(key));
  assert.equal(ai.status().online.keyStored, true);
  assert.deepEqual((await ai.testConnection()).models, ['test-model']);
  await ai.configure({ mode: 'off' });
  const again = await manager(path.basename(ai.dataDir));
  assert.equal(again.status().mode, 'off');
  assert(again.status().online.keyStored);
  await again.forgetKey();
  assert(!again.status().online.keyStored);
});
test('lack of Windows key protection has no plaintext fallback', async () => {
  const ai = await manager('no-encryption');
  ai.storage = { isEncryptionAvailable: () => false };
  await assert.rejects(
    ai.configure({ mode: 'online', baseUrl: 'http://127.0.0.1:18001/v1', model: 'm', apiKey: 'secret' }),
    /nicht unverschlüsselt/,
  );
  assert.equal(ai.status().mode, 'off');
});
test('online addresses reject credentials, cleartext and local network', async () => {
  const ai = await manager('urls');
  ai.test = false;
  for (const url of [
    'http://example.org/v1',
    'https://u:secret@example.org/v1',
    'https://127.0.0.1/v1',
    'https://localhost/v1',
    'https://example.org/v1?key=secret',
    'https://example.org:444/v1',
  ])
    await assert.rejects(ai.onlineUrl(url));
});
test('download verifies SHA256, can resume and commits a completed partial', async () => {
  const bytes = Buffer.from('verified-download-45');
  let requests = 0,
    range;
  const ai = await manager('download-' + Date.now(), async (url, opts) => {
    requests++;
    range = opts.headers.Range;
    return new Response(bytes.subarray(5), { status: 206, headers: { 'content-range': 'bytes 5-19/20' } });
  });
  const file = path.join(ai.localRoot, 'staging/model'),
    asset = {
      url: 'https://example.org/model',
      bytes: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    };
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file + '.part', bytes.subarray(0, 5));
  await ai.download(asset, file, new AbortController().signal, () => {});
  assert.equal(range, 'bytes=5-');
  assert.equal((await fs.readFile(file)).toString(), bytes.toString());
  assert.equal(requests, 1);
  await fs.rename(file, file + '.part');
  await ai.download(asset, file, new AbortController().signal, () => {});
  assert.equal(requests, 1);
});
test('wrong checksum never becomes an installed file', async () => {
  const ai = await manager('wrong-hash', async () => new Response(Buffer.from('bad')));
  const file = path.join(ai.localRoot, 'staging/model');
  await assert.rejects(
    ai.download(
      { url: 'https://example.org', bytes: 3, sha256: 'a'.repeat(64) },
      file,
      new AbortController().signal,
      () => {},
    ),
    /Prüfsumme/,
  );
  await assert.rejects(fs.stat(file));
  await assert.rejects(fs.stat(file + '.part'));
});
test('path guard and removal preserve adjacent projects and remove partial files', async () => {
  const ai = await manager('remove-' + Date.now());
  assert(!inside(ai.dataDir, ai.dataDir));
  assert(!inside(ai.dataDir, path.dirname(ai.dataDir)));
  await assert.rejects(removeOwned(ai.dataDir, path.dirname(ai.dataDir)));
  await fs.mkdir(path.join(ai.localRoot, 'staging'), { recursive: true });
  await fs.writeFile(path.join(ai.localRoot, 'staging/model.part'), 'partial');
  const project = path.join(ai.dataDir, 'important.molstudio');
  await fs.writeFile(project, 'preserved');
  ai.localExists = true;
  await ai.remove();
  assert.equal(await fs.readFile(project, 'utf8'), 'preserved');
  await assert.rejects(fs.stat(ai.localRoot));
  assert.equal(ai.status().local.exists, false);
});
test('provider limits, refusal, invalid JSON and incomplete output are explicit failures', async () => {
  const ai = await manager('provider-errors-' + Date.now());
  await ai.configure({
    mode: 'online',
    baseUrl: 'http://127.0.0.1:18001/v1',
    model: 'test',
    apiKey: 'secret',
    maxCalls: 1,
  });
  await assert.rejects(ai.complete([], {}, { used: 1 }), /Anfragelimit/);
  for (const [response, pattern] of [
    [new Response('', { status: 401 }), /abgelehnt/],
    [new Response('', { status: 429 }), /Limit/],
    [
      new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] })),
      /unvollständig/,
    ],
    [new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'no' } }] })), /abgelehnt/],
    [new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] })), /gültiges JSON/],
  ]) {
    ai.fetcher = async () => response;
    await assert.rejects(ai.complete([], {}, { used: 0 }), pattern);
  }
});
test('job cancellation stops a pending model request', async () => {
  const ai = await manager('cancel-' + Date.now());
  await ai.configure({ mode: 'online', baseUrl: 'http://127.0.0.1:18001/v1', model: 'test', apiKey: 'secret' });
  ai.fetcher = async (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(Error('aborted'), { name: 'AbortError' })), {
        once: true,
      });
    });
  const task = ai.withJob('job', signal => ai.complete([], {}, { signal }));
  await new Promise(r => setTimeout(r, 15));
  ai.cancel('job');
  await assert.rejects(task, /abgebrochen/);
  assert.equal(ai.controllers.size, 0);
});
test('model cannot invent, duplicate or omit candidate IDs', () => {
  const correct = { verdicts: [{ id: 'a', plausible: true, reason: 'supported', missingConditions: [] }], note: '' };
  assert(judgeAnswer(correct, ['a']));
  for (const value of [
    { ...correct, verdicts: [] },
    { ...correct, verdicts: [{ ...correct.verdicts[0], id: 'x' }] },
    { ...correct, verdicts: [correct.verdicts[0], correct.verdicts[0]] },
    { ...correct, extra: 'unexpected' },
  ])
    assert.throws(() => judgeAnswer(value, ['a']));
});

test('model objections remain explicit and never become passed plausibility', async () => {
  const runtime = {
    config: { mode: 'local', maxCalls: 1 },
    emit: () => {},
    withJob: async (id, work) => work(new AbortController().signal),
    complete: async () => ({
      value: {
        verdicts: [
          { id: 'c1', plausible: false, reason: 'Unsichere Bedingungen', missingConditions: ['Temperatur prüfen'] },
        ],
        note: 'Einwand',
      },
      usage: {},
    }),
  };
  const chem = async () => ({
    context: '',
    problem: { state: null, targets: ['CO'] },
    candidates: [
      {
        id: 'c1',
        label: 'Referenzweg',
        kind: 'known',
        mode: 'mechanism',
        checks: { electrons: true },
        preview: { notes: [] },
      },
    ],
  });
  const r = await runAssistant({ runtime, chem, cancelChem: () => {}, request: { items: [] } });
  assert.equal(r.status, 'partial');
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].checks.plausibility, 'contested');
  assert.equal(r.candidates[0].assessment.plausible, false);
  assert(r.summary.includes('Einwände'));
});

test('model downloads and API requests never request disk caching', async () => {
  const bytes = Buffer.from('cache-free'),
    opts = [];
  const ai = await manager('no-http-cache-' + Date.now(), async (url, o) => {
    opts.push(o);
    if (url.endsWith('/model')) return new Response(bytes);
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [] }));
    return new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }));
  });
  await ai.download(
    {
      url: 'https://example.org/model',
      bytes: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    },
    path.join(ai.localRoot, 'staging/model'),
    new AbortController().signal,
    () => {},
  );
  await ai.configure({ mode: 'online', baseUrl: 'http://127.0.0.1:18001/v1', model: 'test', apiKey: 'secret' });
  await ai.testConnection();
  await ai.complete([], {});
  assert.equal(opts.length, 3);
  assert(opts.every(o => o.cache === 'no-store'));
});
