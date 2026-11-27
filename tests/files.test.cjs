const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path');
const { ProjectFiles } = require('../desktop/files.cjs');
const base = path.resolve(__dirname, '../.test-data/files-' + Date.now());
const doc = (name = 'Prüfung') => ({
  formatVersion: 2,
  projects: [{ id: 'p', name, molecules: [], reactions: [] }],
  unknownLegacy: { keep: true },
});
test('atomic save, serialized updates, conflict detection, copy and history', async () => {
  await fs.mkdir(base, { recursive: true });
  const files = new ProjectFiles(path.join(base, 'profile')),
    file = path.join(base, 'Ä Ö Projekt.molstudio');
  const binding = await files.save(null, doc(), file);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).unknownLegacy.keep, true);
  await Promise.all([files.save(binding.token, doc('Version 2')), files.save(binding.token, doc('Version 3'))]);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).projects[0].name, 'Version 3');
  const history = await files.history(binding.token);
  assert.equal(history.length, 2);
  assert.equal((await files.restore(binding.token, history[0].id)).projects[0].name, 'Version 2');
  await fs.writeFile(file, JSON.stringify(doc('extern')));
  await assert.rejects(files.save(binding.token, doc('nicht überschreiben')), /außerhalb/);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).projects[0].name, 'extern');
  const copy = path.join(base, 'Kopie.molstudio');
  await files.save(binding.token, doc('Kopie'), copy);
  assert.equal(JSON.parse(await fs.readFile(copy, 'utf8')).projects[0].name, 'Kopie');
  assert.equal(
    (await fs.readdir(base)).some(n => n.endsWith('.tmp')),
    false,
  );
});
test('missing file, newer format and invalid history cannot be overwritten silently', async () => {
  await fs.mkdir(base, { recursive: true });
  const files = new ProjectFiles(base),
    file = path.join(base, 'missing.molstudio'),
    binding = await files.save(null, doc(), file);
  await fs.unlink(file);
  await assert.rejects(files.save(binding.token, doc()), /verschoben/);
  await assert.rejects(files.restore(binding.token, '../other.json'), /Ungültiger/);
  await assert.rejects(files.save(null, { formatVersion: 99, projects: [] }, file), /Projektformat/);
  await fs.writeFile(file, JSON.stringify({ formatVersion: 99, projects: [] }));
  assert.equal((await files.open(file)).readonly, true);
});
test('multi-project legacy content survives a save', async () => {
  const files = new ProjectFiles(base),
    value = doc();
  value.projects.push({ ...value.projects[0], id: 'p2' });
  const file = path.join(base, 'mehrere.molstudio');
  await files.save(null, value, file);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).projects.length, 2);
});
