'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { UserFiles } = require('../desktop/user-files.cjs');

const base = path.resolve(__dirname, '../.test-data/user-files-' + Date.now());

test('a damaged ledger is set aside instead of stopping the start', async () => {
  const root = path.join(base, 'damaged');
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, 'user-files.json'), '{"product":"org.moleculestudio.desktop","paths":["C:/a.mol"');
  const ledger = new UserFiles(root);
  await ledger.init();
  assert.match(ledger.warning, /beschädigt/);
  assert.equal(ledger.paths.size, 0);
  assert.ok((await fs.readdir(root)).some(n => n.startsWith('user-files.json.defekt-')));
  await ledger.protect(path.join(base, 'neu.molstudio'));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'user-files.json'), 'utf8')).paths.length, 1);
});

test('a known path does not rewrite the ledger', async () => {
  const root = path.join(base, 'known');
  const ledger = new UserFiles(root);
  await ledger.init();
  const file = path.join(base, 'projekt.molstudio');
  await ledger.protect(file);
  const before = (await fs.stat(path.join(root, 'user-files.json'))).mtimeMs;
  await new Promise(r => setTimeout(r, 30));
  await ledger.protect(file);
  assert.equal((await fs.stat(path.join(root, 'user-files.json'))).mtimeMs, before);
  await assert.rejects(ledger.protect(path.join(root, 'session.json')), /reserviert/);
});
