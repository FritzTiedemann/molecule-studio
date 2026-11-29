'use strict';
// The local protein structure model (desktop/protein-model.cjs), without downloading it: what is unpacked from the
// wheels (found in the install tests of 28.11.2026: Windows path limit, and transformers importing its deprecated
// packages at start), the manifest's pinned files, and the checks before a prediction.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { ProteinModel, SKIP, TOTAL } = require('../desktop/protein-model.cjs');
const manifest = require('../desktop/protein-manifest.json');

test('Entpacken: Header und veraltete Module weg, Paket-__init__ der veralteten Modelle bleiben', () => {
  const skip = new RegExp(SKIP);
  assert.ok(skip.test('torch/include/ATen/core/Tensor.h'));
  assert.ok(skip.test('torch/share/cmake/Torch/TorchConfig.cmake'));
  assert.ok(skip.test('transformers/models/deprecated/trajectory_transformer/modeling_trajectory_transformer.py'));
  assert.ok(!skip.test('transformers/models/deprecated/trajectory_transformer/__init__.py'));
  assert.ok(!skip.test('transformers/models/deprecated/__init__.py'));
  assert.ok(!skip.test('transformers/models/esm/modeling_esmfold.py'));
  assert.ok(!skip.test('torch/__init__.py'));
});

test('Manifest: jede Datei mit fester HTTPS-Adresse, Größe und SHA-256; alle Laufzeitpakete dabei', () => {
  for (const f of manifest.files) {
    assert.match(f.url, /^https:\/\/(files\.pythonhosted\.org|download(-r2)?\.pytorch\.org|huggingface\.co)\//);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
    assert.ok(f.bytes > 0);
  }
  const names = manifest.files.map(f => f.file.split('-')[0].toLowerCase());
  for (const need of ['torch', 'transformers', 'tokenizers', 'accelerate', 'psutil', 'safetensors', 'huggingface_hub'])
    assert.ok(names.includes(need), need + ' fehlt');
  assert.match(manifest.files.find(f => f.kind === 'model').url, /\/resolve\/[0-9a-f]{40}\/pytorch_model\.bin$/);
  assert.ok(manifest.inline['config.json'].includes('EsmForProteinFolding'));
  assert.equal(
    TOTAL,
    manifest.files.reduce((n, f) => n + f.bytes, 0),
  );
});

test('Vorhersage: ungültige Sequenz, zu lang, nicht installiert', async () => {
  const m = new ProteinModel({
    dataDir: path.join(os.tmpdir(), 'pm-' + process.pid),
    python: 'x',
    script: 'y',
    env: () => ({}),
  });
  assert.equal(m.status().installed, false);
  await assert.rejects(m.predict('MKXT'), /20 Aminosäuren|20 amino acids/);
  await assert.rejects(m.predict('A'.repeat(1501)), /1500/);
  await assert.rejects(m.predict('MKT'), /nicht installiert|not installed/);
});
