const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path');
const { ManagedStorage } = require('../desktop/storage.cjs');

test('storage status tolerates a cache file removed during enumeration but preserves real errors', async t => {
  const parent = path.resolve(__dirname, '../.test-data/storage48');
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'race-')),
    cache = path.join(root, 'cache');
  await fs.mkdir(cache);
  const victim = path.join(cache, 'finished-job.json');
  await fs.writeFile(victim, 'temporary');
  const original = fs.lstat;
  let removed = false;
  const mock = t.mock.method(fs, 'lstat', async function (file, ...args) {
    if (file === victim && !removed) {
      removed = true;
      await fs.unlink(victim);
    }
    return original.call(this, file, ...args);
  });
  const storage = new ManagedStorage(root);
  assert.equal((await storage.status()).cacheBytes, 0);
  assert(removed);
  mock.mock.restore();
  await fs.writeFile(victim, 'protected');
  t.mock.method(fs, 'lstat', async function (file, ...args) {
    if (file === victim) throw Object.assign(new Error('Access denied'), { code: 'EACCES' });
    return original.call(this, file, ...args);
  });
  await assert.rejects(storage.status(), { code: 'EACCES' });
});
