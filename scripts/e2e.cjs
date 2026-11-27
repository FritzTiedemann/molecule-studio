'use strict';
// Interface tests: starts Molecule Studio with an empty test profile and runs the flows in tests/e2e/*.e2e.cjs.
//
//   scripts\node.cmd scripts\e2e.cjs                    against the source tree (builds the interface first if stale)
//   scripts\node.cmd scripts\e2e.cjs --exe release      against the built program (release\win-unpacked)
//   scripts\node.cmd scripts\e2e.cjs clipboard          only test files whose name contains "clipboard"
//
// Screenshots of failed steps and the test profiles go to .test-data\e2e\<test>\. The tests use the Windows
// clipboard (copy and paste are part of them): what was on it before is gone afterwards.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { root, launch, context } = require('../tests/e2e/lib.cjs');

const args = process.argv.slice(2);
const exeAt = args.indexOf('--exe');
const exe =
  exeAt >= 0
    ? path.resolve(
        root,
        args[exeAt + 1] || 'release',
        fs.existsSync(path.resolve(root, args[exeAt + 1] || 'release', 'win-unpacked')) ? 'win-unpacked' : '',
      )
    : null;
const filters = args.filter((a, i) => !a.startsWith('--') && !(exeAt >= 0 && i === exeAt + 1));
const dir = path.join(root, 'tests', 'e2e');
const files = fs
  .readdirSync(dir)
  .filter(n => n.endsWith('.e2e.cjs'))
  .filter(n => !filters.length || filters.some(f => n.includes(f)))
  .sort();

/** The interface in dist/ must be at least as new as src/ and octet/src/ when testing the source tree. */
function buildIfStale() {
  const newest = folder =>
    fs.readdirSync(folder, { recursive: true }).reduce((t, n) => {
      const file = path.join(folder, String(n));
      return /\.(tsx?|jsx?|css)$/.test(file) ? Math.max(t, fs.statSync(file).mtimeMs) : t;
    }, 0);
  const built = fs.existsSync(path.join(root, 'dist', 'index.html'))
    ? fs.statSync(path.join(root, 'dist', 'index.html')).mtimeMs
    : 0;
  if (built >= Math.max(newest(path.join(root, 'src')), newest(path.join(root, 'octet', 'src')))) return;
  console.log('Oberfläche ist älter als der Quelltext – baue sie neu (vite build) …');
  execFileSync(
    process.execPath,
    [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'],
    { cwd: root, stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true },
  );
}

(async () => {
  if (!files.length) {
    console.error('Keine Testdateien gefunden.');
    process.exit(2);
  }
  if (exe) {
    if (!fs.existsSync(path.join(exe, 'Molecule Studio.exe'))) {
      console.error('Kein gebautes Programm in ' + exe);
      process.exit(2);
    }
    console.log('Teste das gebaute Programm: ' + path.relative(root, exe));
  } else buildIfStale();
  console.log('Hinweis: Die Tests benutzen die Windows-Zwischenablage.\n');
  let failed = 0,
    passed = 0;
  const started = Date.now();
  for (const file of files) {
    const test = require(path.join(dir, file));
    const out = path.join(root, '.test-data', 'e2e', file.replace('.e2e.cjs', ''));
    const log = [];
    let session;
    console.log(`== ${test.title || file}`);
    try {
      // A test may start what the program needs at launch (a local server, environment variables): test.env(out)
      // returns extra environment variables; test.cleanup() ends it again.
      const env = typeof test.env === 'function' ? await test.env(out) : {};
      session = await launch({ exe, out, env });
      await test.run(context({ ...session, out, log }));
      if (session.errors.length)
        log.push({
          name: 'Keine Skriptfehler auf der Seite',
          ok: false,
          message: session.errors.slice(0, 3).join(' | '),
        });
    } catch (error) {
      log.push({ name: 'Start oder Ablauf', ok: false, message: String(error.message || error).split('\n')[0] });
    } finally {
      if (session) await session.app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      if (typeof test.cleanup === 'function') await test.cleanup().catch(() => {});
    }
    for (const entry of log) {
      const slow = entry.ms > 5000 ? ` (${Math.round(entry.ms / 1000)} s)` : '';
      if (entry.ok) {
        passed++;
        console.log(`   ok    ${entry.name}${slow}`);
      } else {
        failed++;
        console.log(
          `   FEHLER ${entry.name}: ${entry.message}${entry.shot ? '\n          Bild: ' + path.relative(root, entry.shot) : ''}`,
        );
      }
    }
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen · ${files.length} Dateien · ${seconds} s`);
  process.exit(failed ? 1 : 0);
})();
