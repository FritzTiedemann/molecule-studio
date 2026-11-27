'use strict';
// Persistent chemistry workers: fast repeated requests, isolated long jobs, cancel and recovery after a crash.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ChemistryService } = require('../desktop/chemistry-service.cjs');
const { ManagedStorage } = require('../desktop/storage.cjs');

const root = path.resolve(__dirname, '..');
const python = path.join(root, 'runtime/python/python.exe');
const available = fs.existsSync(python);
const data = path.join(root, '.test-data', 'chemistry-service-' + Date.now());
const env = work => ({
  ...process.env,
  MOLECULE_STUDIO_RUNTIME_ROOT: path.join(root, 'runtime'),
  TEMP: work,
  TMP: work,
  PYTHONIOENCODING: 'utf-8',
  PYTHONDONTWRITEBYTECODE: '1',
  PYTHONNOUSERSITE: '1',
});
const methanol = {
  atoms: [
    { id: 'a', element: 'C', x: 0, y: 0 },
    { id: 'b', element: 'O', x: 40, y: 0 },
  ],
  bonds: [{ id: 'c', a: 'a', b: 'b', order: 1 }],
};

test(
  'persistent workers answer repeated validations quickly and in parallel',
  { skip: !available && 'Python-Laufzeit fehlt' },
  async () => {
    const service = new ChemistryService({ root, storage: new ManagedStorage(data), env });
    try {
      const first = await service.run({ action: 'validate', graph: methanol });
      assert.equal(first.formula, 'CH4O');
      const started = Date.now();
      const results = await Promise.all(
        Array.from({ length: 6 }, () => service.run({ action: 'validate', graph: methanol })),
      );
      const elapsed = Date.now() - started;
      assert.ok(results.every(r => r.formula === 'CH4O'));
      assert.ok(elapsed < 1500, 'six warm validations took ' + elapsed + ' ms');
    } finally {
      service.close();
    }
  },
);

test(
  'errors are reported per request and the worker keeps serving',
  { skip: !available && 'Python-Laufzeit fehlt' },
  async () => {
    const service = new ChemistryService({ root, storage: new ManagedStorage(data), env });
    try {
      await assert.rejects(service.run({ action: 'import', text: 'not a smiles ((' }), /SMILES|MOL/);
      assert.equal((await service.run({ action: 'import', text: 'CCO' })).formula, 'C2H6O');
    } finally {
      service.close();
    }
  },
);

test(
  'a queued request can be cancelled and a killed worker restarts',
  { skip: !available && 'Python-Laufzeit fehlt' },
  async () => {
    const service = new ChemistryService({ root, storage: new ManagedStorage(data), env, poolSize: 1 });
    try {
      await service.run({ action: 'validate', graph: methanol });
      const running = service.run({ action: 'validate', graph: methanol, requestId: 'r1' });
      const queued = service.run({ action: 'validate', graph: methanol, requestId: 'r2' });
      service.cancel('r2');
      await assert.rejects(queued, /abgebrochen/);
      await running;
      service.cancel('none');
      service.pool[0].stop();
      await new Promise(r => setTimeout(r, 500));
      assert.equal((await service.run({ action: 'validate', graph: methanol })).formula, 'CH4O');
    } finally {
      service.close();
    }
  },
);

test('invalid requests are refused before Python starts', async () => {
  const service = new ChemistryService({ root, storage: new ManagedStorage(data), env });
  await assert.rejects(service.run({}), /Ungültiger/);
  service.close();
});
