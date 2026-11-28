'use strict';
// One place per function: the palette holds drawing tools only, the right-click menu acts on what was clicked, and
// tools that analyse something start from the window (with a bar over the drawing) instead of the palette.
const ANALYSIS_TOOLS = ['Massenfragmentierung', 'Massenspektren', 'Synthese', 'Retrosynthese', 'Atomzuordnung'];

module.exports = {
  title: 'Palette, Rechtsklick und Werkzeuge',
  async run(t) {
    // Ethylene glycol: the middle between its two O labels lies on the C–C bond.
    await t.molecule('Glykol', 'OCCO');
    const middle = async () => {
      // "HO" is drawn as two texts, "O" and "H": the two O texts mark the oxygen atoms.
      const [a, b] = await t.labels('O');
      t.check(a && b, 'Atombeschriftungen nicht gefunden');
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };

    await t.step('Molekül-Palette: nur Zeichenwerkzeuge', async () => {
      const tools = (await t.palette()).join(' | ');
      for (const tool of ANALYSIS_TOOLS.concat(['DC-Platte', 'Tabelle', 'Katalysezyklus']))
        t.check(!tools.includes(tool), 'In der Molekül-Palette: ' + tool);
      for (const tool of ['Auswählen', 'Kette', 'Text', 'Radierer'])
        t.check(tools.includes(tool), 'Fehlt in der Palette: ' + tool);
    });
    await t.step('Rechtsklick auf eine Bindung: nur Objektbefehle', async () => {
      await t.page.mouse.click(...(await middle()), { button: 'right' });
      await t.wait(600);
      const menu = await t.contextMenu(),
        all = [...menu.entries, ...Object.values(menu.subs).flat()].join(' | ');
      t.check(all.includes('Bindungseigenschaften'), 'Kein Bindungsmenü: ' + all.slice(0, 120));
      for (const gone of [
        'Namen und Identität',
        'Spektren',
        'Struktur prüfen',
        'Stoff suchen',
        'Struktur importieren',
        'Analyse',
      ])
        t.check(!menu.entries.includes(gone) && !all.includes(gone + ' '), 'Gehört nicht in den Rechtsklick: ' + gone);
    });
    await t.step(
      'Rechtsklick auf die leere Fläche: einpassen und zentrieren, sonst nichts aus dem Menü Zeichnung',
      async () => {
        await t.page.mouse.click(1250, 800, { button: 'right' });
        await t.wait(600);
        const menu = await t.contextMenu(),
          all = [...menu.entries, ...Object.values(menu.subs).flat()];
        // Die Ansicht der ganzen Zeichnung direkt im Menü.
        for (const there of ['Zeichnung einpassen', 'Zeichnung zentrieren'])
          t.check(
            menu.entries.includes(there),
            'Fehlt im Rechtsklick der leeren Fläche: ' + there + ' (' + menu.entries.join(', ') + ')',
          );
        for (const gone of ['Struktur anordnen', 'Alles auswählen', 'Stoff suchen', 'Namen und Identität'])
          t.check(!all.includes(gone), 'Gehört nicht in den Rechtsklick der leeren Fläche: ' + gone);
        // A right-click menu never scrolls (no scroll bar beside it, user report 27.11.2026).
        const scroll = await t.page.evaluate(() => {
          const body = document.querySelector('.context-list .menu-body');
          return body && { bar: body.offsetWidth - body.clientWidth, overflow: getComputedStyle(body).overflowY };
        });
        t.check(
          scroll && scroll.bar === 0 && scroll.overflow !== 'auto',
          'Rollbalken im Rechtsklickmenü: ' + JSON.stringify(scroll),
        );
        for (const english of ['Molecule and copy', 'Turn, flip and arrange', 'Display and copy'])
          t.check(
            !menu.entries.includes(english) && !(english in menu.subs),
            'Englischer Titel im Rechtsklick: ' + english,
          );
      },
    );

    await t.step('Massenspektrum aus Analyse → Mehr, mit Leiste statt Palettenknopf', async () => {
      await t.toolbar('Analyse').click();
      await t.wait(1500);
      await t.page.locator('.analysis-more').getByText('Mehr').click();
      await t.page
        .locator('.tool-menu-content button')
        .filter({ hasText: /^Massenspektrum \(Fragmente/ })
        .click();
      await t.wait(800);
      t.check(
        (await t.page.locator('.drawing-mode-bar').innerText()).startsWith('Massenspektrum'),
        'Keine Hinweisleiste',
      );
      const tools = (await t.palette()).join(' | ');
      t.check(!tools.includes('Massenspektren'), 'Werkzeug erscheint in der Palette');
    });
    await t.step('Schnitt durch die C–C-Bindung liefert Fragmente mit m/z', async () => {
      const [x, y] = await middle();
      await t.drag([x - 18, y - 30], [x + 18, y + 30]);
      await t.wait(1200);
      const text = await t.page.locator('section.massspec').innerText();
      // [M+H]+ of C2H6O2 and the fragment CH4O from the cut C–C bond.
      t.check(
        text.includes('63,0441') && text.includes('32,0257'),
        'Ion 63,0441 oder Fragment 32,0257 fehlt: ' + text.replace(/\s+/g, ' ').slice(0, 200),
      );
      t.check(text.includes('ber. für'), 'HRMS-Zeile nicht in deutscher Form');
    });
    await t.step('„Fertig“ beendet das Werkzeug', async () => {
      await t.page.locator('.drawing-mode-bar button').click();
      await t.wait(500);
      t.equal(await t.page.locator('.drawing-mode-bar').count(), 0, 'Leiste nach „Fertig“');
    });

    await t.scheme('Schema', [{ id: 's1', name: 'Ethylacetat', smiles: 'CCOC(C)=O' }]);
    await t.step('Schema-Palette: DC-Platte und Tabelle unter den Formen, keine Analysewerkzeuge', async () => {
      const tools = (await t.palette()).join(' | ');
      for (const tool of ANALYSIS_TOOLS) t.check(!tools.includes(tool), 'In der Schema-Palette: ' + tool);
      t.check(tools.includes('Katalysezyklus'), 'Katalysezyklus fehlt im Schema');
      const shape = t.page.locator('.octet-surface nav button[data-studio-tool="shape"]');
      await shape.click();
      await t.wait(200);
      await shape.click();
      await t.wait(400);
      const extras = await t.page.evaluate(() =>
        [...document.querySelectorAll('.strip button.variant')].map(b => b.innerText.trim()),
      );
      t.check(extras.includes('DC-Platte') && extras.includes('Tabelle'), 'DC-Platte/Tabelle fehlen im Formen-Menü');
      await t.page.keyboard.press('Escape');
    });
    await t.step('Retrosynthese aus Reaktion → Mehr, Atomzuordnung von Hand im Reiter', async () => {
      await t.toolbar('Reaktion').click();
      await t.wait(1500);
      await t.page.locator('.analysis-more').getByText('Mehr').click();
      await t.page
        .locator('.tool-menu-content button')
        .filter({ hasText: /^Retrosynthese/ })
        .click();
      await t.wait(600);
      t.check(
        (await t.page.locator('.drawing-mode-bar').innerText()).startsWith('Retrosynthese'),
        'Keine Leiste für Retrosynthese',
      );
      await t.page.locator('.drawing-mode-bar button').click();
      await t.toolbar('Reaktion').click();
      await t.wait(1200);
      await t.tab('Atomzuordnung');
      await t.page.getByText('Von Hand zuordnen', { exact: true }).click();
      await t.wait(600);
      t.check(
        (await t.page.locator('.drawing-mode-bar').innerText()).startsWith('Atomzuordnung von Hand'),
        'Keine Leiste für die Atomzuordnung',
      );
      await t.page.locator('.drawing-mode-bar button').click();
    });
  },
};
