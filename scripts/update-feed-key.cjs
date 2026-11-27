'use strict';
// Creates the key pair that signs the update feed (desktop/feed-signature.cjs), once per developer computer.
//   scripts\node.cmd scripts\update-feed-key.cjs
// The private key goes to %USERPROFILE%\.molecule-studio\update-feed-signing-key.pem (outside the project, never in
// Git); the public key is written to package.json ("updateFeedKey"). An existing key is never replaced: programs in
// use accept only feeds signed with it. Keep a copy of the private key in a safe place (password manager) – without
// it no further fallback updates can be signed for installed programs.
const fs = require('node:fs');
const path = require('node:path');
const { PRIVATE_KEY_FILE, newKeyPair, signFeed, verifyFeed } = require('../desktop/feed-signature.cjs');

const pkgFile = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
if (fs.existsSync(PRIVATE_KEY_FILE)) {
  console.log('Schlüssel vorhanden: ' + PRIVATE_KEY_FILE);
} else {
  const { privatePem, publicBase64 } = newKeyPair();
  fs.mkdirSync(path.dirname(PRIVATE_KEY_FILE), { recursive: true });
  fs.writeFileSync(PRIVATE_KEY_FILE, privatePem, { mode: 0o600 });
  pkg.updateFeedKey = publicBase64;
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  console.log('Neuer Schlüssel: ' + PRIVATE_KEY_FILE + '\nÖffentlicher Schlüssel in package.json (updateFeedKey).');
}
// The key in package.json must belong to the private key.
const probe = 'Molecule Studio';
if (!verifyFeed(probe, signFeed(probe), pkg.updateFeedKey)) {
  console.error('package.json "updateFeedKey" passt nicht zum privaten Schlüssel.');
  process.exit(1);
}
console.log('Schlüsselpaar geprüft.');
