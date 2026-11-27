'use strict';
// Enhanced Metafile (EMF) writer for figures: the vector format Word and PowerPoint paste natively (ChemDraw puts the
// same on the clipboard). Input is the flat item list from src/figure-export.ts (absolute M/L/C/Z paths and text runs
// at their baseline). Reference: [MS-EMF] Enhanced Metafile Format.
//
// Units: one logical unit is 0.01 mm. The reference device is a 96-dpi screen, as in metafiles GDI itself records;
// MM_ANISOTROPIC maps 2540 logical units onto 96 device pixels (one inch). Office sizes the picture from that.

const { tr } = require('./language.cjs');
const { EMF_TAG } = require('./figure-data.cjs');

const UNITS_PER_MM = 100;
const DEVICE_DPI = 96;
const DEVICE = [1920, 1080];
const DEVICE_MM = DEVICE.map(px => Math.round((px / DEVICE_DPI) * 25.4));
const MAX_ITEMS = 200000;
const MAX_SIZE_MM = 2000;

const EMR = {
  HEADER: 1,
  POLYBEZIERTO: 5,
  POLYLINETO: 6,
  SETWINDOWEXTEX: 9,
  SETWINDOWORGEX: 10,
  SETVIEWPORTEXTEX: 11,
  SETVIEWPORTORGEX: 12,
  EOF: 14,
  SETMAPMODE: 17,
  SETBKMODE: 18,
  SETPOLYFILLMODE: 19,
  SETTEXTALIGN: 22,
  SETTEXTCOLOR: 24,
  MOVETOEX: 27,
  SELECTOBJECT: 37,
  CREATEBRUSHINDIRECT: 39,
  DELETEOBJECT: 40,
  BEGINPATH: 59,
  ENDPATH: 60,
  CLOSEFIGURE: 61,
  FILLPATH: 62,
  STROKEANDFILLPATH: 63,
  STROKEPATH: 64,
  SETMITERLIMIT: 58,
  COMMENT: 70,
  EXTCREATEFONTINDIRECTW: 82,
  EXTTEXTOUTW: 84,
  EXTCREATEPEN: 95,
};
const NULL_BRUSH = 0x80000005,
  NULL_PEN = 0x80000008,
  SYSTEM_FONT = 0x8000000d;
const PEN = 1,
  BRUSH = 2,
  FONT = 3;

class RecordWriter {
  constructor() {
    this.records = [];
  }
  /** Adds a record; `fill(buffer)` writes the body after the 8-byte header. Size is padded to 4 bytes. */
  add(type, bodySize, fill) {
    const size = 8 + Math.ceil(bodySize / 4) * 4;
    const buffer = Buffer.alloc(size);
    buffer.writeUInt32LE(type, 0);
    buffer.writeUInt32LE(size, 4);
    if (fill) fill(buffer);
    this.records.push(buffer);
  }
  u32(type, ...values) {
    this.add(type, 4 * values.length, b => values.forEach((v, i) => b.writeUInt32LE(v >>> 0, 8 + 4 * i)));
  }
}

/** COLORREF 0x00BBGGRR; transparency is blended over white (EMF has no alpha for vector drawing). */
function colorRef(paint) {
  const hex = /^#([0-9a-f]{6})$/i.exec(paint.color)?.[1] ?? '000000';
  const alpha = Math.max(0, Math.min(1, Number(paint.opacity ?? 1)));
  const [r, g, b] = [0, 2, 4].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * alpha + 255 * (1 - alpha)));
  return (b << 16) | (g << 8) | r;
}

/** Path data from figure-export (M, L, C, Z with absolute numbers) as subpaths of points. */
function parsePath(d) {
  const tokens = String(d).match(/[MLCZ]|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? [];
  const segments = [];
  let i = 0;
  const point = () => [Number(tokens[i++]), Number(tokens[i++])];
  while (i < tokens.length) {
    const command = tokens[i++].toUpperCase();
    if (command === 'Z') segments.push({ type: 'Z' });
    else if (command === 'M' || command === 'L') segments.push({ type: command, points: [point()] });
    else if (command === 'C') segments.push({ type: 'C', points: [point(), point(), point()] });
    else throw Error(tr('Ungültiger Pfad in der Abbildung.', 'Invalid path in the figure.'));
  }
  if (segments.some(s => s.points?.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))))
    throw Error(tr('Ungültiger Pfad in der Abbildung.', 'Invalid path in the figure.'));
  return segments;
}

