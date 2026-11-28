'use strict';
// NMR prediction notes (27.11.2026, audit F04–F06): unresolved shifts are named (ATP's three phosphorus atoms all fell
// back to the same mean), possible overlaps are named, and where there is no prediction the panel says why.
module.exports = {
  title: 'Spektren: nicht aufgelöste Signale und Gründe',
  async run(t) {
    const p = t.page;
    const foot = () =>
      p.evaluate(() => [...document.querySelectorAll('.spectrum-caveats')].map(e => e.innerText).join(' | '));
    const open = async (name, smiles, nucleus) => {
      await t.closePanel();
      await t.molecule(name, smiles);
      await t.openPanel('nmr', { nucleus });
      await t.wait(3500);
    };
    await t.step('³¹P eines Diphosphats: nicht aufgelöst, mit Bedingungen', async () => {
      await open('Methyldiphosphat', 'COP(=O)(O)OP(=O)(O)O', '31P');
      const text = await foot();
      t.check(/nicht aufgelöst/.test(text) && /pH/.test(text), 'Hinweis fehlt: ' + text);
    });
    for (const [what, smiles, nucleus, pattern] of [
      ['Radikal', 'CC1(C)CCCC(C)(C)N1[O]', '1H', /Radikale/],
      ['Isotop', '[13CH3]CO', '1H', /isotopenmarkierte/],
    ])
      await t.step('Keine Vorhersage mit Grund: ' + what, async () => {
        await open(what, smiles, nucleus);
        const text = await foot();
        t.check(pattern.test(text), 'Grund fehlt: ' + text);
      });
    await t.shot('spektren-grund');
    await t.closePanel();
  },
};
