const { tr } = require('./language.cjs');
const fs = require('node:fs/promises'),
  path = require('node:path');
async function uninstallInfo(exe, packaged) {
  const root = path.dirname(path.resolve(exe)),
    file = path.join(root, 'Uninstall Molecule Studio.exe');
  if (!packaged)
    return {
      available: false,
      reasonCode: 'not-installed',
      reason: tr('Nach Installation mit der Setup-EXE verfügbar.', 'Available after installing with the setup EXE.'),
    };
  try {
    for (const p of [root, file]) if ((await fs.lstat(p)).isSymbolicLink()) throw Error();
    const m = JSON.parse(await fs.readFile(path.join(root, 'resources/install-manifest.json'), 'utf8'));
    if (m.product !== 'org.moleculestudio.desktop' || !Array.isArray(m.files)) throw Error();
    const h = await fs.open(file);
    try {
      const b = Buffer.alloc(2);
      await h.read(b, 0, 2, 0);
      if (b.toString() !== 'MZ') throw Error();
    } finally {
      await h.close();
    }
    return { available: true, file };
  } catch {
    return {
      available: false,
      reasonCode: 'missing-uninstaller',
      reason: tr(
        'Diese Ausgabe hat keinen zugehörigen Deinstallationsassistenten. Bitte die installierte Ausgabe öffnen.',
        'This edition has no uninstall wizard of its own. Please open the installed edition.',
      ),
    };
  }
}
module.exports = { uninstallInfo };
