'use strict';
// Clipboard formats for Office through build/bin/OfficeClipboard.exe (desktop/native/OfficeClipboard.cs).
//
// What a copied figure puts on the clipboard, and why:
//   CF_ENHMETAFILE           vector picture; Word and PowerPoint paste it at its true size
//   CF_DIB                   bitmap on white for programs without EMF (mail, chat, image editors)
//   "Molecule Studio Drawing" the drawing itself, for pasting back into Molecule Studio
//   "ChemDraw Interchange Format" CDX, so ChemDraw pastes an editable structure
// Deliberately not: plain text (PowerPoint and Word would paste the SMILES text instead of the picture) and PNG
// (PowerPoint prefers PNG to EMF and would paste a bitmap).

const { tr } = require('./language.cjs');
const fs = require('node:fs/promises');
const fss = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const DRAWING_FORMAT = 'Molecule Studio Drawing';
const CHEMDRAW_FORMAT = 'ChemDraw Interchange Format';
const TIMEOUT_MS = 15000;

class OfficeClipboard {
  /** helper: path of OfficeClipboard.exe; work: folder for temporary files. */
  constructor({ helper, work }) {
    this.helper = helper;
    this.work = work;
    this.counter = 0;
  }

  available() {
    return process.platform === 'win32' && !!this.helper && fss.existsSync(this.helper);
  }

  run(args) {
    return new Promise((resolve, reject) => {
      execFile(
        this.helper,
        args,
        { windowsHide: true, timeout: TIMEOUT_MS, maxBuffer: 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            const busy = error.code === 2;
            reject(
              Error(
                busy
                  ? tr(
                      'Die Zwischenablage wird gerade von einem anderen Programm benutzt.',
                      'The clipboard is being used by another program.',
                    )
                  : 'Zwischenablage: ' + (String(stderr).trim() || error.message),
              ),
            );
          } else resolve(String(stdout));
        },
      );
    });
  }

  async withFolder(use) {
    const folder = path.join(this.work, 'clipboard-' + process.pid + '-' + ++this.counter);
    await fs.mkdir(folder, { recursive: true });
    try {
      return await use(folder);
    } finally {
      await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** emf, png (for the bitmap): Buffers. drawing: JSON-serialisable. cdx: Buffer. */
  async writeFigure({ emf, png, drawing, cdx }) {
    return this.withFolder(async folder => {
      const args = ['write'];
      const file = async (name, data) => {
        const target = path.join(folder, name);
        await fs.writeFile(target, data);
        return target;
      };
      if (emf) args.push('--emf', await file('figure.emf', emf));
      if (png) args.push('--dib', await file('figure.png', png));
      if (drawing) args.push('--custom', DRAWING_FORMAT, await file('drawing.json', JSON.stringify(drawing)));
      if (cdx) args.push('--custom', CHEMDRAW_FORMAT, await file('drawing.cdx', cdx));
      await this.run(args);
      return true;
    });
  }

  /**
   * The figure as EMF+ with anti-aliasing, drawn by GDI+ (desktop/native/FigureMetafile.cs). Word shows plain EMF
   * without anti-aliasing, with visible stair steps. payload: encoded drawing (desktop/figure-data.cjs) or ''.
   */
  async metafile(figure, payload) {
    return this.withFolder(async folder => {
      const input = path.join(folder, 'figure.json'),
        output = path.join(folder, 'figure.emf');
      await fs.writeFile(
        input,
        JSON.stringify({ width: figure.width, height: figure.height, unit: figure.unit, items: figure.items }),
      );
      const args = ['emf', input, output];
      if (payload) {
        await fs.writeFile(path.join(folder, 'payload.txt'), payload, 'ascii');
        args.push(path.join(folder, 'payload.txt'));
      }
      await this.run(args);
      return fs.readFile(output);
    });
  }

  /**
   * What is on the clipboard: the drawing copied in Molecule Studio, ChemDraw's CDX, and the metafile and PNG (for
   * drawings inside pictures copied from Word). Each null when absent.
   */
  async readAll() {
    return this.withFolder(async folder => {
      const formats = (await this.run(['read', folder])).split('\n').filter(Boolean);
      const read = name => fs.readFile(path.join(folder, name)).catch(() => null);
      return {
        formats,
        drawing: await read('drawing.json'),
        cdx: await read('clipboard.cdx'),
        emf: await read('clipboard.emf'),
        png: await read('clipboard.png'),
      };
    });
  }
}

module.exports = { OfficeClipboard, DRAWING_FORMAT, CHEMDRAW_FORMAT };
