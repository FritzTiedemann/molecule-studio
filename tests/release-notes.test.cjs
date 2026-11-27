'use strict';
// The text of a release (scripts/release-notes.cjs): the version's CHANGELOG section, install hint and checksum.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { changelogSection, notes } = require('../scripts/release-notes.cjs');

const changelog =
  '# Änderungen\n\n## 5.6.7 – 24.11.2026\n\n### Fehlerbehebungen\n- Eins\n\n## 5.6.6 – 23.11.2026\n- Alt\n';

test('the section of one version, without the next one', () => {
  assert.deepEqual(changelogSection(changelog, '5.6.7'), { date: '24.11.2026', body: '### Fehlerbehebungen\n- Eins' });
  assert.equal(changelogSection(changelog, '5.6.6').body, '- Alt');
  assert.equal(changelogSection(changelog, '5.6'), undefined);
});

test('release text: heading, changes, install hint, checksum', () => {
  const text = notes({ version: '5.6.7', changelog, setupName: 'MoleculeStudio-Setup-5.6.7-x64.exe', sha256: 'ab12' });
  assert.match(text, /^Molecule Studio 5\.6\.7 – 24\.11\.2026\n/);
  assert.match(text, /- Eins/);
  assert.doesNotMatch(text, /- Alt/);
  assert.match(text, /SHA-256: `ab12`/);
  assert.throws(() => notes({ version: '9.9.9', changelog, setupName: 'x', sha256: 'y' }), /keinen Abschnitt/);
});
