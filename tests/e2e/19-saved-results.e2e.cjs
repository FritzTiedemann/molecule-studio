'use strict';
// Saved results (27.11.2026, audit F19): switching the tabs under "Varianten und Mesomerie" only chooses what to
// calculate next; it no longer deletes the saved result.
module.exports = {
  title: 'Gespeicherte Ergebnisse bleiben beim Reiterwechsel',
  async run(t) {
    const p = t.page;
    await t.molecule('2-Butanol', 'CC(O)CC');
    await t.openPanel('variants');
    await t.wait(1500);
    const saved = () =>
      t.store(() => {
        const rows = window.__studioTest.store.state.document.analysisResults || {};
        return Object.values(rows).some(r => r && r.variants);
      });

    await t.step('Stereoisomere berechnen und speichern', async () => {
      await p.getByRole('button', { name: 'Lokal berechnen' }).click();
      await p.waitForFunction(
        () => /Ergebnisse/.test(document.querySelector('.result-summary')?.innerText || ''),
        null,
        {
          timeout: 60000,
        },
      );
      await t.wait(1500);
      t.check(await saved(), 'Ergebnis nicht im Projekt gespeichert');
    });
    await t.step('Reiterwechsel löscht nichts', async () => {
      await p
        .locator('.tabs button')
        .filter({ hasText: /^Mesomerie$/ })
        .click();
      await t.wait(800);
      t.equal(await p.locator('.structure-grid').count(), 0, 'Ergebnis der Stereoisomere unter Mesomerie');
      t.check((await p.locator('body').innerText()).includes('Gespeichertes Ergebnis: Stereoisomere'), 'Hinweis fehlt');
      t.check(await saved(), 'Reiterwechsel hat das gespeicherte Ergebnis gelöscht');
      await p
        .locator('.tabs button')
        .filter({ hasText: /^Stereoisomere$/ })
        .click();
      await t.wait(800);
      t.check(
        (await p.locator('.structure-grid .structure-card, .structure-grid > *').count()) > 0,
        'Ergebnis nicht wieder sichtbar',
      );
    });
  },
};
