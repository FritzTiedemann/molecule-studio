'use strict';
// electron-builder afterSign hook: writes resources/install-manifest.json into the packed program. It runs after the
// program file got its icon, version and interface checksum (afterPack would describe the file before those edits).
//   files       every file the installer owns (build/cleanup.ps1 uses this list to update and uninstall cleanly)
//   entries     every file with size, SHA-256 and component (desktop/components.cjs), for updates that download
//               only the changed components
//   components  hash, size and file count per component
// A copy goes to build/install-manifest.json for the installer script (build/installer.nsh).
const fs = require('node:fs/promises');
const path = require('node:path');
const { inventory } = require('../desktop/components.cjs');

// Written by the installer or at run time, but owned by the installation.
const EXTRA_OWNED = ['resources/install-manifest.json', 'Uninstall Molecule Studio.exe', 'uninstallerIcon.ico', 'debug.log', 'resources/elevate.exe'];

module.exports = async ({ appOutDir }) => {
  const { version } = JSON.parse(await fs.readFile(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const { entries, components } = await inventory(appOutDir, 'program');
  const files = [...new Set([...entries.map(e => e.path), ...EXTRA_OWNED])].sort();
  const data = JSON.stringify({ product: 'org.moleculestudio.desktop', kind: 'program', version, files, components, entries });
  await fs.writeFile(path.join(appOutDir, 'resources/install-manifest.json'), data);
  await fs.writeFile(path.join(__dirname, 'install-manifest.json'), data);
};
