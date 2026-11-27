'use strict';
// NMR prediction as the Spectra tab shows it (solvent CDCl₃): exchangeable hydrogens by compound class (5.6.2; before,
// aspirin's COOH came out at 7.1 and phenol's OH at 9.1), C–H and ¹³C from the table. Literature values in CDCl₃.
const shiftsIn = text => [...String(text).matchAll(/(\d{1,3}\.\d{1,2})\s*\(/g)].map(m => Number(m[1]));
const near = (list, value, tolerance) => list.some(x => Math.abs(x - value) <= tolerance);

module.exports = {
  title: 'NMR-Vorhersage',
  async run(t) {
    const spectrum = async (name, smiles) => {
      await t.molecule(name, smiles);
      await t.openPanel('nmr');
      await t.page.waitForFunction(() => /¹H NMR \(/.test(document.body.innerText), null, { timeout: 20000 });
      const line = await t.page.evaluate(() => (document.body.innerText.match(/¹H NMR \([^)]*\) δ[^\n]*/) || [''])[0]);
      await t.closePanel();
      return { line, shifts: shiftsIn(line) };
    };

    await t.step('Aspirin: COOH bei etwa 11, Aromaten und CH₃', async () => {
      const { line, shifts } = await spectrum('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
      t.check(line.includes('CDCl₃'), 'Lösungsmittel nicht CDCl₃: ' + line.slice(0, 40));
      t.check(near(shifts, 11.0, 1.0), 'COOH fehlt bei 11 ± 1: ' + line);
      t.check(near(shifts, 2.36, 0.2) && near(shifts, 8.12, 0.3), 'CH₃ oder H-6 falsch: ' + line);
      t.check(/br s/.test(line), 'COOH nicht als breites Singulett');
    });
    await t.step('Phenol: OH bei etwa 5 (in CDCl₃, nicht 9 wie in DMSO)', async () => {
      const { line, shifts } = await spectrum('Phenol', 'Oc1ccccc1');
      t.check(near(shifts, 5.3, 0.8) && !near(shifts, 9.1, 0.5), 'Phenol-OH: ' + line);
    });
    await t.step('Ethanol: CH₂, CH₃ und OH', async () => {
      const { line, shifts } = await spectrum('Ethanol', 'CCO');
      t.check(near(shifts, 3.69, 0.2) && near(shifts, 1.22, 0.15) && near(shifts, 2.6, 1.0), 'Ethanol: ' + line);
    });
    await t.step('Anilin: NH₂ bei etwa 3,6', async () => {
      const { line, shifts } = await spectrum('Anilin', 'Nc1ccccc1');
      t.check(near(shifts, 3.6, 0.5), 'Anilin-NH₂: ' + line);
    });
  },
};
