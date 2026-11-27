'use strict';
// Hydrogen labels and teaching projections as the user sees them (5.6.2): stereocentres from SMILES are not labelled
// "CH" (IUPAC/ChemDraw), ring fusions get a drawn H; Fischer shows D/L, Newman honours the chosen reference groups
// (before, the panel sent them under another name and they were ignored), Haworth for sugars.
module.exports = {
  title: 'H-Beschriftung und Projektionen',
  async run(t) {
    const canvasTexts = () =>
      t.page.evaluate(() =>
        [...document.querySelectorAll('.octet-surface svg.canvas text')].map(x => x.textContent).filter(Boolean),
      );
    /** Opens the projection panel on a tab, calculates and returns the drawing's labels and caption. */
    const project = async (tab, prepare) => {
      await t.openPanel('projections');
      await t.page
        .locator('.tabs button')
        .filter({ hasText: new RegExp('^' + tab + '$') })
        .click();
      await t.page.waitForTimeout(800);
      if (prepare) await prepare();
      await t.page.getByRole('button', { name: 'Projektion berechnen' }).click();
      await t.page.locator('.projection-image svg').waitFor({ timeout: 30000 });
      const result = await t.page.evaluate(() => {
        const svg = document.querySelector('.projection-image svg');
        return {
          text: svg.textContent,
          labels: [...svg.querySelectorAll('[data-projection-label]')].map(x => ({
            key: x.getAttribute('data-projection-label'),
            text: x.textContent,
            y: Number(x.getAttribute('y')),
          })),
        };
      });
      await t.closePanel();
      return result;
    };

    await t.step('Glucose aus SMILES: Stereozentren ohne „CH“', async () => {
      await t.molecule('Glucose', 'OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O');
      const texts = await canvasTexts();
      t.check(!texts.includes('C'), 'C-Beschriftung an einem Stereozentrum: ' + texts.join(' '));
      t.check(texts.filter(x => x === 'O').length >= 5, 'OH-Gruppen fehlen: ' + texts.join(' '));
    });
    await t.step('trans-Decalin: H an der Ringverknüpfung gezeichnet', async () => {
      await t.molecule('trans-Decalin', 'C1CC[C@H]2CCCC[C@@H]2C1');
      const texts = await canvasTexts();
      t.equal(texts.filter(x => x === 'H').length, 2, 'H an den Ringverknüpfungen');
      t.check(!texts.includes('C'), 'C-Beschriftung: ' + texts.join(' '));
    });
    await t.step('Fischer: D-Glucose mit D-Konfiguration', async () => {
      await t.molecule('D-Glucose offen', 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO');
      // The full chain is shown by default.
      const { text } = await project('Fischer');
      t.check(text.includes('D-Konfiguration'), 'D/L fehlt: ' + text.slice(-120));
    });
    await t.step('Newman: gewählte Referenzgruppen werden verwendet', async () => {
      await t.molecule('meso-2,3-Dibrombutan', 'C[C@@H](Br)[C@@H](Br)C');
      const { text, labels } = await project('Newman', async () => {
        // The two reference selects list the groups of the front and back carbon (H, CH3, Br); choose H in both.
        const selects = t.page.locator('select').filter({ has: t.page.locator('option', { hasText: /^Br$/ }) });
        t.equal(await selects.count(), 2, 'Auswahlfelder für die Referenzgruppen');
        await selects.nth(0).selectOption({ label: 'H' });
        await selects.nth(1).selectOption({ label: 'H' });
      });
      t.check(text.includes('C2 → C3'), 'Kettenpositionen fehlen: ' + text.slice(-80));
      // The front reference group is drawn straight up: the topmost front label.
      const top = labels.filter(l => l.key.startsWith('front-')).sort((a, b) => a.y - b.y)[0];
      t.equal(top?.text, 'H', 'Vordere Referenzgruppe oben');
    });
    await t.step('Haworth: β-D-Glucopyranose', async () => {
      await t.molecule('β-D-Glucopyranose', 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O');
      const { text } = await project('Haworth');
      t.check(text.includes('β-D-Pyranose'), 'Haworth-Unterschrift: ' + text.slice(-120));
    });
  },
};
