'use strict';
// Copy and paste inside Molecule Studio (molecule and scheme), the formats on the clipboard for Word and ChemDraw,
// and the drawing hidden in the Word picture (the way back from Word). Regressions of 5.6.1: Electron 45 could no
// longer read the program's own clipboard format (paste inserted a picture), and the EMF+ payload went unfound.
const os = require('node:os');
const path = require('node:path');
const { root } = require('./lib.cjs');
const { OfficeClipboard } = require(path.join(root, 'desktop', 'office-clipboard.cjs'));
const { payloadFromEmf } = require(path.join(root, 'desktop', 'figure-data.cjs'));

module.exports = {
  title: 'Zwischenablage und Word',
  async run(t) {
    const helper = new OfficeClipboard({
      helper: path.join(root, 'build', 'bin', 'OfficeClipboard.exe'),
      work: os.tmpdir(),
    });
    const atoms = () => t.store(() => window.__studioTest.store.graph?.atoms.length ?? -1);
    const copyAll = async () => {
      await t.clickEmpty();
      await t.page.keyboard.press('Control+a');
      await t.wait(300);
      await t.page.keyboard.press('Control+c');
      await t.wait(2500);
    };

    await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
    const before = await atoms();
    await copyAll();
    await t.step('Molekül kopiert: eigene Zeichnung, EMF für Word, CDX für ChemDraw', async () => {
      const read = await t.store(async () => {
        const d = await window.studio.clipboardRead({ includePicture: true });
        return { custom: (d.custom || '').length, picture: !!d.picture };
      });
      t.check(read.custom > 100, 'Molecule Studio findet seine Zeichnung nicht in der Zwischenablage');
      t.check(!read.picture, 'Einfügen würde ein Bild nehmen');
      t.check(helper.available(), 'Zwischenablage-Hilfsprogramm fehlt (build\\bin\\OfficeClipboard.exe)');
      const found = await helper.readAll();
      for (const format of ['Molecule Studio Drawing', 'ChemDraw Interchange Format'])
        t.check(found.formats.includes(format), 'Format fehlt: ' + format);
      t.check(found.emf && found.emf.length > 500, 'Keine Vektorgrafik (EMF) für Word');
    });
    await t.step('Zeichnung steckt im EMF-Bild (Rückweg aus Word)', async () => {
      const found = await helper.readAll();
      const payload = payloadFromEmf(found.emf);
      t.check(payload && payload.octet.length > 100, 'Keine Zeichnung im EMF-Bild gefunden');
    });
    await t.step('Molekül einfügen fügt Atome ein, kein Bild', async () => {
      await t.clickEmpty();
      await t.page.keyboard.press('Control+v');
      await t.wait(2500);
      t.equal(await atoms(), before * 2, 'Atome nach Einfügen');
    });

    await t.scheme('Kopiertest', [
      { id: 's1', name: 'Ethanol', smiles: 'CCO' },
      { id: 's2', name: 'Essigsäure', smiles: 'CC(=O)O' },
    ]);
    await t.step('Schema kopieren und einfügen fügt Strukturen ein', async () => {
      const structures = () =>
        t.store(() => window.__studioTest.store.reaction.objects.filter(o => o.kind === 'molecule').length);
      t.equal(await structures(), 2, 'Strukturen vorher');
      await copyAll();
      await t.clickEmpty();
      await t.page.keyboard.press('Control+v');
      await t.wait(3000);
      t.equal(await structures(), 4, 'Strukturen nach Einfügen');
      const pictures = await t.store(() =>
        window.__studioTest.store.reaction.objects
          .filter(o => o.kind !== 'molecule' && o.kind !== 'symbol')
          .map(o => o.kind + ':' + o.type),
      );
      t.check(!pictures.some(p => /image|picture/.test(p)), 'Bild eingefügt: ' + pictures.join(', '));
    });

    await t.scheme('Ohne Pfeil', [
      { id: 'a', name: 'Ethanol', smiles: 'CCO' },
      '+',
      { id: 'b', name: 'Essigsäure', smiles: 'CC(=O)O' },
    ]);
    await t.step('Plus-Zeichen bleiben beim Schema (nicht in den Strukturen)', async () => {
      await t.clickEmpty();
      await t.page.keyboard.press('Control+a');
      await t.run('flip_h');
      await t.wait(1500);
      await t.run('flip_h');
      await t.wait(1500);
      const state = await t.store(() =>
        window.__studioTest.store.reaction.objects.map(o => ({
          kind: o.kind,
          type: o.type,
          graphics: o.graph?.graphics?.length ?? 0,
        })),
      );
      t.equal(state.filter(o => o.kind === 'symbol' && o.type === 'plus').length, 1, 'Plus-Zeichen im Schema');
      t.check(
        state.filter(o => o.kind === 'molecule').every(o => o.graphics === 0),
        'Struktur trägt Zeichenelemente: ' + JSON.stringify(state),
      );
    });
    await t.step('Strukturbilder bei den Reaktionsrollen ohne „+“', async () => {
      await t.clickEmpty();
      await t.toolbar('Reaktion').click();
      await t.wait(2000);
      const withPlus = await t.page.evaluate(
        () =>
          [...document.querySelectorAll('.rp-schema-picture svg')].filter(s => />\s*\+\s*</.test(s.outerHTML)).length,
      );
      t.equal(withPlus, 0, 'Strukturbilder mit Plus-Zeichen');
    });
  },
};
