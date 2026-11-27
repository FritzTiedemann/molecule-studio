'use strict';
// Runs electron-builder's CLI on this machine without a global Node.js or pnpm installation.
// usage: scripts\node.cmd scripts\electron-builder.cjs --win nsis --x64 --publish never
const path = require('node:path');

if (process.versions.electron) {
  // With Electron standing in for Node: yargs would treat the script path as an argument (defaultApp fixes that),
  // and Electron treats .asar files as folders, which breaks packaging (noAsar turns that off).
  process.defaultApp = true;
  process.noAsar = true;
}
// electron-builder asks pnpm for production dependencies. Without pnpm installed, a stand-in answers
// (scripts/build-shims). An installed pnpm on PATH would come later and is not used for this question.
process.env.PATH = path.join(__dirname, 'build-shims') + path.delimiter + process.env.PATH;
// Without the built interface (vite build → dist\) the setup would install a program with an empty window
// (26.11.2026: a failed vite build went unnoticed until the interface tests).
if (!require('node:fs').existsSync(path.join(__dirname, '..', 'dist', 'index.html'))) {
  console.error(
    'dist\\index.html fehlt: zuerst die Oberfläche bauen (scripts\\node.cmd node_modules\\vite\\bin\\vite.js build).',
  );
  process.exit(1);
}
// Inside the built program (release\win-unpacked\resources\runtime\python\…\rdkit\…) paths are up to about 155
// characters longer than the project folder. Over Windows' 260 characters RDKit does not load and the chemistry
// engine stops (26.11.2026, a build in a deep temporary folder). So the project folder must be short.
const projectPath = path.resolve(__dirname, '..');
if (projectPath.length > 100) {
  console.error(
    `Der Projektordner ist zu lang (${projectPath.length} Zeichen, höchstens 100): Pfade im gebauten Programm wären ` +
      'länger als 260 Zeichen, und RDKit würde nicht laden. Bitte in einen kürzeren Ordner verschieben (z. B. C:\\src\\molecule-studio).',
  );
  process.exit(1);
}
// The clipboard helper for Word/PowerPoint (build/bin/OfficeClipboard.exe) goes into the installer.
require('./build-office-helper.cjs').buildOfficeHelper();
require('../node_modules/electron-builder/cli.js');
