'use strict';
// The drawing inside an exported or copied figure, so that Molecule Studio can open it again for editing
// (copy the picture in Word, paste it into Molecule Studio). The drawing travels as deflated, base64-encoded JSON:
//   SVG: <metadata><molecule-studio …>DATA</molecule-studio></metadata>
//   PNG: a tEXt chunk with the keyword "MoleculeStudio"
//   EMF: an EMR_COMMENT record whose data starts with "MSTUDIO1"
// Payload: { app: 'Molecule Studio', version, kind: 'octet', name, octet } (octet = the Octet drawing as JSON text).

const { tr } = require('./language.cjs');
const zlib = require('node:zlib');
const { crc32 } = require('./png-resolution.cjs');

const KEYWORD = 'MoleculeStudio';
const EMF_TAG = 'MSTUDIO1';
const MAX_PAYLOAD = 8 * 1024 * 1024; // decoded JSON
const MAX_ENCODED = 4 * 1024 * 1024;

function encodePayload(payload) {
  const json = JSON.stringify(payload);
  if (Buffer.byteLength(json) > MAX_PAYLOAD)
    throw Error(tr('Die Zeichnung ist zu groß für die Abbildung.', 'The drawing is too large for the figure.'));
  return zlib.deflateSync(json, { level: 9 }).toString('base64');
}

/** Returns the payload object, or null for anything that is not a valid Molecule Studio payload. */
function decodePayload(encoded) {
  try {
    if (typeof encoded !== 'string' || encoded.length > MAX_ENCODED || !/^[A-Za-z0-9+/=\s]+$/.test(encoded))
      return null;
    const json = zlib.inflateSync(Buffer.from(encoded, 'base64'), { maxOutputLength: MAX_PAYLOAD }).toString('utf8');
    const payload = JSON.parse(json);
    if (!payload || payload.app !== 'Molecule Studio' || payload.kind !== 'octet' || typeof payload.octet !== 'string')
      return null;
    return {
      name: typeof payload.name === 'string' ? payload.name.slice(0, 200) : '',
      octet: payload.octet,
      version: String(payload.version || ''),
    };
  } catch {
    return null;
  }
}

// --- SVG ------------------------------------------------------------------------------------------------------------

function svgWithPayload(svg, encoded) {
  if (!encoded) return svg;
  return svg.replace(
    /^<svg\b[^>]*>/,
    open =>
      open +
      '<metadata><molecule-studio xmlns="https://moleculestudio.org/figure" encoding="deflate-base64">' +
      encoded +
      '</molecule-studio></metadata>',
  );
}

function payloadFromSvg(text) {
  const match = /<molecule-studio\b[^>]*>([A-Za-z0-9+/=\s]+)<\/molecule-studio>/.exec(
    String(text).slice(0, 2 * MAX_ENCODED),
  );
  return match ? decodePayload(match[1]) : null;
}

// --- PNG ------------------------------------------------------------------------------------------------------------

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** Inserts (or replaces) the tEXt chunk right after IHDR. */
function pngWithPayload(png, encoded) {
  if (!encoded) return png;
  const parts = [png.subarray(0, 8)];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset),
      end = offset + 12 + length,
      type = png.toString('ascii', offset + 4, offset + 8);
    if (end > png.length) throw Error(tr('Unvollständiges PNG.', 'Incomplete PNG.'));
    const isOurs =
      type === 'tEXt' && png.toString('latin1', offset + 8, offset + 8 + KEYWORD.length + 1) === KEYWORD + '\0';
    if (!isOurs) parts.push(png.subarray(offset, end));
    if (type === 'IHDR') parts.push(chunk('tEXt', Buffer.from(KEYWORD + '\0' + encoded, 'latin1')));
    offset = end;
  }
  return Buffer.concat(parts);
}

function payloadFromPng(png) {
  if (!Buffer.isBuffer(png) || png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    return null;
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset),
      type = png.toString('ascii', offset + 4, offset + 8),
      end = offset + 12 + length;
    if (end > png.length) return null;
    if (type === 'tEXt') {
      const text = png.toString('latin1', offset + 8, offset + 8 + length);
      if (text.startsWith(KEYWORD + '\0')) return decodePayload(text.slice(KEYWORD.length + 1));
    }
    if (type === 'IDAT' || type === 'IEND') return null; // our chunk sits before the image data
    offset = end;
  }
  return null;
}

// --- EMF ------------------------------------------------------------------------------------------------------------

const EMR_COMMENT = 70,
  EMR_EOF = 14;

/** Finds our comment in an Enhanced Metafile (also when Office wrapped our metafile into its own). */
function payloadFromEmf(emf) {
  if (!Buffer.isBuffer(emf) || emf.length < 88) return null;
  for (let offset = 0; offset + 8 <= emf.length;) {
    const type = emf.readUInt32LE(offset),
      size = emf.readUInt32LE(offset + 4);
    if (size < 8 || size % 4 || offset + size > emf.length) break;
    if (type === EMR_COMMENT && size >= 12 + EMF_TAG.length) {
      const length = emf.readUInt32LE(offset + 8);
      const data = emf.subarray(offset + 12, offset + 12 + Math.min(length, size - 12));
      if (data.toString('latin1', 0, EMF_TAG.length) === EMF_TAG)
        return decodePayload(data.toString('latin1', EMF_TAG.length));
    }
    if (type === EMR_EOF) break;
    offset += size;
  }
  // Office may embed the original metafile in a GDI comment; search the bytes as a last resort.
  const at = emf.indexOf(EMF_TAG, 0, 'latin1');
  if (at < 0) return null;
  // EMF+ (GDI+ AddMetafileComment, desktop/native/FigureMetafile.cs): an EmfPlusComment record whose DataSize field
  // sits right before the data; the next record follows without a terminating zero.
  if (at >= 4) {
    const length = emf.readUInt32LE(at - 4);
    if (length > EMF_TAG.length && at + length <= emf.length) {
      const found = decodePayload(emf.toString('latin1', at + EMF_TAG.length, at + length));
      if (found) return found;
    }
  }
  const end = emf.indexOf(0, at + EMF_TAG.length);
  return decodePayload(emf.toString('latin1', at + EMF_TAG.length, end < 0 ? emf.length : end));
}

module.exports = {
  encodePayload,
  decodePayload,
  svgWithPayload,
  payloadFromSvg,
  pngWithPayload,
  payloadFromPng,
  payloadFromEmf,
  EMF_TAG,
};
