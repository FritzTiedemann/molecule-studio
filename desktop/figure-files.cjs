'use strict';
// Writing exported figures. The renderer sends the flat figure (src/figure-export.ts): plain SVG plus its item list.
//   svg   the flat SVG with the drawing as metadata (Word, PowerPoint, Inkscape, LaTeX via Inkscape)
//   emf   Enhanced Metafile (older Office versions, LibreOffice)
//   png   bitmap at the chosen resolution with the physical size and the drawing inside
//   jpg   bitmap on white
//   pdf   vector PDF (Chromium), page = figure size
// (Until 5.4 there was also a one-picture DOCX; copying for Word and the SVG replace it.)
const { nativeImage } = require('electron');
const { assertSafeSvg, pageSize, withRenderedSvg, capturePng } = require('./svg-export.cjs');
const { figureToEmf } = require('./emf.cjs');
const { encodePayload, svgWithPayload, pngWithPayload } = require('./figure-data.cjs');

const FORMATS = {
  svg: { label: 'SVG', extension: 'svg' },
  emf: { label: 'EMF', extension: 'emf' },
  png: { label: 'PNG', extension: 'png' },
  jpg: { label: 'JPEG', extension: 'jpg' },
  bmp: { label: 'BMP', extension: 'bmp' },
  pdf: { label: 'PDF', extension: 'pdf' },
};
const MAX_PIXELS = 8000;

/** Pixel size for a figure of widthMM × heightMM at `dpi`, at most MAX_PIXELS on the longer side. */
function pixelSize(widthMM, heightMM, dpi) {
  const wanted = Math.max(72, Math.min(1200, Number(dpi) || 600));
  const fit = Math.min(1, MAX_PIXELS / ((widthMM / 25.4) * wanted), MAX_PIXELS / ((heightMM / 25.4) * wanted));
  return {
    width: Math.max(1, Math.round((widthMM / 25.4) * wanted * fit)),
    height: Math.max(1, Math.round((heightMM / 25.4) * wanted * fit)),
    dpi: wanted * fit,
  };
}

/** The drawing to embed, encoded, or '' (pages with several drawings carry none). */
function payloadOf(drawing, version) {
  if (!drawing || typeof drawing.octet !== 'string' || !drawing.octet) return '';
  return encodePayload({
    app: 'Molecule Studio',
    version,
    kind: 'octet',
    name: String(drawing.name || '').slice(0, 200),
    octet: drawing.octet,
  });
}

/** Renders the figure's SVG to a PNG of `size` pixels (physical size and drawing included). */
async function renderPng({ svg, widthMM, heightMM, transparent, size, payload }) {
  const page = pageSize({ width: size.width, height: size.height, widthMM, heightMM });
  return withRenderedSvg({ svg, width: size.width, height: size.height, transparent, page }, async output => {
    const png = await capturePng(output, {
      width: size.width,
      height: size.height,
      widthMM,
      heightMM,
      physical: page.physical,
    });
    return pngWithPayload(png, payload);
  });
}

/**
 * o: { format, svg (flat), figure, widthMM, heightMM, transparent, dpi, drawing: {name, octet} }.
 * Returns the bytes to write.
 */
/** metafile(figure, payload): EMF+ maker (desktop/office-clipboard.cjs); without it the plain EMF writer is used. */
async function figureFile(o, version, { metafile } = {}) {
  const format = FORMATS[o.format] ? o.format : 'svg';
  const svg = assertSafeSvg(o.svg);
  const widthMM = Number(o.widthMM),
    heightMM = Number(o.heightMM);
  if (!(widthMM >= 1 && heightMM >= 1 && widthMM <= 2000 && heightMM <= 2000))
    throw Error('Ungültige Abbildungsgröße.');
  const payload = payloadOf(o.drawing, version);
  if (format === 'svg')
    return Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n' + svgWithPayload(svg, payload), 'utf8');
  if (format === 'emf') return metafile ? metafile(o.figure, payload) : figureToEmf(o.figure, payload);
  const transparent = !!o.transparent && format !== 'jpg' && format !== 'bmp';
  if (format === 'png' || format === 'jpg' || format === 'bmp') {
    const png = await renderPng({
      svg,
      widthMM,
      heightMM,
      transparent,
      size: pixelSize(widthMM, heightMM, o.dpi),
      payload: format === 'png' ? payload : '',
    });
    if (format === 'bmp') return bmpOf(nativeImage.createFromBuffer(png));
    return format === 'png' ? png : nativeImage.createFromBuffer(png).toJPEG(92);
  }
  // PDF: vector output from Chromium, page exactly the figure.
  const size = pixelSize(widthMM, heightMM, 96);
  const page = pageSize({ width: size.width, height: size.height, widthMM, heightMM });
  return withRenderedSvg({ svg, width: size.width, height: size.height, transparent: false, page }, output =>
    output.webContents.printToPDF({
      printBackground: true,
      pageSize: { width: page.width, height: page.height },
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    }),
  );
}

/** A 24-bit Windows bitmap (BMP) of an image, on white (Octet 1.1.2: File → More Formats → Export BMP). */
function bmpOf(image) {
  const { width, height } = image.getSize(),
    bgra = image.toBitmap(),
    row = Math.ceil((width * 3) / 4) * 4,
    out = Buffer.alloc(54 + row * height);
  out.write('BM', 0, 'ascii');
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22); // bottom-up rows
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(row * height, 34);
  out.writeInt32LE(23622, 38); // 600 dpi
  out.writeInt32LE(23622, 42);
  for (let y = 0; y < height; y++) {
    const to = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4,
        a = bgra[from + 3] / 255;
      for (let c = 0; c < 3; c++) out[to + x * 3 + c] = Math.round(bgra[from + c] * a + 255 * (1 - a));
    }
  }
  return out;
}

module.exports = { FORMATS, figureFile, renderPng, pixelSize, payloadOf, bmpOf };
