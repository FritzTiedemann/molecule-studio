'use strict';
// Molecular orbitals (5.6.3): one long-lived Psi4 process keeps the wavefunction, so another orbital needs no new SCF
// (before: 5–8 s per orbital); the energy levels stand beside the 3D picture; degenerate orbitals are marked and can
// be shown as one density; the view is fitted to the orbital. Benzene: HOMO and HOMO−1 are degenerate.
module.exports = {
  title: 'Molekülorbitale',
  async run(t) {
    await t.molecule('Benzol', 'c1ccccc1');
    await t.openPanel('3d');
    await t.wait(2500);
    await t.page.locator('.three-d-toolbar .tabs button').filter({ hasText: 'Orbitale' }).click();
    await t.wait(500);
    const overlay = () => t.page.locator('.viewer-overlay b').innerText();
    const quiet = () =>
      t.page.waitForFunction(
        () => !/wird berechnet/i.test(document.querySelector('.workbench-3d')?.innerText || ''),
        null,
        {
          timeout: 300000,
          polling: 200,
        },
      );

    await t.step('Rechnung: Energieniveaus neben dem 3D-Bild, HOMO angezeigt', async () => {
      await t.page.getByRole('button', { name: /Lokal auf der CPU berechnen/ }).click();
      await t.page.locator('.stage-levels .orbital-ladder').waitFor({ timeout: 300000 });
      await quiet();
      t.check((await overlay()).startsWith('HOMO'), 'Angezeigt: ' + (await overlay()));
      const viewer = await t.page.locator('.model-viewer').boundingBox();
      t.check(viewer && viewer.height > 300, '3D-Bild zu klein: ' + JSON.stringify(viewer));
    });
    await t.step('Entartung: HOMO und HOMO−1 gekennzeichnet', async () => {
      t.check(
        /Entartet mit HOMO−1/.test(await t.page.locator('.orbital-card .degenerate').innerText()),
        'Kein Hinweis auf die Entartung',
      );
      const homoLevel = await t.page.locator('.orbital-ladder [role="button"][aria-label*="entartet"]').count();
      t.check(homoLevel >= 4, 'Entartete Niveaus nicht nebeneinander: ' + homoLevel);
    });
    await t.step('Nächstes Orbital ohne neue SCF-Rechnung (unter 3 s)', async () => {
      await t.wait(3000); // neighbours are prepared in the background
      const started = Date.now();
      await t.page.locator('.orbital-ladder [role="button"][aria-label^="LUMO,"]').first().click();
      await t.page.waitForFunction(
        () => /^LUMO/.test(document.querySelector('.viewer-overlay b')?.innerText || ''),
        null,
        {
          timeout: 60000,
          polling: 100,
        },
      );
      const seconds = (Date.now() - started) / 1000;
      t.check(seconds < 3, `LUMO nach ${seconds.toFixed(1)} s`);
    });
    await t.step('Gemeinsame Dichte des entarteten Paars', async () => {
      await t.page.locator('.orbital-ladder [role="button"][aria-label^="HOMO,"]').first().click();
      await quiet();
      const box = t.page.locator('.orbital-card .degenerate input[type="checkbox"]');
      await box.check();
      await quiet();
      t.check(await box.isChecked(), 'Schalter nicht gesetzt');
    });
    await t.closePanel();
  },
};
