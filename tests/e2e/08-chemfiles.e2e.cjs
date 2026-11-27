'use strict';
// Chemical files (Exportieren → Chemiedateien, Öffnen): every format is saved and opened again, and what comes back
// is the same structure, stereochemistry included (compared as canonical isomeric SMILES from the chemistry engine).
const fs = require('node:fs');
const path = require('node:path');

const ALANINE = 'C[C@@H](C(=O)O)N',
  ASPIRIN = 'CC(=O)Oc1ccccc1C(=O)O';

module.exports = {
  title: 'Chemiedateien',
  async run(t) {
    const canonical = smiles =>
      t.page.evaluate(async smiles => {
        const graph = (await window.studio.chem({ action: 'import', text: smiles })).graph;
        return (await window.studio.chem({ action: 'descriptors', graph })).smiles;
      }, smiles);
    const smilesOf = graph =>
      t.page.evaluate(async graph => (await window.studio.chem({ action: 'descriptors', graph })).smiles, graph);
    const answerSave = file =>
      t.app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, file);
    const answerOpen = file =>
      t.app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, file);
    const errorBanner = () => t.page.evaluate(() => document.querySelector('.error-banner')?.innerText || ''); // no waiting when there is none

    /** Saves the open drawing in `format` through the export panel; returns the file. */
    const save = async (format, name) => {
      const file = path.join(t.out, name + '.' + format);
      fs.rmSync(file, { force: true });
      await answerSave(file);
      await t.openPanel('export', { tab: 'chemical' });
      await t.wait(600);
      await t.page.locator('.workbench select').first().selectOption(format);
      await t.page.getByText('Chemiedatei speichern …', { exact: true }).click();
      for (let i = 0; i < 40 && !fs.existsSync(file); i++) await t.wait(250);
      const problem = await errorBanner();
      await t.closePanel();
      t.check(fs.existsSync(file), `${format.toUpperCase()} nicht gespeichert${problem ? ': ' + problem : ''}`);
      t.check(fs.statSync(file).size > 5, format.toUpperCase() + ' ist leer');
      return file;
    };
    /** Opens a file with Strg+O (the open dialog answered by the test). */
    const open = async file => {
      await answerOpen(file);
      await t.key('O', ['control']);
      await t.wait(2500);
      const problem = await errorBanner();
      t.check(!problem, 'Fehler beim Öffnen: ' + problem);
    };
    const counts = () =>
      t.store(() => ({
        molecules: window.__studioTest.store.project.molecules.length,
        reactions: window.__studioTest.store.project.reactions.length,
      }));
    const lastMolecule = () => t.store(() => window.__studioTest.store.project.molecules.at(-1).graph);

    await t.molecule('L-Alanin', ALANINE);
    const alanine = await canonical(ALANINE);

    for (const format of ['mol', 'smi']) {
      await t.step(`${format.toUpperCase()}: L-Alanin speichern und wieder einfügen (Stereo bleibt)`, async () => {
        await t.store(() => {
          const s = window.__studioTest.store;
          s.select('molecule', s.project.molecules.find(m => m.name === 'L-Alanin').id);
        });
        const file = await save(format, 'alanin');
        await t.store(() => window.__studioTest.store.addMolecule('Ziel'));
        await t.wait(1200);
        await open(file);
        await t.page.mouse.click(800, 450); // place the structure
        await t.wait(1500);
        const graph = await t.store(() => window.__studioTest.store.graph);
        t.check(graph.atoms.length > 0, 'Nichts eingefügt');
        t.equal(await smilesOf(graph), alanine, 'Struktur nach ' + format.toUpperCase());
      });
    }

    for (const format of ['oct', 'cdxml', 'cdx']) {
      await t.step(`${format.toUpperCase()}: Molekül speichern und als Zeichnung öffnen (Stereo bleibt)`, async () => {
        await t.store(() => {
          const s = window.__studioTest.store;
          s.select('molecule', s.project.molecules.find(m => m.name === 'L-Alanin').id);
        });
        await t.wait(800);
        const file = await save(format, 'alanin');
        const before = await counts();
        await open(file);
        const after = await counts();
        t.equal(after.molecules, before.molecules + 1, 'Neue Zeichnung im Projekt');
        t.equal(await smilesOf(await lastMolecule()), alanine, 'Struktur nach ' + format.toUpperCase());
      });
    }

    await t.step('SDF: alle Projektmoleküle speichern und wieder öffnen', async () => {
      await t.molecule('Aspirin', ASPIRIN);
      const names = await t.store(() =>
        window.__studioTest.store.project.molecules.filter(m => m.graph.atoms.length).map(m => m.name),
      );
      const file = await save('sdf', 'projekt');
      const text = fs.readFileSync(file, 'utf8');
      t.equal((text.match(/\$\$\$\$/g) || []).length, names.length, 'Moleküle in der SDF-Datei');
      const before = await counts();
      await open(file);
      const after = await counts();
      t.equal(after.molecules, before.molecules + names.length, 'Importierte Moleküle');
      t.equal(await smilesOf(await lastMolecule()), await canonical(ASPIRIN), 'Letztes Molekül nach SDF');
    });

    // Files as other programs write them (5.6.2: these failed or lost structures before).
    const molblock = smiles =>
      t.page.evaluate(async smiles => {
        const graph = (await window.studio.chem({ action: 'import', text: smiles })).graph;
        const r = await window.studio.chem({ action: 'molfile', graph });
        return r.text || r;
      }, smiles);
    const notice = () => t.page.evaluate(() => document.querySelector('.statusbar .notice')?.innerText || '');
    await t.step('Fremde SDF-Datei: Windows-Zeilenenden, kaputter Eintrag, Name im Datenfeld', async () => {
      const entry = (block, field) =>
        block.replace(/^[^\n]*/, '').replace(/\n?$/, '\n') + (field ? `>  <NAME>\n${field}\n\n` : '') + '$$$$\n';
      const sdf = (
        'Ethanol' +
        entry(await molblock('CCO')) +
        'kaputt\n\n\nM  END\n$$$$\n' +
        entry(await molblock('Oc1ccccc1'), 'Phenol aus Datenfeld')
      ).replace(/\n/g, '\r\n');
      const file = path.join(t.out, 'fremd.sdf');
      fs.writeFileSync(file, sdf);
      const before = await counts();
      await open(file);
      t.equal((await counts()).molecules, before.molecules + 2, 'Importierte Moleküle');
      const names = await t.store(() => window.__studioTest.store.project.molecules.slice(-2).map(m => m.name));
      t.equal(names.join(' | '), 'Ethanol | Phenol aus Datenfeld', 'Namen');
      t.check(
        (await notice()).includes('ausgelassen'),
        'Kein Hinweis auf den ausgelassenen Eintrag: ' + (await notice()),
      );
    });
    await t.step('Fremde SMILES-Datei: Kopfzeile, Kommentar, mehrere Zeilen, kaputte Zeile', async () => {
      const file = path.join(t.out, 'fremd.smi');
      fs.writeFileSync(
        file,
        'SMILES Name\r\nCCO Ethanol\r\n# Kommentar\r\nxyz kaputt\r\nC[C@@H](C(=O)O)N\tL-Alanin\r\n',
      );
      const before = await counts();
      await open(file);
      t.equal((await counts()).molecules, before.molecules + 2, 'Importierte Moleküle');
      const last = await t.store(() => window.__studioTest.store.project.molecules.at(-1));
      t.equal(last.name, 'L-Alanin', 'Name aus der Datei');
      t.equal(await smilesOf(last.graph), alanine, 'Stereo aus der SMILES-Datei');
    });
    await t.step('SMILES-Export schreibt Name und Zeilenende', async () => {
      const text = fs.readFileSync(path.join(t.out, 'alanin.smi'), 'utf8');
      t.check(/^\S+\tL-Alanin\n$/.test(text), 'Inhalt: ' + JSON.stringify(text));
    });

    await t.scheme('Veresterung', [
      { id: 'r', name: 'Essigsäure', smiles: 'CC(=O)O' },
      { id: 'p', name: 'Ethylacetat', smiles: 'CCOC(C)=O' },
    ]);
    await t.store(() => {
      const s = window.__studioTest.store;
      s.change(
        'Pfeil und Rollen',
        () => {
          const r = s.reaction;
          r.objects.find(o => o.id === 'r').role = 'reactant';
          r.objects.find(o => o.id === 'p').role = 'product';
          r.objects.find(o => o.id === 'r').roleMode = r.objects.find(o => o.id === 'p').roleMode = 'manual';
          r.objects.push({ id: 'a', kind: 'symbol', type: 'arrow', x: 250, y: 200, x2: 380, y2: 200 });
        },
        false,
      );
    });
    await t.wait(1500);
    const reactant = await canonical('CC(=O)O'),
      product = await canonical('CCOC(C)=O');
    const schemeSmiles = async () =>
      t.page.evaluate(async () => {
        const r = window.__studioTest.store.project.reactions.at(-1),
          out = {};
        for (const o of r.objects.filter(o => o.graph?.atoms.length))
          out[(await window.studio.chem({ action: 'descriptors', graph: o.graph })).smiles] = o.role || '';
        return out;
      });

    await t.step('RXN: Schema speichern und als Schema öffnen (Rollen bleiben)', async () => {
      const file = await save('rxn', 'veresterung');
      const before = await counts();
      await open(file);
      t.equal((await counts()).reactions, before.reactions + 1, 'Neues Schema');
      const found = await schemeSmiles();
      t.equal(found[reactant], 'reactant', 'Edukt nach RXN: ' + JSON.stringify(found));
      t.equal(found[product], 'product', 'Produkt nach RXN: ' + JSON.stringify(found));
    });
    for (const format of ['cdxml', 'oct']) {
      await t.step(`${format.toUpperCase()}: Schema speichern und öffnen`, async () => {
        await t.store(() => {
          const s = window.__studioTest.store;
          s.select('schema', s.project.reactions.find(r => r.name === 'Veresterung').id);
        });
        await t.wait(800);
        const file = await save(format, 'veresterung');
        const before = await counts();
        await open(file);
        t.equal((await counts()).reactions, before.reactions + 1, 'Neues Schema');
        const found = await schemeSmiles();
        t.check(
          reactant in found && product in found,
          'Strukturen nach ' + format.toUpperCase() + ': ' + JSON.stringify(found),
        );
      });
    }
  },
};
