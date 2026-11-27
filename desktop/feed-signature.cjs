'use strict';
// Signatures of the update feed (the version list, desktop/updates.cjs). The feed carries the SHA-256 of every file
// an update downloads, so a valid signature on the feed covers the whole update.
//
// The private key stays on the developer's computer (%USERPROFILE%\.molecule-studio\update-feed-signing-key.pem,
// made by scripts/update-feed-key.cjs); the public key is in package.json ("updateFeedKey"). The fallback server
// (the developer's laptop, scripts/publish-server.cjs) is easier to break into than GitHub: the program accepts a
// feed from it only with a valid signature, so a changed feed there cannot install anything.
//
// Ed25519 over the feed's exact bytes; the signature file next to the feed ("<feed>.sig") holds it in Base64.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Where the private key lives on the developer's computer (never in the project folder). */
const PRIVATE_KEY_FILE = path.join(os.homedir(), '.molecule-studio', 'update-feed-signing-key.pem');

/** The public key from package.json's "updateFeedKey" (Base64 of the SPKI form), or null when it is not valid. */
function publicKey(base64) {
  try {
    const key = crypto.createPublicKey({ key: Buffer.from(String(base64), 'base64'), format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

/** True when `signature` (Base64) is a valid Ed25519 signature of `text` for the public key (Base64 SPKI). */
function verifyFeed(text, signature, keyBase64) {
  const key = publicKey(keyBase64);
  if (!key || typeof signature !== 'string') return false;
  try {
    return crypto.verify(null, Buffer.from(text, 'utf8'), key, Buffer.from(signature.trim(), 'base64'));
  } catch {
    return false;
  }
}

/** Signs `text` with the private key file; the signature in Base64. */
function signFeed(text, keyFile = PRIVATE_KEY_FILE) {
  const key = crypto.createPrivateKey(fs.readFileSync(keyFile));
  return crypto.sign(null, Buffer.from(text, 'utf8'), key).toString('base64');
}

/** A new key pair: the private key as PEM, the public key as Base64 SPKI (for package.json). */
function newKeyPair() {
  const { publicKey: pub, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    privatePem: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    publicBase64: pub.export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}

module.exports = { PRIVATE_KEY_FILE, verifyFeed, signFeed, newKeyPair, publicKey };