/**
 * figure: { width, height, unit: 'mm'|'pt', items } (see src/figure-export.ts).
 * payload: optional base64 text (desktop/figure-data.cjs) stored as a comment so the drawing can be opened again.
 */
function figureToEmf(figure, payload) {
  const toMM = figure?.unit === 'mm' ? 1 : 25.4 / 72;
  const widthMM = Number(figure?.width) * toMM,
    heightMM = Number(figure?.height) * toMM;
  if (!(widthMM > 0 && heightMM > 0 && widthMM <= MAX_SIZE_MM && heightMM <= MAX_SIZE_MM))
    throw Error(tr('Ungültige Abbildungsgröße.', 'Invalid figure size.'));
  if (!Array.isArray(figure.items) || figure.items.length > MAX_ITEMS)
    throw Error(tr('Die Abbildung enthält zu viele Elemente.', 'The figure contains too many elements.'));
  const scale = toMM * UNITS_PER_MM;
  const X = v => Math.round(v * scale);
  const W = Math.max(1, Math.round(widthMM * UNITS_PER_MM)),
    H = Math.max(1, Math.round(heightMM * UNITS_PER_MM));
  const out = new RecordWriter();

  if (payload) {
    const data = Buffer.from(EMF_TAG + payload, 'latin1');
    out.add(EMR.COMMENT, 4 + data.length, b => {
      b.writeUInt32LE(data.length, 8);
      data.copy(b, 12);
    });
  }
  out.u32(EMR.SETMAPMODE, 8); // MM_ANISOTROPIC
  out.u32(EMR.SETWINDOWEXTEX, 2540, 2540);
  out.u32(EMR.SETWINDOWORGEX, 0, 0);
  out.u32(EMR.SETVIEWPORTEXTEX, DEVICE_DPI, DEVICE_DPI);
  out.u32(EMR.SETVIEWPORTORGEX, 0, 0);
  out.u32(EMR.SETBKMODE, 1); // TRANSPARENT
  out.u32(EMR.SETTEXTALIGN, 24); // TA_BASELINE | TA_LEFT
  out.u32(EMR.SETMITERLIMIT, 4);

  const writeRect = (b, at, [x0, y0, x1, y1]) => {
    b.writeInt32LE(x0, at);
    b.writeInt32LE(y0, at + 4);
    b.writeInt32LE(x1, at + 8);
    b.writeInt32LE(y1, at + 12);
  };
  const boundsOf = points => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of points) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return points.length ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  };

  for (const item of figure.items) {
    if (item?.kind === 'path') {
      const fill = item.fill && item.fill.color ? item.fill : null;
      const stroke = item.stroke && item.stroke.color && Number(item.strokeWidth) > 0 ? item.stroke : null;
      if (!fill && !stroke) continue;
      const segments = parsePath(item.d);
      const all = [];
      // Objects: a geometric pen (width in logical units) and a solid brush.
      if (stroke) {
        const cap = { round: 0x0000, square: 0x0100, butt: 0x0200 }[item.cap] ?? 0x0200;
        const join = { round: 0x0000, bevel: 0x1000, miter: 0x2000 }[item.join] ?? 0x2000;
        const dash = Array.isArray(item.dash) ? item.dash.map(v => Math.max(1, X(v))).slice(0, 16) : [];
        const style = 0x00010000 | cap | join | (dash.length ? 7 : 0);
        out.add(EMR.EXTCREATEPEN, 44 + 4 * dash.length, b => {
          b.writeUInt32LE(PEN, 8);
          // offBmi, cbBmi, offBits, cbBits stay 0: a solid pen has no bitmap.
          b.writeUInt32LE(style, 28);
          b.writeUInt32LE(Math.max(1, X(item.strokeWidth)), 32);
          b.writeUInt32LE(0, 36);
          b.writeUInt32LE(colorRef(stroke), 40);
          b.writeUInt32LE(0, 44);
          b.writeUInt32LE(dash.length, 48);
          dash.forEach((v, i) => b.writeUInt32LE(v, 52 + 4 * i));
        });
        out.u32(EMR.SELECTOBJECT, PEN);
      } else out.u32(EMR.SELECTOBJECT, NULL_PEN);
      if (fill) {
        out.add(EMR.CREATEBRUSHINDIRECT, 16, b => {
          b.writeUInt32LE(BRUSH, 8);
          b.writeUInt32LE(0, 12);
          b.writeUInt32LE(colorRef(fill), 16);
          b.writeUInt32LE(0, 20);
        });
        out.u32(EMR.SELECTOBJECT, BRUSH);
        out.u32(EMR.SETPOLYFILLMODE, item.evenOdd ? 1 : 2);
      } else out.u32(EMR.SELECTOBJECT, NULL_BRUSH);

      out.add(EMR.BEGINPATH, 0);
      let lines = [];
      const flushLines = () => {
        if (!lines.length) return;
        const points = lines;
        out.add(EMR.POLYLINETO, 20 + 8 * points.length, b => {
          writeRect(b, 8, boundsOf(points));
          b.writeUInt32LE(points.length, 24);
          points.forEach(([x, y], i) => {
            b.writeInt32LE(x, 28 + 8 * i);
            b.writeInt32LE(y, 32 + 8 * i);
          });
        });
        lines = [];
      };
      for (const segment of segments) {
        if (segment.type === 'Z') {
          flushLines();
          out.add(EMR.CLOSEFIGURE, 0);
          continue;
        }
        const points = segment.points.map(([x, y]) => [X(x), X(y)]);
        all.push(...points);
        if (segment.type === 'M') {
          flushLines();
          out.add(EMR.MOVETOEX, 8, b => {
            b.writeInt32LE(points[0][0], 8);
            b.writeInt32LE(points[0][1], 12);
          });
        } else if (segment.type === 'L') lines.push(points[0]);
        else {
          flushLines();
          out.add(EMR.POLYBEZIERTO, 20 + 24, b => {
            writeRect(b, 8, boundsOf(points));
            b.writeUInt32LE(3, 24);
            points.forEach(([x, y], i) => {
              b.writeInt32LE(x, 28 + 8 * i);
              b.writeInt32LE(y, 32 + 8 * i);
            });
          });
        }
      }
      flushLines();
      out.add(EMR.ENDPATH, 0);
      const bounds = boundsOf(all);
      out.add(fill && stroke ? EMR.STROKEANDFILLPATH : fill ? EMR.FILLPATH : EMR.STROKEPATH, 16, b =>
        writeRect(b, 8, bounds),
      );
      out.u32(EMR.SELECTOBJECT, NULL_PEN);
      out.u32(EMR.SELECTOBJECT, NULL_BRUSH);
      if (stroke) out.u32(EMR.DELETEOBJECT, PEN);
      if (fill) out.u32(EMR.DELETEOBJECT, BRUSH);
    } else if (item?.kind === 'text') {
      const text = String(item.text ?? '').slice(0, 4000);
      if (!text || !item.fill) continue;
      const size = Math.max(1, X(Number(item.size) || 1));
      const face = String(item.family || 'Arial').slice(0, 31);
      // Font: height < 0 means the em size (not the cell height), as the SVG font-size.
      out.add(EMR.EXTCREATEFONTINDIRECTW, 4 + 92, b => {
        b.writeUInt32LE(FONT, 8);
        b.writeInt32LE(-size, 12);
        b.writeInt32LE(0, 16);
        const escapement = Math.round(-(Number(item.rotate) || 0) * 10);
        b.writeInt32LE(escapement, 20);
        b.writeInt32LE(escapement, 24);
        b.writeInt32LE(item.bold ? 700 : 400, 28);
        b.writeUInt8(item.italic ? 1 : 0, 32);
        b.writeUInt8(0, 33);
        b.writeUInt8(0, 34);
        b.writeUInt8(1, 35); // DEFAULT_CHARSET
        b.writeUInt8(4, 36); // OUT_TT_PRECIS
        b.writeUInt8(0, 37);
        b.writeUInt8(5, 38);
        /* CLEARTYPE_QUALITY */ b.writeUInt8(0, 39);
        b.write(face, 40, 62, 'utf16le');
      });
      out.u32(EMR.SELECTOBJECT, FONT);
      out.u32(EMR.SETTEXTCOLOR, colorRef(item.fill));
      // Character advances in logical units, rounded without drift.
      const advances =
        Array.isArray(item.advances) && item.advances.length === text.length ? item.advances.map(Number) : null;
      const dx = [];
      if (advances) {
        let sum = 0,
          previous = 0;
        for (const advance of advances) {
          sum += Number.isFinite(advance) ? advance : 0;
          const next = X(sum);
          dx.push(next - previous);
          previous = next;
        }
      }
      const x = X(Number(item.x)),
        y = X(Number(item.y));
      const stringBytes = Buffer.from(text, 'utf16le'),
        stringSize = Math.ceil(stringBytes.length / 4) * 4;
      const offString = 76,
        offDx = dx.length ? offString + stringSize : 0;
      const width = dx.reduce((a, b) => a + b, 0) || size * text.length;
      out.add(EMR.EXTTEXTOUTW, 68 + stringSize + 4 * dx.length, b => {
        writeRect(b, 8, [x, y - size, x + width, y + Math.round(size / 3)]);
        b.writeUInt32LE(1, 24); // GM_COMPATIBLE
        b.writeFloatLE(1, 28);
        b.writeFloatLE(1, 32);
        b.writeInt32LE(x, 36);
        b.writeInt32LE(y, 40);
        b.writeUInt32LE(text.length, 44);
        b.writeUInt32LE(offString, 48);
        b.writeUInt32LE(0, 52); // options
        writeRect(b, 56, [0, 0, -1, -1]);
        b.writeUInt32LE(offDx, 72);
        stringBytes.copy(b, offString);
        dx.forEach((v, i) => b.writeInt32LE(v, offDx + 4 * i));
      });
      out.u32(EMR.SELECTOBJECT, SYSTEM_FONT);
      out.u32(EMR.DELETEOBJECT, FONT);
    }
  }
  out.add(EMR.EOF, 12, b => {
    b.writeUInt32LE(0, 8);
    b.writeUInt32LE(16, 12);
    b.writeUInt32LE(20, 16);
  });

  // Header last: it needs the total size and record count.
  const description = Buffer.from('Molecule Studio\0Abbildung\0\0', 'utf16le');
  const headerBody = 100 + description.length;
  const header = Buffer.alloc(8 + Math.ceil(headerBody / 4) * 4);
  const bytes = header.length + out.records.reduce((sum, r) => sum + r.length, 0);
  header.writeUInt32LE(EMR.HEADER, 0);
  header.writeUInt32LE(header.length, 4);
  const pixels = mm => Math.max(1, Math.round((mm / 25.4) * DEVICE_DPI));
  writeRect(header, 8, [0, 0, pixels(widthMM) - 1, pixels(heightMM) - 1]); // bounds, device pixels (inclusive)
  writeRect(header, 24, [0, 0, W, H]); // frame, 0.01 mm
  header.writeUInt32LE(0x464d4520, 40); // " EMF"
  header.writeUInt32LE(0x00010000, 44);
  header.writeUInt32LE(bytes, 48);
  header.writeUInt32LE(out.records.length + 1, 52);
  header.writeUInt16LE(4, 56); // handles: index 0 is reserved, then pen, brush, font
  header.writeUInt16LE(0, 58);
  header.writeUInt32LE(description.length / 2, 60);
  header.writeUInt32LE(108, 64);
  header.writeUInt32LE(0, 68); // palette entries
  header.writeInt32LE(DEVICE[0], 72);
  header.writeInt32LE(DEVICE[1], 76); // reference device, pixels
  header.writeInt32LE(DEVICE_MM[0], 80);
  header.writeInt32LE(DEVICE_MM[1], 84); // and millimetres
  header.writeUInt32LE(0, 88);
  header.writeUInt32LE(0, 92);
  header.writeUInt32LE(0, 96); // no pixel format, no OpenGL
  header.writeUInt32LE(DEVICE_MM[0] * 1000, 100);
  header.writeUInt32LE(DEVICE_MM[1] * 1000, 104); // micrometres
  description.copy(header, 108);
  return Buffer.concat([header, ...out.records]);
}

module.exports = { figureToEmf, parsePath, colorRef };
