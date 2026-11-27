'use strict';
// Writes ml-manifest.json for the AI reaction models (files, SHA-256, components; see desktop/components.cjs).
//   scripts\node.cmd scripts\ml-inventory.cjs <add-on folder>
// Called by scripts/build-ml-addon.ps1 on its staging folder; the manifest is installed with the add-on.
const fs = require('node:fs');
const path = require('node:path');
const { inventory } = require('../desktop/components.cjs');

(async () => {
  const root = path.resolve(process.argv[2] || '');
  if (!fs.existsSync(path.join(root, 'runtime'))) throw Error('Kein Zusatzpaket-Ordner: ' + root);
  const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const { entries, components } = await inventory(root, 'ml');
  fs.writeFileSync(
    path.join(root, 'ml-manifest.json'),
    JSON.stringify({ product: 'org.moleculestudio.ml', kind: 'ml', version, components, entries }),
  );
  console.log('ml-manifest.json: ' + entries.length + ' Dateien, ' + Object.keys(components).join(', '));
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
