'use strict';
// Piecewise updates: inventories, the update plan, the resumable downloader and StudioUpdater.exe.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const components = require('../desktop/components.cjs');
const { download } = require('../desktop/downloader.cjs');

const root = path.resolve(__dirname, '..');
const scratch = path.join(root, '.test-data', 'components-' + Date.now());
const updater = path.join(root, 'build', 'bin', 'StudioUpdater.exe');
const sha = text => crypto.createHash('sha256').update(text).digest('hex');

function writeTree(dir, files) {
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(dir, ...relative.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

const v1 = {
  'Molecule Studio.exe': 'electron 1',
  'locales/de.pak': 'de',
  'resources/app.dat': 'app 1',
  'resources/docs/Handbuch.html': 'manual 1',
  'resources/chemistry/worker.py': 'worker 1',
  'resources/chemistry/old.py': 'old',
  'resources/runtime/python/python.exe': 'python',
  'resources/runtime/quantum/psi4.dll': 'psi4',
};
const v2 = {
  ...v1,
  'resources/app.dat': 'app 2',
  'resources/chemistry/worker.py': 'worker 2',
  'resources/chemistry/new.py': 'new',
};
delete v2['resources/chemistry/old.py'];

test('inventory: components and their hashes follow the content', async () => {
  const a = path.join(scratch, 'inv-a'),
    b = path.join(scratch, 'inv-b');
  writeTree(a, v1);
  writeTree(b, v1);
  writeTree(a, { 'resources/install-manifest.json': '{}' }); // not part of any component
  const ia = await components.inventory(a, 'program'),
    ib = await components.inventory(b, 'program');
  assert.deepEqual(ia.components, ib.components, 'same files, same hashes, wherever they were built');
  assert.deepEqual(Object.keys(ia.components).sort(), [
    'app',
    'chemistry',
    'electron',
    'launcher',
    'python',
    'quantum',
  ]);
  assert.ok(!ia.entries.some(e => e.path === 'resources/install-manifest.json'));
  assert.equal(ia.entries.find(e => e.path === 'resources/app.dat').sha256, sha('app 1'));
});

test('plan: only changed components, only changed files, removed files listed', async () => {
  const a = path.join(scratch, 'plan-a'),
    b = path.join(scratch, 'plan-b');
  writeTree(a, v1);
  writeTree(b, v2);
  const installed = await components.inventory(a, 'program'),
    target = await components.inventory(b, 'program');
  const p = components.plan(installed, target);
  assert.deepEqual(p.changed.sort(), ['app', 'chemistry']);
  assert.deepEqual(p.replace.map(e => e.path).sort(), [
    'resources/app.dat',
    'resources/chemistry/new.py',
    'resources/chemistry/worker.py',
  ]);
  assert.deepEqual(p.remove, ['resources/chemistry/old.py']);
  // A fresh installation needs everything.
  assert.equal(components.plan({ entries: [], components: {} }, target).replace.length, target.entries.length);
});

test('checkManifest refuses paths outside the installation and inconsistent hashes', async () => {
  const dir = path.join(scratch, 'check');
  writeTree(dir, v1);
  const good = { ...(await components.inventory(dir, 'program')) };
  assert.ok(components.checkManifest(good, 'program'));
  const evil = JSON.parse(JSON.stringify(good));
  evil.entries[0].path = '../../Windows/evil.dll';
  assert.throws(() => components.checkManifest(evil, 'program'));
  const tampered = JSON.parse(JSON.stringify(good));
  tampered.entries.find(e => e.component === 'app').sha256 = sha('other');
  assert.throws(() => components.checkManifest(tampered, 'program'), /stimmig/);
});

test('downloader continues an interrupted download and rejects wrong content', async () => {
  const body = Buffer.from('x'.repeat(100000) + 'end');
  const asset = { url: 'https://example.org/a.zip', size: body.length, sha256: sha(body) };
  const target = path.join(scratch, 'dl', 'a.zip');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target + '.part', body.subarray(0, 40000));
  let range = '';
  const fetch = async (url, { headers }) => {
    range = headers.Range || '';
    const from = range ? Number(/bytes=(\d+)-/.exec(range)[1]) : 0;
    let sent = false;
    return {
      ok: true,
      status: range ? 206 : 200,
      body: {
        getReader: () => ({
          read: async () =>
            sent ? { done: true } : ((sent = true), { done: false, value: new Uint8Array(body.subarray(from)) }),
        }),
      },
    };
  };
  await download({ asset, target, fetch });
  assert.equal(range, 'bytes=40000-', 'continued after the 40,000 bytes already there');
  assert.deepEqual(fs.readFileSync(target), body);
  const wrong = { ...asset, sha256: sha('other'), url: 'https://example.org/b.zip' };
  await assert.rejects(download({ asset: wrong, target: path.join(scratch, 'dl', 'b.zip'), fetch }), /Prüfsumme/);
  assert.ok(!fs.existsSync(path.join(scratch, 'dl', 'b.zip.part')));
});

async function updaterCase(name, mutate) {
  const install = path.join(scratch, name, 'install'),
    newer = path.join(scratch, name, 'newer'),
    work = path.join(scratch, name, 'work');
  writeTree(install, v1);
  writeTree(newer, v2);
  const installed = await components.inventory(install, 'program'),
    target = await components.inventory(newer, 'program');
  const p = components.plan(installed, target);
  const staging = path.join(work, 'files');
  for (const e of p.replace) writeTree(staging, { [e.path]: fs.readFileSync(path.join(newer, ...e.path.split('/'))) });
  const manifest = path.join(work, 'manifest.json');
  fs.writeFileSync(manifest, JSON.stringify({ version: '2', ...target }));
  const plan = {
    root: install,
    staging,
    backup: path.join(work, 'backup'),
    version: '2',
    replace: p.replace.map(e => ({ path: e.path, sha256: e.sha256 })),
    remove: p.remove,
    manifest: { from: manifest, to: 'resources/install-manifest.json' },
    result: path.join(work, 'result.json'),
  };
  mutate?.(plan, staging);
  fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan));
  let code = 0;
  try {
    execFileSync(updater, ['apply', path.join(work, 'plan.json')]);
  } catch (error) {
    code = error.status;
  }
  return { install, code, result: JSON.parse(fs.readFileSync(plan.result, 'utf8')) };
}

