'use strict';
// One command for every routine check before a build:  scripts\node.cmd scripts\check.cjs
//  1. TypeScript of the app (src)            – must have no errors
//  2. TypeScript of the editor fork (octet)  – must not have more errors than the recorded baseline
//  3. Unit tests (tests/*.test.cjs)          – must all pass
//  4. Chemistry checks in Python (tests/*.py) – the quick ones; with --release also the slow ones
//  5. Readability: Prettier formatting and no more over-long lines than recorded (scripts/long-lines-baseline.txt)
//  6. With --e2e: interface tests (tests/e2e, scripts/e2e.cjs) against the source tree;
//     with --release: the same against the built program (release\win-unpacked) – required before every release.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const node = process.execPath;
const env = { ...process.env };
const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
const baselineFile = path.join(__dirname, 'octet-type-baseline.txt');
let failed = false;

function run(title, args) {
  process.stdout.write('\n== ' + title + '\n');
  const r = spawnSync(node, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, output: (r.stdout || '') + (r.stderr || '') };
}

const app = run('TypeScript (App)', [tsc, '--noEmit', '-p', 'tsconfig.json']);
if (app.status !== 0) {
  failed = true;
  console.log(app.output.trim());
} else console.log('ok');

const fork = run('TypeScript (Editor-Fork octet/)', [tsc, '-p', 'tsconfig.octet.json']);
const errors = fork.output.split('\n').filter(line => /error TS\d+/.test(line));
const baseline = Number(fs.readFileSync(baselineFile, 'utf8').trim());
if (errors.length > baseline) {
  failed = true;
  console.log(errors.join('\n'));
  console.log(`${errors.length} Fehler – mehr als der festgehaltene Ausgangswert ${baseline}.`);
} else {
  console.log(
    `${errors.length} bekannte Fehler (Ausgangswert ${baseline})` +
      (errors.length < baseline ? ' – bitte Ausgangswert in scripts/octet-type-baseline.txt senken.' : ''),
  );
}

// Readable code: formatted with Prettier (scripts/format.cjs), and no more over-long lines than recorded (those left
// are long texts in quotes, which Prettier does not break). The count may only go down, like the fork's type errors.
const format = run('Formatierung (Prettier)', [path.join(__dirname, 'format.cjs'), '--check']);
if (format.status !== 0) {
  failed = true;
  console.log(format.output.trim());
  console.log('Nicht formatiert – mit  scripts\\node.cmd scripts\\format.cjs  formatieren.');
} else console.log('ok');
process.stdout.write('\n== Zeilenlänge (über 200 Zeichen)\n');
{
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'fixtures') walk(file);
      } else if (/\.(ts|tsx|cjs|js)$/.test(entry.name)) files.push(file);
    }
  };
  for (const dir of ['src', 'desktop', 'scripts', 'tests']) walk(path.join(root, dir));
  const long = files.flatMap(file =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((line, i) => [file, i + 1, line.length])
      .filter(([, , length]) => length > 200),
  );
  const limit = Number(fs.readFileSync(path.join(__dirname, 'long-lines-baseline.txt'), 'utf8').trim());
  if (long.length > limit) {
    failed = true;
    for (const [file, line, length] of long.slice(0, 20))
      console.log(`${path.relative(root, file)}:${line} (${length} Zeichen)`);
    console.log(
      `${long.length} überlange Zeilen – mehr als der Ausgangswert ${limit}. Zeile umbrechen oder Text aufteilen.`,
    );
  } else {
    console.log(
      `${long.length} (Ausgangswert ${limit})` +
        (long.length < limit ? ' – bitte Ausgangswert in scripts/long-lines-baseline.txt senken.' : ''),
    );
  }
}

process.stdout.write('\n== Zwischenablage-Hilfsprogramm (desktop/native)\n');
try {
  const helper = require('./build-office-helper.cjs').buildOfficeHelper();
  console.log(helper.built ? 'gebaut' : helper.upToDate ? 'aktuell' : 'übersprungen: ' + helper.skipped);
} catch (error) {
  failed = true;
  console.log(String(error.stderr || error.message || error));
}

const tests = fs
  .readdirSync(path.join(root, 'tests'))
  .filter(n => n.endsWith('.test.cjs'))
  .map(n => path.join('tests', n));
const unit = run('Unit-Tests', ['--test', '--test-reporter=dot', ...tests]);
const summary = unit.output.split('\n').filter(line => /^ℹ (tests|pass|fail)/.test(line));
console.log(summary.length ? summary.join('\n') : unit.output.slice(-3000));
if (unit.status !== 0) {
  failed = true;
  console.log(unit.output.slice(-6000));
}

// Chemistry checks in Python (tests/*.py with assertions), run with the program's own Python. The quick ones always,
// the slow ones (quantum chemistry, reaction planner) with --release. Files in tests/ without assertions
// (potential_*, probe_chemistry, qmbasis417) are measuring probes, not checks.
const release = process.argv.includes('--release');
const PYTHON_QUICK = [
  'audit413_science',
  'chair527',
  'chair53',
  'chemistry411',
  'conformer_wedges524',
  'drawing418_science',
  'electrons413',
  'projection530',
  'review523_science',
  'revision412_science',
  'science416',
  'catalysis417',
  'roles417', // reads what catalysis417 writes
  'conventions562',
  'stereo_p567_science',
  'reaction_analysis_test',
  'reactions44',
  'audit570_science',
  'polymer580_science',
  'polymer_rework_science',
];
const PYTHON_SLOW = [
  'charges415_science',
  'reaction_planner43',
  'quantum417',
  'quantum417_extended',
  'orbitals563',
  'names_de',
  'conformer_large567',
];
const python = path.join(root, 'runtime', 'python', 'python.exe');
console.log('\n== Chemie-Prüfungen (Python)' + (release ? ' inkl. langsamer' : ''));
if (!fs.existsSync(python)) {
  console.log('übersprungen: runtime\\python fehlt');
} else {
  const pythonFailures = [];
  const list = release ? [...PYTHON_QUICK, ...PYTHON_SLOW] : PYTHON_QUICK;
  for (const name of list) {
    const result = spawnSync(python, [path.join('tests', name + '.py')], {
      cwd: root,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 300000,
      maxBuffer: 32 * 1024 * 1024,
    });
    if (result.status !== 0)
      pythonFailures.push(
        name +
          ': ' +
          String(result.stderr || result.stdout || result.error || '')
            .trim()
            .split('\n')
            .slice(-3)
            .join(' | '),
      );
  }
  console.log(`${list.length - pythonFailures.length} von ${list.length} bestanden`);
  if (pythonFailures.length) {
    failed = true;
    console.log(pythonFailures.join('\n'));
  }
}

if (!failed && (release || process.argv.includes('--e2e'))) {
  console.log('\n== Oberflächentests' + (release ? ' (gebautes Programm)' : ''));
  const e2e = spawnSync(node, [path.join(__dirname, 'e2e.cjs'), ...(release ? ['--exe', 'release'] : [])], {
    cwd: root,
    env,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  const lines = String(e2e.stdout || '')
    .split('\n')
    .filter(line => /FEHLER|Bild:|bestanden,/.test(line));
  console.log(lines.length ? lines.join('\n') : String(e2e.stderr || e2e.stdout || '').slice(-3000));
  if (e2e.status !== 0) failed = true;
}

console.log(failed ? '\nPRÜFUNG FEHLGESCHLAGEN' : '\nAlle Prüfungen bestanden.');
process.exit(failed ? 1 : 0);
