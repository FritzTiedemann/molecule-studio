const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { withResolution, crc32 } = require('../desktop/png-resolution.cjs');
const original = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD2sAAAAASUVORK5CYII=',
  'base64',
);
test('PNG resolution uses physical millimetres and preserves pixels and source bytes', () => {
  const before = Buffer.from(original),
    result = withResolution(original, 25.4 / 300, 25.4 / 300),
    p = result.indexOf(Buffer.from('pHYs'));
  assert.deepEqual(original, before);
  assert.equal(result.readUInt32BE(16), 1);
  assert.equal(result.readUInt32BE(20), 1);
  assert.equal(result.readUInt32BE(p + 4), 11811);
  assert.equal(result.readUInt32BE(p + 8), 11811);
  assert.equal(result[p + 12], 1);
  assert(result.includes(original.subarray(original.indexOf(Buffer.from('IDAT')))));
});
test('resolution updates replace old metadata and use the standard PNG CRC polynomial', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  const result = withResolution(withResolution(original, 1, 1), 2, 2),
    p = result.indexOf(Buffer.from('pHYs'));
  assert.equal(result.toString('latin1').split('pHYs').length, 2);
  assert.equal(result.readUInt32BE(p + 4), 500);
  assert.equal(result.readUInt32BE(p + 8), 500);
});
