'use strict';
// The Text tool's palette (user report 29.11.2026): no periodic table any more; the font size of the next or the
// selected text box, italic, superscript and subscript on the marked characters, and special characters.
module.exports = {
  title: 'Textpalette',
  async run(t) {
    const p = t.page;
    await t.molecule('Leer', 'C');
    const palette = p.locator('.studio-text-palette');
    const textTool = p.locator('.octet-surface nav button[data-studio-tool="text"]');
    const button = name => palette.getByRole('button', { name, exact: true });
    // The captions of the drawing as saved (the molecule's Octet file).
    const captions = () =>
      p.evaluate(() => {
        const text = window.__studioTest.store.molecule?.octetDrawing?.text;
        if (!text) return [];
        const file = JSON.parse(text);
        return file.captions || file.mol?.captions || file.document?.captions || [];
      });
    const canvas = async (fx, fy) => {
      const box = await p.locator('.octet-surface .canvas').first().boundingBox();
      await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await t.wait(500);
    };

    await t.step('Text-Werkzeug zeigt die Textpalette, kein Periodensystem', async () => {
      await textTool.click();
      await t.wait(500);
      t.check(await palette.isVisible(), 'Textpalette offen');
      t.equal(await p.locator('.periodic').count(), 0, 'Periodensystem');
      t.check(await button('Tiefgestellt').isDisabled(), 'Formatieren ohne Text gesperrt');
    });

    await t.step('Größe für das nächste Textfeld, Tiefstellen der markierten Zeichen', async () => {
      const size = palette.getByRole('spinbutton');
      await size.fill('18');
      await size.press('Enter');
      await t.wait(300);
      await canvas(0.75, 0.25);
      t.check(await palette.isVisible(), 'Palette bleibt beim Klick in die Zeichnung offen');
      await p.keyboard.type('H2O');
      await p.keyboard.press('ArrowLeft');
      await p.keyboard.press('Shift+ArrowLeft');
      t.check(!(await button('Tiefgestellt').isDisabled()), 'Formatieren beim Schreiben möglich');
      await button('Tiefgestellt').click();
      await t.wait(300);
      await p.keyboard.press('End');
      await p.keyboard.press('Escape');
      await t.wait(600);
      const c = (await captions()).find(x => x.text === 'H2O');
      t.check(!!c, 'Text H2O angelegt: ' + JSON.stringify(await captions()));
      t.equal(c?.size, 18, 'Schriftgröße');
      t.check(
        (c?.runs || []).some(r => r.text === '2' && r.script === 'sub') &&
          !(c?.runs || []).some(r => r.text.includes('H') && r.script),
        'nur die 2 tiefgestellt: ' + JSON.stringify(c?.runs),
      );
    });

    await t.step('Ausgewähltes Textfeld: größer und kursiv', async () => {
      await palette.waitFor({ timeout: 3000 });
      t.check(!(await button('Kursiv').isDisabled()), 'ausgewähltes Textfeld formatierbar');
      await button('Größer').click();
      await t.wait(300);
      await button('Kursiv').click();
      await t.wait(400);
      const c = (await captions()).find(x => x.text === 'H2O');
      t.equal(c?.size, 19, 'Schriftgröße nach „Größer“');
      t.check(!!c?.italic || (c?.runs || []).every(r => r.italic), 'kursiv: ' + JSON.stringify(c));
    });

    await t.step('Hochstellen und griechische Buchstaben', async () => {
      // With a text box picked, the first click only clears the pick; the next one opens a new box.
      await canvas(0.75, 0.6);
      if (!(await p.locator('.octet-surface [contenteditable]').count())) await canvas(0.75, 0.6);
      t.check(await palette.isVisible(), 'Palette noch offen');
      await button('alpha').click();
      await t.wait(200);
      await p.keyboard.type('-Helix 13C');
      for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
      await p.keyboard.press('Shift+ArrowRight');
      await p.keyboard.press('Shift+ArrowRight');
      await button('Hochgestellt').click();
      await t.wait(300);
      await p.keyboard.press('End');
      await p.keyboard.press('Escape');
      await t.wait(600);
      const c = (await captions()).find(x => x.text.startsWith('α'));
      t.equal(c?.text, 'α-Helix 13C', 'Text mit α');
      t.check(
        (c?.runs || []).some(r => r.text === '13' && r.script === 'super'),
        '13 hochgestellt: ' + JSON.stringify(c?.runs),
      );
    });

    await t.step('Anderes Werkzeug schließt die Palette', async () => {
      await p.locator('.octet-surface nav button[data-studio-tool="select"]').click();
      await t.wait(400);
      t.check(!(await palette.count()), 'Palette geschlossen');
    });
  },
};
