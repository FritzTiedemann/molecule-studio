'use strict';
// Drawing tools after the review of 19.11.2026: German template library, menu entries wrap instead of ending in
// "…", keys for ring, template, peptide, shape and eraser, the eraser removes a ring when clicked inside it.
module.exports = {
  title: 'Zeichenwerkzeuge',
  async run(t) {
    await t.molecule('Leer', 'C');
    const tool = id => t.page.locator(`.octet-surface nav button[data-studio-tool="${id}"]`);
    /** Opens a tool's menu (a second click on the active tool). */
    const openMenu = async id => {
      await tool(id).click();
      await t.wait(150);
      await tool(id).click();
      await t.wait(500);
    };
    const pressed = () =>
      t.page.evaluate(
        () =>
          document.querySelector('.octet-surface nav button[data-studio-tool][aria-pressed="true"]')?.dataset
            .studioTool,
      );

    await t.step('Vorlagenbibliothek auf Deutsch, Suche findet deutsche Namen', async () => {
      await openMenu('template');
      await t.page.locator('.library-category').filter({ hasText: 'Aminosäuren' }).click();
      await t.wait(400);
      t.equal(await t.page.locator('.library-title').innerText(), 'Aminosäuren', 'Überschrift');
      const names = await t.page.locator('.library-name').allInnerTexts();
      t.check(names.includes('Glycin') && names.includes('Asparaginsäure'), 'Namen: ' + names.slice(0, 5).join(', '));
      t.check(!names.includes('Glycine'), 'Englischer Name: Glycine');
      await t.page.locator('.library-search input').fill('Toluol');
      await t.wait(600);
      const found = await t.page.locator('.library-name').allInnerTexts();
      t.check(found.includes('Toluol'), 'Suche nach „Toluol“: ' + found.slice(0, 5).join(', '));
      await t.page.keyboard.press('Escape');
      await t.wait(300);
    });
    await t.step('Menüeinträge werden nicht abgeschnitten', async () => {
      for (const id of ['bond', 'symbol', 'bracket', 'arrow']) {
        await openMenu(id);
        const cut = await t.page.evaluate(() =>
          [...document.querySelectorAll('.strip .variant-name')]
            .filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
            .map(e => e.textContent),
        );
        t.equal(cut.length, 0, `Abgeschnitten im Menü ${id}: ${cut.join(', ')}`);
        await t.page.keyboard.press('Escape');
        await t.wait(300);
      }
    });
    await t.step('Tasten: R Ring, V Vorlage, P Peptid, F Form, Umschalt+R Radierer', async () => {
      const box = await t.page.locator('.octet-surface svg.canvas').boundingBox();
      await t.page.mouse.move(box.x + box.width - 80, box.y + box.height - 80);
      for (const [key, modifiers, id] of [
        ['R', [], 'ring'],
        ['V', [], 'template'],
        ['P', [], 'sequence'],
        ['F', [], 'shape'],
        ['R', ['shift'], 'erase'],
      ]) {
        await t.key(key, modifiers);
        t.equal(await pressed(), id, `Taste ${modifiers.length ? 'Umschalt+' : ''}${key}`);
      }
      const shown = await t.page.evaluate(() => ({
        ring: document.querySelector('.octet-surface nav button[data-studio-tool="ring"]')?.dataset.key,
        erase: document.querySelector('.octet-surface nav button[data-studio-tool="erase"]')?.dataset.key,
      }));
      t.check(!!shown.ring && !!shown.erase, 'Taste nicht im Tooltip: ' + JSON.stringify(shown));
    });
    await t.step('Radierer: Klick in die Ringmitte löscht den Ring', async () => {
      await t.molecule('Benzol', 'c1ccccc1');
      await t.page.evaluate(() => window.__studioTest.octet.current.run('zoom_fit'));
      await t.wait(1000);
      await tool('erase').click();
      await t.wait(200);
      // After fitting, the ring's middle is the canvas middle.
      const box = await t.page.locator('.octet-surface svg.canvas').boundingBox();
      await t.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await t.wait(800);
      t.equal(
        await t.page.evaluate(() => window.__studioTest.store.graph?.atoms.length ?? 0),
        0,
        'Atome nach dem Klick',
      );
    });
  },
};
