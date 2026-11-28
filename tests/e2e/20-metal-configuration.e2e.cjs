'use strict';
// cis/trans at square planar metals (27.11.2026, audit F02/F07): OCT, CDXML and CDX keep the configuration of
// cis- and trans-[PtCl2(NH3)2] (read back from the drawn cross), and the export names the suitable formats before the
// choice instead of failing at MOL.
module.exports = {
  title: 'Metallkonfiguration in Zeichnungsformaten und Export',
  async run(t) {
    const p = t.page;
    // The two complexes as the bonding templates draw them: Pt at the centre, the donors as a cross.
    const complexes = await p.evaluate(() => {
      const make = (points, permutation) => {
        const id = (() => {
          let n = 0;
          return s => s + ++n;
        })();
        const pt = {
          id: 'pt',
          element: 'Pt',
          x: 0,
          y: 0,
          charge: 2,
          noImplicit: true,
          explicitHs: 0,
          radicals: 0,
          isotope: 0,
          chiral: 'CHI_SQUAREPLANAR',
          chiralPermutation: permutation,
        };
        const ligands = [
          ['N', 0, 3],
          ['N', 0, 3],
          ['Cl', -1, 0],
          ['Cl', -1, 0],
        ];
        const atoms = [pt],
          bonds = [];
        ligands.forEach(([element, charge, h], i) => {
          const a = {
            id: id('l'),
            element,
            x: points[i][0],
            y: points[i][1],
            charge,
            noImplicit: true,
            explicitHs: h,
            displayHs: h,
            radicals: 0,
            isotope: 0,
          };
          atoms.push(a);
          bonds.push({ id: id('b'), a: a.id, b: 'pt', kind: 'coordinate', order: 1, style: 'plain' });
        });
        return { atoms, bonds };
      };
      return {
        cis: make(
          [
            [-64, 0],
            [0, -64],
            [64, 0],
            [0, 64],
          ],
          1,
        ),
        trans: make(
          [
            [-64, 0],
            [64, 0],
            [0, -64],
            [0, 64],
          ],
          2,
        ),
      };
    });
    const smiles = graph =>
      p.evaluate(g => window.__studioTest.chem('analyze', { graph: g }).then(r => r.smiles), graph);
    const cis = await smiles(complexes.cis),
      trans = await smiles(complexes.trans);

    await t.step('cis und trans unterscheiden sich', async () => {
      t.check(cis && trans && cis !== trans && /@SP/.test(cis), 'SMILES: ' + cis + ' / ' + trans);
    });
    for (const format of ['oct', 'cdxml', 'cdx'])
      await t.step(format.toUpperCase() + ' behält cis und trans', async () => {
        for (const [name, graph, expected] of [
          ['cis', complexes.cis, cis],
          ['trans', complexes.trans, trans],
        ]) {
          const back = await p.evaluate(([g, f]) => window.__studioTest.drawingRoundTrip(g, f).graph, [graph, format]);
          t.equal(await smiles(back), expected, name + ' über ' + format);
        }
      });
    await t.step('Export nennt passende Formate vorher', async () => {
      await p.evaluate(g => window.__studioTest.store.addMolecule('cis-Platin', g), complexes.cis);
      await t.wait(1800);
      await t.openPanel('exchange');
      await t.wait(1000);
      const text = await p.locator('body').innerText();
      t.check(/SMILES behält sie/.test(text), 'Hinweis auf geeignete Formate fehlt');
      const mol = await p.evaluate(() => [...document.querySelectorAll('option[value="mol"]')].map(o => o.disabled));
      t.check(mol.length > 0 && mol.every(Boolean), 'MOL ist noch wählbar: ' + JSON.stringify(mol));
      await t.closePanel();
    });
  },
};
