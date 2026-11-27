'use strict';
// Rendering of exported drawings (SVG → PNG/PDF/DOCX/print) in a hidden, sandboxed window.
const { BrowserWindow } = require('electron');
const { withResolution } = require('./png-resolution.cjs');

const MAX_SVG_CHARS = 12 * 1024 * 1024;

/** Accepts only plain drawing SVG: no scripts, event handlers or external references. */
function assertSafeSvg(svg) {
  const withoutLocalRefs =
    typeof svg === 'string'
      ? svg.replace(
          /\b(?:xlink:)?href\s*=\s*["'](?:#[\w:.-]+|data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+)["']/gi,
          '',
        )
      : '';
  if (
    typeof svg !== 'string' ||
    svg.length > MAX_SVG_CHARS ||
    !svg.startsWith('<svg') ||
    /<(?:script|foreignObject|iframe|style|object|embed)\b/i.test(svg) ||
    /\bon\w+\s*=|(?:href|src)\s*=/i.test(withoutLocalRefs) ||
    /url\(\s*(?!#[\w:.-]+\s*\))/i.test(svg)
  ) {
    throw Error('Nicht unterstützte Exportinhalte.');
  }
  return svg;
}

/** Page size in inches: physical size in mm when given (5–420 mm), otherwise 96 px per inch. */
function pageSize({ width, height, widthMM, heightMM }) {
  const physical =
    Number.isFinite(widthMM) &&
    Number.isFinite(heightMM) &&
    widthMM >= 5 &&
    widthMM <= 420 &&
    heightMM >= 5 &&
    heightMM <= 420;
  return { physical, width: physical ? widthMM / 25.4 : width / 96, height: physical ? heightMM / 25.4 : height / 96 };
}

/** Opens the SVG in a hidden window sized `width × height` pixels and passes the window to `use`. */
async function withRenderedSvg({ svg, width, height, transparent, page }, use) {
  const output = new BrowserWindow({
    show: false,
    width,
    height,
    transparent: !!transparent,
    backgroundColor: transparent ? '#00000000' : '#ffffffff',
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: true },
  });
  try {
    const html =
      '<!doctype html><meta charset="utf-8"><style>@page{size:' +
      page.width +
      'in ' +
      page.height +
      'in;margin:0}' +
      'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:' +
      (transparent ? 'transparent' : 'white') +
      '}' +
      'body>svg{display:block;width:100%;height:100%}</style>' +
      svg;
    await output.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await output.webContents.executeJavaScript('document.fonts.ready.then(()=>true)');
    return await use(output);
  } finally {
    output.destroy();
  }
}

async function capturePng(output, { width, height, widthMM, heightMM, physical }) {
  const image = await output.webContents.capturePage();
  return withResolution(
    image.resize({ width, height, quality: 'best' }).toPNG(),
    physical ? widthMM : NaN,
    physical ? heightMM : NaN,
  );
}

module.exports = { assertSafeSvg, pageSize, withRenderedSvg, capturePng };
