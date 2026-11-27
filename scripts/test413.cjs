const { spawnSync } = require('node:child_process'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  full = process.argv.includes('--full'),
  started = Date.now(),
  fs = require('node:fs'),
  crypto = require('node:crypto'),
  proof = path.join(root, '.test-data/gui413-complete.json');
fs.rmSync(proof, { force: true });
const sha = data => crypto.createHash('sha256').update(data).digest('hex'),
  exe = process.env.STUDIO_EXE,
  asar = exe && path.join(path.dirname(exe), 'resources/app.asar'),
  asarSHA256 = asar ? sha(fs.readFileSync(asar)) : null,
  checkpoint = path.join(root, '.test-data/gui413-checkpoint.json');
const list = [
  'dropzones413_gui',
  'library413_gui',
  'revision413_gui',
  'picking413_gui',
  'electrons413_gui',
  'usability413_gui',
  'schema413_gui',
  'storage413_gui',
  'basics413_gui',
  'workflows413_gui',
  'bonding413_gui',
  'audit413_gui',
  'orbitals413_gui',
  'features413_gui',
  'editor413_gui',
];
if (full) list.push('assistant413_gui', 'local413_gui', 'close413', 'instance413', 'render413');
let state = { asarSHA256, executable: exe || 'source', completed: {} };
if (process.argv.includes('--resume')) {
  state = JSON.parse(fs.readFileSync(checkpoint, 'utf8'));
  if (!asarSHA256 || state.asarSHA256 !== asarSHA256 || state.executable !== exe)
    throw Error('Das Programmpaket gehört nicht zum gespeicherten Prüflauf.');
}
for (const name of list) {
  const file = path.join(root, 'tests', name + '.cjs'),
    scriptSHA256 = sha(fs.readFileSync(file));
  if (state.completed[name] === scriptSHA256) {
    console.log('Bereits bestanden auf demselben Paket: ' + name);
    continue;
  }
  console.log('\nPrüfung: ' + name);
  const r = spawnSync(process.execPath, [file], { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) process.exit(r.status || 1);
  state.completed[name] = scriptSHA256;
  fs.writeFileSync(checkpoint, JSON.stringify(state, null, 2));
}

if (asar && sha(fs.readFileSync(asar)) !== asarSHA256)
  throw Error('Das Programmpaket wurde während der Prüfung geändert.');
fs.writeFileSync(
  proof,
  JSON.stringify(
    {
      started,
      finished: Date.now(),
      full,
      tests: list,
      executable: exe || 'source',
      asarSHA256,
      scriptSHA256: state.completed,
      priorSequentialRun: state.priorSequentialRun,
    },
    null,
    2,
  ),
);
