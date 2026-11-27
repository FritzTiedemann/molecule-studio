'use strict';
// Exported figures: SVG, PNG, PDF and EMF are written, look like their format and carry the drawing (so an exported
// file opens again as an editable drawing). The save dialog is answered by the test.
const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./lib.cjs');
const data = require(path.join(root, 'desktop', 'figure-data.cjs'));

module.exports = {
  title: 'Export',
  async run(t) {
    await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
    const exportAs = async format => {
      const file = path.join(t.out, 'aspirin.' + format);
      fs.rmSync(file, { force: true });
      await t.app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, file);
      await t.page.evaluate(async format => {
        const test = window.__studioTest,
          svg = test.octet.current.picture(false);
        await window.studio.export({
          ...test.figureTransfer(svg),
          format,
          name: 'Aspirin',
          drawing: { name: 'Aspirin', octet: test.octet.current.format('oct') },
        });
      }, format);
      t.check(fs.existsSync(file), format.toUpperCase() + ' wurde nicht geschrieben');
      return fs.readFileSync(file);
    };

    await t.step('SVG: Vektorgrafik mit Zeichnung', async () => {
      const svg = (await exportAs('svg')).toString('utf8');
      t.check(svg.startsWith('<svg') || svg.includes('<svg '), 'Kein SVG');
      t.check(
        !/<svg[^>]*>[\s\S]*<svg/.test(svg.slice(svg.indexOf('<svg') + 4)),
        'Verschachteltes SVG (Word zeigt es falsch an)',
      );
      t.check(data.payloadFromSvg(svg)?.octet, 'Zeichnung fehlt im SVG');
    });
    await t.step('PNG: hohe Auflösung mit Zeichnung', async () => {
      const png = await exportAs('png');
      t.equal(png.subarray(1, 4).toString('latin1'), 'PNG', 'Dateikopf');
      // The physical resolution in the pHYs chunk (pixels per metre): 600 dpi ≈ 23 622.
      const at = png.indexOf(Buffer.from('pHYs', 'latin1'));
      t.check(at > 0, 'PNG ohne Auflösungsangabe (Word würde es in falscher Größe einfügen)');
      const dpi = Math.round(png.readUInt32BE(at + 4) * 0.0254);
      t.check(dpi >= 600, 'PNG-Auflösung unter 600 dpi: ' + dpi);
      t.check(data.payloadFromPng(png)?.octet, 'Zeichnung fehlt im PNG');
    });
    await t.step('PDF: Vektorgrafik', async () => {
      const pdf = await exportAs('pdf');
      t.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-', 'Dateikopf');
    });
    await t.step('EMF: EMF+ für Word mit Zeichnung', async () => {
      const emf = await exportAs('emf');
      t.equal(emf.readUInt32LE(0), 1, 'EMF-Kopfsatz');
      t.check(emf.includes(Buffer.from('EMF+', 'latin1')), 'Kein EMF+ (Word glättet die Kanten sonst nicht)');
      t.check(data.payloadFromEmf(emf)?.octet, 'Zeichnung fehlt im EMF');
    });
  },
};
