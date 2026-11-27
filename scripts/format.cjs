'use strict';
// Formats the program's own code with Prettier (settings: .prettierrc.json, exceptions: .prettierignore).
//   scripts\node.cmd scripts\format.cjs           formats in place
//   scripts\node.cmd scripts\format.cjs --check   only reports files that are not formatted (used by check.cjs)
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const prettier = path.join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
const check = process.argv.includes('--check');
const globs = ['src/**/*.{ts,tsx,js,css}', 'desktop/**/*.cjs', 'scripts/**/*.cjs', 'tests/**/*.cjs'];
const result = spawnSync(
  process.execPath,
  [prettier, check ? '--check' : '--write', '--log-level', check ? 'warn' : 'log', ...globs],
  { cwd: root, stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true },
);
process.exit(result.status ?? 1);
