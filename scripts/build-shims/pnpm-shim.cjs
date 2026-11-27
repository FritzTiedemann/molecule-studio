'use strict';
// electron-builder asks pnpm for the app's production dependencies. Molecule Studio has none (everything is bundled
// by Vite or shipped as runtime/), so the answer is the project itself without dependencies.
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) {
  process.stdout.write('9.15.0\n');
  process.exit(0);
}
if (args[0] === 'list' || args[0] === 'ls') {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  process.stdout.write(
    JSON.stringify([{ name: pkg.name, version: pkg.version, path: process.cwd(), private: true, dependencies: {} }]),
  );
  process.exit(0);
}
process.exit(0);
