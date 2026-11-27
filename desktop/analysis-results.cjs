'use strict';
const { tr } = require('./language.cjs');
const { gzip, gunzip } = require('node:zlib');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const zip = promisify(gzip),
  unzip = promisify(gunzip),
  MAX_RAW = 64 * 1024 * 1024,
  MAX_PACKED = 8 * 1024 * 1024;
const hash = b => createHash('sha256').update(b).digest('hex');
async function pack(value) {
  const raw = Buffer.from(JSON.stringify(value), 'utf8');
  if (raw.length > MAX_RAW)
    throw Error(
      tr(
        'Dieses Ergebnis überschreitet die Speichergrenze von 64 MB.',
        'This result exceeds the storage limit of 64 MB.',
      ),
    );
  const compressed = await zip(raw, { level: 6 });
  if (compressed.length > MAX_PACKED)
    throw Error(
      tr(
        'Dieses Ergebnis ist komprimiert größer als 8 MB. Vorhandene Ergebnisse bleiben erhalten.',
        'This result is larger than 8 MB compressed. Existing results are kept.',
      ),
    );
  return { codec: 'gzip-base64', data: compressed.toString('base64'), bytes: raw.length, sha256: hash(raw) };
}
async function unpack(record) {
  if (
    !record ||
    record.codec !== 'gzip-base64' ||
    typeof record.data !== 'string' ||
    record.data.length > Math.ceil(MAX_PACKED / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(record.data) ||
    !Number.isSafeInteger(record.bytes) ||
    record.bytes < 1 ||
    record.bytes > MAX_RAW ||
    !/^[a-f0-9]{64}$/.test(record.sha256 || '')
  )
    throw Error(
      tr(
        'Die gespeicherten Ergebnisdaten sind ungültig oder zu groß.',
        'The saved result data are invalid or too large.',
      ),
    );
  const raw = await unzip(Buffer.from(record.data, 'base64'), { maxOutputLength: MAX_RAW });
  if (raw.length !== record.bytes || hash(raw) !== record.sha256)
    throw Error(tr('Die gespeicherten Ergebnisdaten sind beschädigt.', 'The saved result data are damaged.'));
  return JSON.parse(raw.toString('utf8'));
}
module.exports = { pack, unpack, MAX_RAW, MAX_PACKED };
