'use strict';
// Figures for Office: the EMF writer and the drawing embedded in SVG, PNG and EMF (desktop/emf.cjs, figure-data.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { figureToEmf, parsePath, colorRef } = require('../desktop/emf.cjs');
const data = require('../desktop/figure-data.cjs');
const { crc32 } = require('../desktop/png-resolution.cjs');

const ink = { color: '#0f172a', opacity: 1 };
const figure = {
  width: 60,
  height: 30,
  unit: 'mm',
  items: [
    {
      kind: 'path',
      d: 'M5 25L20 5L35 25Z',
      fill: ink,
      evenOdd: false,
      stroke: null,
      strokeWidth: 0,
      cap: 'butt',
      join: 'miter',
      dash: [],
    },
    {
      kind: 'path',
      d: 'M40 5C50 5 55 15 50 25',
      fill: null,
      evenOdd: false,
      stroke: ink,
      strokeWidth: 0.35,
      cap: 'round',
      join: 'round',
      dash: [1, 0.5],
    },
    {
      kind: 'text',
      x: 8,
      y: 28,
      text: 'NH₄⁺',
      advances: [2, 2, 1.2, 1.2],
      size: 3.5,
      family: 'Arial',
      bold: false,
      italic: false,
      fill: ink,
      rotate: 0,
    },
  ],
};
const drawing = { app: 'Molecule Studio', kind: 'octet', name: 'Ammonium', octet: '{"atoms":[]}', version: '5.5.0' };

/** Records of an EMF: [type, size, offset]. */
function records(emf) {
  const out = [];
  for (let offset = 0; offset < emf.length;) {
    const type = emf.readUInt32LE(offset),
      size = emf.readUInt32LE(offset + 4);
    assert.ok(size >= 8 && size % 4 === 0, 'record size is a multiple of 4');
    out.push([type, size, offset]);
    offset += size;
  }
  return out;
}

test('EMF: valid header, record chain and true size', () => {
  const emf = figureToEmf(figure);
  const list = records(emf);
  assert.equal(list[0][0], 1, 'starts with EMR_HEADER');
  assert.equal(list.at(-1)[0], 14, 'ends with EMR_EOF');
  assert.equal(emf.readUInt32LE(40), 0x464d4520, 'signature');
  assert.equal(emf.readUInt32LE(48), emf.length, 'header states the file size');
  assert.equal(emf.readUInt32LE(52), list.length, 'header states the record count');
  // Frame in 0.01 mm = the figure's size.
  assert.deepEqual([emf.readInt32LE(32), emf.readInt32LE(36)], [6000, 3000]);
  const types = new Set(list.map(r => r[0]));
  for (const type of [
    5 /* POLYBEZIERTO */, 62 /* FILLPATH */, 64 /* STROKEPATH */, 84 /* EXTTEXTOUTW */, 95 /* EXTCREATEPEN */,
  ])
    assert.ok(types.has(type), 'record ' + type);
});

test('EMF: text keeps its characters and measured advances', () => {
  const emf = figureToEmf(figure);
  const [, , offset] = records(emf).find(r => r[0] === 84);
  const chars = emf.readUInt32LE(offset + 44),
    offString = emf.readUInt32LE(offset + 48),
    offDx = emf.readUInt32LE(offset + 72);
  assert.equal(emf.toString('utf16le', offset + offString, offset + offString + 2 * chars), 'NH₄⁺');
  const dx = Array.from({ length: chars }, (_, i) => emf.readInt32LE(offset + offDx + 4 * i));
  assert.deepEqual(dx, [200, 200, 120, 120], 'advances in 0.01 mm');
});

test('EMF: points in pt figures are converted to mm', () => {
  const emf = figureToEmf({ ...figure, unit: 'pt', width: 72, height: 36 });
  assert.deepEqual([emf.readInt32LE(32), emf.readInt32LE(36)], [2540, 1270]);
});

test('EMF: rejects broken input', () => {
  assert.throws(() => figureToEmf({ ...figure, width: 0 }));
  assert.throws(() => figureToEmf({ ...figure, items: [{ kind: 'path', d: 'M1 1Q2 2 3 3', fill: ink }] }));
  assert.throws(() => parsePath('M 1 NaN'));
});

test('colours are blended over white for transparency', () => {
  assert.equal(colorRef({ color: '#ff0000', opacity: 1 }), 0x0000ff);
  assert.equal(colorRef({ color: '#000000', opacity: 0.5 }), 0x808080);
});

test('drawing travels inside EMF, SVG and PNG and comes back unchanged', () => {
  const encoded = data.encodePayload(drawing);
  const back = data.payloadFromEmf(figureToEmf(figure, encoded));
  assert.deepEqual(back, { name: 'Ammonium', octet: drawing.octet, version: '5.5.0' });
  const svg = data.svgWithPayload(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0"/></svg>',
    encoded,
  );
  assert.match(svg, /^<svg[^>]*><metadata>/);
  assert.deepEqual(data.payloadFromSvg(svg), back);
  // A minimal PNG: signature, IHDR, IEND.
  const chunk = (type, body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length);
    b.write(type, 4, 'ascii');
    body.copy(b, 8);
    b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), body])), 8 + body.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc(5))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const tagged = data.pngWithPayload(png, encoded);
  assert.deepEqual(data.payloadFromPng(tagged), back);
  assert.deepEqual(data.payloadFromPng(data.pngWithPayload(tagged, encoded)), back, 'tagging twice keeps one chunk');
  assert.equal(data.payloadFromPng(png), null);
});

test('drawing comes back from an EMF+ comment (GDI+), where no zero ends it', () => {
  const encoded = data.encodePayload(drawing),
    body = Buffer.from(data.EMF_TAG + encoded, 'latin1');
  // EmfPlusComment: Type, Flags, Size, DataSize, data; padded, then the next EMF+ record (no zero in between).
  const padded = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 0x41)]);
  const record = Buffer.alloc(12);
  record.writeUInt16LE(0x4003);
  record.writeUInt32LE(12 + padded.length, 4);
  record.writeUInt32LE(body.length, 8);
  const next = Buffer.from('0240000014000000ffffffff', 'hex');
  const emf = Buffer.concat([Buffer.alloc(88, 1), record, padded, next]);
  assert.deepEqual(data.payloadFromEmf(emf), { name: 'Ammonium', octet: drawing.octet, version: '5.5.0' });
});

test('foreign or damaged payloads are ignored', () => {
  assert.equal(data.decodePayload('not base64 !'), null);
  assert.equal(
    data.decodePayload(
      zlib.deflateSync(JSON.stringify({ app: 'Other', kind: 'octet', octet: 'x' })).toString('base64'),
    ),
    null,
  );
  assert.equal(data.decodePayload(Buffer.from('plain').toString('base64')), null);
  assert.equal(data.payloadFromSvg('<svg><metadata>nothing</metadata></svg>'), null);
  assert.equal(data.payloadFromEmf(Buffer.alloc(100)), null);
});
