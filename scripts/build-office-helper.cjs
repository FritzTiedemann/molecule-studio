'use strict';
// Compiles the small Windows helpers in desktop/native/ to build/bin/ with the C# compiler of the .NET Framework 4
// (part of every Windows 10/11). Runs from check.cjs and before electron-builder; skips helpers that are up to date.
//   OfficeClipboard.exe  vector pictures (EMF) on the clipboard for Word and PowerPoint
//   StudioUpdater.exe    swaps the changed files of an update while the program is closed
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const project = path.resolve(__dirname, '..');
const HELPERS = [
  {
    name: 'OfficeClipboard',
    sources: ['OfficeClipboard', 'FigureMetafile'],
    references: ['System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Web.Extensions.dll'],
  },
  { name: 'StudioUpdater', sources: ['StudioUpdater'], references: ['System.Web.Extensions.dll'] },
];
const target = name => path.join(project, 'build', 'bin', name + '.exe');

function compiler() {
  const windows = process.env.WINDIR || 'C:\\Windows';
  return ['Framework64', 'Framework']
    .map(dir => path.join(windows, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe'))
    .find(file => fs.existsSync(file));
}

function buildOfficeHelper({ force = false } = {}) {
  if (process.platform !== 'win32') return { skipped: 'nicht Windows' };
  const built = [];
  for (const helper of HELPERS) {
    const sources = helper.sources.map(name => path.join(project, 'desktop', 'native', name + '.cs')),
      out = target(helper.name);
    const newest = Math.max(...sources.map(s => fs.statSync(s).mtimeMs), fs.statSync(__filename).mtimeMs);
    if (!force && fs.existsSync(out) && fs.statSync(out).mtimeMs >= newest) continue;
    const csc = compiler();
    if (!csc) throw Error('C#-Compiler des .NET Framework 4 nicht gefunden.');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    execFileSync(
      csc,
      [
        '/nologo',
        '/optimize+',
        '/target:winexe',
        '/platform:anycpu',
        ...helper.references.map(r => '/reference:' + r),
        '/out:' + out,
        ...sources,
      ],
      { stdio: 'pipe', windowsHide: true },
    );
    built.push(helper.name);
  }
  return built.length ? { built: true, names: built } : { upToDate: true };
}

module.exports = { buildOfficeHelper, target: target('OfficeClipboard'), updaterTarget: target('StudioUpdater') };

if (require.main === module) {
  try {
    const result = buildOfficeHelper({ force: process.argv.includes('--force') });
    console.log(
      result.built
        ? 'gebaut: ' + result.names.join(', ')
        : result.upToDate
          ? 'Hilfsprogramme aktuell'
          : 'übersprungen: ' + result.skipped,
    );
  } catch (error) {
    console.error(String(error.stderr || error.message || error));
    process.exit(1);
  }
}
