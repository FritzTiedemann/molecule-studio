'use strict';
// The analysis area (Analyse) and the reaction area (Reaktion): tabs, overview values, structure choice in schemes.
module.exports = {
  title: 'Analyse und Reaktion',
  async run(t) {
    await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
    await t.toolbar('Analyse').click();
    await t.wait(3000);

    await t.step('Überblick: Formel, Masse, Prüfung', async () => {
      const text = await t.page.locator('.analysis-overview').innerText();
      t.check(text.includes('C₉H₈O₄'), 'Summenformel fehlt: ' + text.slice(0, 80));
      t.check(text.includes('180,159 g/mol'), 'Molmasse fehlt');
      t.check(text.includes('180,0423 u'), 'Monoisotopische Masse fehlt');
      t.check(text.includes('Formal korrekt'), 'Prüfstatus fehlt');
      t.check(!text.includes('Arzneistoffähnlichkeit'), 'Arzneistoffähnlichkeit gehört unter Eigenschaften');
    });
    await t.step('Reiter der Analyse', async () => {
      const tabs = await t.page.locator('.analysis-tab-row > button').allInnerTexts();
      t.equal(tabs.join(' · '), 'Überblick · Eigenschaften · Spektren · 3D · Namen · Prüfung', 'Reiter');
    });
    await t.step('Eigenschaften enthalten Lipinski', async () => {
      await t.tab('Eigenschaften');
      await t.wait(2000);
      t.check((await t.page.locator('body').innerText()).includes('Lipinski'), 'Lipinski fehlt unter Eigenschaften');
    });
    await t.step('Spektren sagen ¹H-NMR vorher', async () => {
      await t.tab('Spektren');
      await t.page.waitForFunction(() => /¹H NMR \(/.test(document.body.innerText), null, { timeout: 15000 });
    });
    await t.step('3D zeigt ein Modell', async () => {
      await t.tab('3D');
      await t.page.locator('.model-viewer canvas').first().waitFor({ timeout: 30000 });
    });
    await t.step('Mehr: Panels und Werkzeuge auf der Zeichnung', async () => {
      await t.page.locator('.analysis-more').getByText('Mehr').click();
      const entries = (await t.menuEntries()).join(' | ');
      await t.page.keyboard.press('Escape');
      for (const entry of [
        'Partialladungen',
        'Varianten und Mesomerie',
        'Fischer, Newman, Ringe',
        'Oxidationszahlen',
        'Koordination',
        'Massenspektrum (Fragmente, Isotopenmuster)',
        'Massenfragmentierung einzeichnen',
        'R/S-Deskriptoren ein- oder ausblenden',
      ])
        t.check(entries.includes(entry), 'Fehlt unter Mehr: ' + entry);
    });
    await t.step('„Zeichnung daneben“ gibt es nur einmal', async () => {
      t.equal(await t.page.locator('.analysis-split').count(), 1, 'Schalter „Zeichnung daneben“');
      t.equal(await t.page.locator('.analysis-controls label.check').count(), 0, 'Zusätzlicher Schalter im Panel');
    });
    await t.closePanel();

    await t.scheme('Veresterung', [
      { id: 's1', name: 'Ethanol', smiles: 'CCO' },
      { id: 's2', name: 'Essigsäure', smiles: 'CC(=O)O' },
    ]);
    await t.step('Werkzeugleiste bei Schemata', async () => {
      const bar = (await t.page.locator('.chemistry-bar').innerText())
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);
      t.equal(bar.join(' · '), 'Suche · Elemente · Analyse · Reaktion · Zeichnung', 'Werkzeugleiste');
    });
    await t.step('Schema ohne Auswahl: Strukturauswahl statt Fehler', async () => {
      await t.toolbar('Analyse').click();
      await t.wait(1500);
      t.equal(await t.page.locator('.analysis-choice-grid button').count(), 2, 'Strukturen zur Auswahl');
      t.equal(await t.page.locator('.error-banner').count(), 0, 'Fehlermeldung');
    });
    await t.step('Gewählte Struktur bleibt beim Reiterwechsel', async () => {
      await t.page.locator('.analysis-choice-grid button').filter({ hasText: 'Essigsäure' }).click();
      await t.wait(1500);
      t.check((await t.page.locator('.analysis-subject').innerText()).includes('Essigsäure'), 'Struktur nicht genannt');
      await t.tab('Eigenschaften');
      t.equal(await t.store(() => window.__studioTest.store.state.editObjectId), 's2', 'Struktur nach Reiterwechsel');
    });
    await t.closePanel();
    await t.step('Reaktion: Reiter und Mehr', async () => {
      await t.toolbar('Reaktion').click();
      await t.wait(1500);
      const tabs = await t.page.locator('.analysis-tab-row > button').allInnerTexts();
      t.equal(tabs.join(' · '), 'Reaktion und Mechanismus · Bilanz · Mengen und Ausbeute · Atomzuordnung', 'Reiter');
      await t.page.locator('.analysis-more').getByText('Mehr').click();
      const entries = (await t.menuEntries()).join(' | ');
      await t.page.keyboard.press('Escape');
      t.check(
        entries.includes('Retrosynthese: Bindungen trennen') && entries.includes('Synthese: Bindungen knüpfen'),
        'Mehr: ' + entries,
      );
      await t.tab('Bilanz');
      t.equal(await t.panelTitle(), 'Reaktionsbilanz', 'Panel nach Reiter Bilanz');
    });
  },
};
