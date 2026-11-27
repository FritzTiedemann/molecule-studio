const { tr } = require('./language.cjs');
('use strict');
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function withResolution(png, widthMM, heightMM) {
  if (!Number.isFinite(widthMM) || !Number.isFinite(heightMM) || widthMM <= 0 || heightMM <= 0) return png;
  if (!Buffer.isBuffer(png) || png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    throw Error(tr('Ungültiges PNG.', 'Invalid PNG.'));
  const data = Buffer.alloc(9);
  data.writeUInt32BE(Math.round((png.readUInt32BE(16) / widthMM) * 1000), 0);
  data.writeUInt32BE(Math.round((png.readUInt32BE(20) / heightMM) * 1000), 4);
  data[8] = 1;
  const type = Buffer.from('pHYs'),
    chunk = Buffer.alloc(21);
  chunk.writeUInt32BE(9, 0);
  type.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([type, data])), 17);
  const parts = [png.subarray(0, 8)];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset),
      end = offset + 12 + length;
    if (end > png.length) throw Error(tr('Unvollständiges PNG.', 'Incomplete PNG.'));
    const name = png.toString('ascii', offset + 4, offset + 8);
    if (name !== 'pHYs') parts.push(png.subarray(offset, end));
    if (name === 'IHDR') parts.push(chunk);
    offset = end;
  }
  return Buffer.concat(parts);
}
module.exports = { withResolution, crc32 };
