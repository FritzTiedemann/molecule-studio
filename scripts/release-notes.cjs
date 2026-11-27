'use strict';
// The text of a GitHub release: the version's section of CHANGELOG.md, how to install, and the setup's SHA-256.
// The README stays short; what a version brings is written here, once per version.
//   scripts\node.cmd scripts\release-notes.cjs [--version 5.6.7] [--release <folder>]
// Writes <release folder>\release-notes-<version>.md.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const project = path.resolve(__dirname, '..');
const option = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};

/** The section "## <version> – <date>" of a changelog, without its heading; undefined when there is none. */
function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => line.startsWith('## ' + version + ' '));
  if (start < 0) return undefined;
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return {
    date: lines[start].split('–')[1]?.trim() || '',
    body: lines
      .slice(start + 1, end < 0 ? undefined : end)
      .join('\n')
      .trim(),
  };
}

function notes({ version, changelog, setupName, sha256 }) {
  const section = changelogSection(changelog, version);
  if (!section) throw Error(`CHANGELOG.md hat keinen Abschnitt „## ${version}“.`);
  return [
    `Molecule Studio ${version}${section.date ? ' – ' + section.date : ''}`,
    '',
    section.body,
    '',
    '### Installieren',
    `\`${setupName}\` herunterladen und ausführen (Windows 10/11, 64 Bit). Das Setup ist nicht signiert: bei der`,
    'Windows-Warnung *Weitere Informationen* und dann *Trotzdem ausführen*. Vorhandene Installationen bieten das Update',
    'von selbst an.',
    '',
    `SHA-256: \`${sha256}\``,
    '',
  ].join('\n');
}

if (require.main === module) {
  const pkg = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8'));
  const version = option('version', pkg.version);
  const release = path.resolve(project, option('release', 'release'));
  const setupName = `MoleculeStudio-Setup-${version}-x64.exe`;
  const setup = path.join(release, setupName);
  if (!fs.existsSync(setup)) throw Error('Setup fehlt: ' + setup);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(setup)).digest('hex');
  const text = notes({
    version,
    changelog: fs.readFileSync(path.join(project, 'CHANGELOG.md'), 'utf8'),
    setupName,
    sha256,
  });
  const out = path.join(release, `release-notes-${version}.md`);
  fs.writeFileSync(out, text);
  console.log('Release-Text: ' + out);
}

module.exports = { changelogSection, notes };
