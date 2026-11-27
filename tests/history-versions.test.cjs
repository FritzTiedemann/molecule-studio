'use strict';
// Project history: autosave must not flood the version list, and large projects must keep their newest version.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ProjectFiles, versionsToKeep, AUTO_VERSION_INTERVAL } = require('../desktop/files.cjs');

const base = path.resolve(__dirname, '../.test-data/history-' + Date.now());
const doc = name => ({ formatVersion: 4, projects: [{ id: 'p', name, molecules: [], reactions: [] }] });

test('autosaves keep at most one version per interval, manual saves always keep one', async () => {
  const files = new ProjectFiles(path.join(base, 'profile-a'));
  const file = path.join(base, 'auto.molstudio');
  await fs.mkdir(base, { recursive: true });
  const { token } = await files.save(null, doc('v0'), file);
  for (let i = 1; i <= 8; i++) await files.save(token, doc('auto ' + i), undefined, { manual: false });
  assert.equal((await files.history(token)).length, 1, 'eight autosaves in a row create one version');
  await files.save(token, doc('manuell'), undefined, { manual: true });
  const history = await files.history(token);
  assert.equal(history.length, 2);
  assert.equal(history[0].manual, true);
  assert.equal((await files.restore(token, history[0].id)).projects[0].name, 'auto 8');
});

test('an unchanged save creates no version', async () => {
  const files = new ProjectFiles(path.join(base, 'profile-b'));
  const file = path.join(base, 'same.molstudio');
  await fs.mkdir(base, { recursive: true });
  const { token } = await files.save(null, doc('gleich'), file);
  await files.save(token, doc('gleich'));
  assert.equal((await files.history(token)).length, 0);
});

test('a project larger than the history budget still keeps its newest version', async () => {
  const files = new ProjectFiles(path.join(base, 'profile-c'));
  const file = path.join(base, 'large.molstudio');
  await fs.mkdir(base, { recursive: true });
  const big = name => ({ ...doc(name), padding: 'x'.repeat(9 * 1024 * 1024) });
  const { token } = await files.save(null, big('eins'), file);
  await files.save(token, big('zwei'));
  const history = await files.history(token);
  assert.equal(history.length, 1);
  assert.equal((await files.restore(token, history[0].id)).projects[0].name, 'eins');
});

test('older versions are thinned to one per hour and one per day', () => {
  const now = Date.UTC(2026, 10, 18, 12);
  const versions = [];
  // one version every 10 minutes for three days
  for (let t = now - 3 * 24 * 3600e3; t <= now; t += AUTO_VERSION_INTERVAL)
    versions.push({ id: String(t), time: t, manual: false });
  const keep = versionsToKeep(versions, now);
  assert.ok(keep.has(String(now)), 'newest kept');
  assert.ok(keep.size <= 60);
  const lastHour = versions.filter(v => now - v.time < 3600e3).length;
  assert.ok(keep.size >= lastHour + 20, 'last hour complete plus hourly versions');
});