const read = (dir, relative) => fs.readFileSync(path.join(dir, ...relative.split('/')), 'utf8');

test(
  'StudioUpdater swaps changed files, removes old ones and writes the new file list',
  { skip: !fs.existsSync(updater) && 'StudioUpdater.exe fehlt' },
  async () => {
    const { install, code, result } = await updaterCase('apply');
    assert.equal(code, 0, result.message);
    assert.equal(read(install, 'resources/app.dat'), 'app 2');
    assert.equal(read(install, 'resources/chemistry/new.py'), 'new');
    assert.ok(!fs.existsSync(path.join(install, 'resources', 'chemistry', 'old.py')));
    assert.equal(read(install, 'resources/runtime/quantum/psi4.dll'), 'psi4', 'untouched component stays');
    assert.equal(JSON.parse(read(install, 'resources/install-manifest.json')).version, '2');
  },
);

test(
  'StudioUpdater changes nothing when a new file is damaged',
  { skip: !fs.existsSync(updater) && 'StudioUpdater.exe fehlt' },
  async () => {
    const { install, code, result } = await updaterCase('damaged', (plan, staging) =>
      fs.appendFileSync(path.join(staging, 'resources', 'chemistry', 'worker.py'), '!'),
    );
    assert.equal(code, 1);
    assert.match(result.message, /beschädigt/);
    assert.equal(read(install, 'resources/app.dat'), 'app 1');
    assert.ok(fs.existsSync(path.join(install, 'resources', 'chemistry', 'old.py')));
  },
);

test(
  'StudioUpdater undoes every move when one fails half-way',
  { skip: !fs.existsSync(updater) && 'StudioUpdater.exe fehlt' },
  async () => {
    // The last file's target is a folder: moving onto it fails after other files were already swapped.
    const { install, code } = await updaterCase('rollback', plan => {
      fs.mkdirSync(path.join(plan.root, 'resources', 'chemistry', 'new.py', 'blocker'), { recursive: true });
    });
    assert.equal(code, 1);
    assert.equal(read(install, 'resources/app.dat'), 'app 1', 'swapped files are back');
    assert.equal(read(install, 'resources/chemistry/worker.py'), 'worker 1');
    assert.ok(fs.existsSync(path.join(install, 'resources', 'chemistry', 'old.py')));
  },
);

test(
  'StudioUpdater refuses paths outside the installation',
  { skip: !fs.existsSync(updater) && 'StudioUpdater.exe fehlt' },
  async () => {
    const { code, result } = await updaterCase('escape', plan => {
      plan.remove = ['../outside.txt'];
    });
    assert.equal(code, 1);
    assert.match(result.message, /Pfad/);
  },
);

test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));

test('files of the launcher component are described in 1-MB pieces', async () => {
  const dir = path.join(scratch, 'chunks');
  const big = Buffer.alloc(components.CHUNK_SIZE * 2 + 5, 1);
  writeTree(dir, { 'Molecule Studio.exe': big, 'resources/app.dat': 'x' });
  const { entries } = await components.inventory(dir, 'program');
  const exe = entries.find(e => e.path === 'Molecule Studio.exe');
  assert.deepEqual(
    exe.chunks.map(c => c.size),
    [components.CHUNK_SIZE, components.CHUNK_SIZE, 5],
  );
  assert.ok(!entries.find(e => e.path === 'resources/app.dat').chunks);
  assert.ok(components.checkManifest({ entries, components: components.summarize(entries) }, 'program'));
});

test(
  'StudioUpdater handles paths longer than 260 characters',
  { skip: !fs.existsSync(updater) && 'StudioUpdater.exe fehlt' },
  async () => {
    const deep =
      'resources/runtime/python/' +
      Array.from({ length: 12 }, (_, i) => 'verschachtelter-ordner-' + i).join('/') +
      '/modul.py';
    const { install, code, result } = await updaterCase('long', (plan, staging) => {
      writeTree(staging, { [deep]: 'tief' });
      plan.replace.push({ path: deep, sha256: sha('tief') });
    });
    assert.equal(code, 0, result.message);
    assert.ok(path.join(install, deep).length > 260);
    assert.equal(read(install, deep), 'tief');
  },
);
