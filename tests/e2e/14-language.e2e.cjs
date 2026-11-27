'use strict';
// English interface: switches the program to English, opens every area for a molecule and for a reaction scheme and
// reports every line that still shows German (ENTWICKLUNG.md, rule 5: interface texts always in both languages).
const { germanLines } = require('./language-check.cjs');

// Panels that work on a single molecule, and those that need a reaction scheme.
const MOLECULE_PANELS = [
  'overview',
  'properties',
  'nmr',
  '3d',
  'names',
  'validation',
  'variants',
  'oxidation',
  'partialCharges',
  'hints',
  'abbreviations',
  'projections',
  'geometry',
  'coordination',
  'structureSearch',
  'search',
  'templates',
  'elements',
  'export',
  'exchange',
  'history',
  'settings',
  'help',
  'newProject',
];
const SCHEME_PANELS = ['balance', 'amounts', 'mapping', 'arrange', 'text', 'layout', 'analysis', 'mechanism', 'cycle'];

module.exports = {
  title: 'Englische Oberfläche',
  async run(t) {
    const found = [];
    const look = async (where, selector = 'body') => {
      // Collapsed sections (details) count too: open them before reading.
      const text = await t.page.evaluate(s => {
        for (const d of document.querySelectorAll(s + ' details')) d.open = true;
        return document.querySelector(s)?.innerText ?? '';
      }, selector);
      for (const line of germanLines(text)) found.push(`${where}: ${line}`);
    };
    await t.step('Auf Englisch umschalten', async () => {
      await t.page.evaluate(() => localStorage.setItem('molecule-studio-language', 'en'));
      await t.page.reload();
      await t.page.locator('.chemistry-bar').waitFor({ timeout: 60000 });
      await t.wait(2500);
      await look('Start');
    });
    await t.step('Bereiche für ein Molekül', async () => {
      await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
      await look('Molekül');
      for (const panel of MOLECULE_PANELS) {
        await t.openPanel(panel);
        await t.wait(2500);
        await look(panel, '.workbench');
      }
      await t.closePanel();
    });
    await t.step('3D: berechnete Orbitale und Oberflächenpotential', async () => {
      // Results of the quantum chemistry (texts from Python and the 3D panel) appear only after a calculation.
      await t.molecule('Formaldehyde', 'C=O');
      await t.openPanel('3d');
      await t.wait(2500);
      await t.page.locator('.three-d-toolbar .tabs button').filter({ hasText: 'Orbitals' }).click();
      await t.page.getByRole('button', { name: /Calculate locally on CPU/ }).click();
      await t.page.locator('.stage-levels .orbital-ladder').waitFor({ timeout: 300000 });
      await t.wait(1500);
      await look('Orbitale', '.workbench');
      await t.page.locator('.three-d-toolbar .tabs button').filter({ hasText: 'Surface potential' }).click();
      await t.page.getByRole('button', { name: /Calculate potential locally/ }).click();
      await t.page.locator('.potential-legend').waitFor({ timeout: 300000 });
      await t.wait(1000);
      await look('Potential', '.workbench');
      await t.closePanel();
    });
    await t.step('Bereiche für ein Reaktionsschema', async () => {
      await t.scheme('Esterification', [
        { id: 'a', name: 'Acetic acid', smiles: 'CC(=O)O' },
        '+',
        { id: 'b', name: 'Ethanol', smiles: 'CCO' },
      ]);
      await look('Schema');
      for (const panel of SCHEME_PANELS) {
        await t.openPanel(panel);
        await t.wait(2500);
        await look(panel, '.workbench');
      }
      await t.closePanel();
    });
    await t.step('Keine deutschen Texte', async () => {
      const lines = [...new Set(found)];
      // The full list next to the screenshots; the report line names the first few.
      require('node:fs').writeFileSync(require('node:path').join(t.out, 'deutsch.txt'), lines.join('\n'), 'utf8');
      t.check(
        !lines.length,
        `${lines.length} deutsche Stellen (Liste: deutsch.txt), z. B. ${lines.slice(0, 3).join(' | ')}`,
      );
    });
  },
};
