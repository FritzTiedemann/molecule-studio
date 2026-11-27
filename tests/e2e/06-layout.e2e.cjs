'use strict';
// Adjustable widths (project sidebar, side panel) and the 3D view's height; the 3D panel scrolls as a whole.
module.exports = {
  title: 'Breiten und 3D-Ansicht',
  async run(t) {
    await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
    await t.toolbar('Analyse').click();
    await t.wait(2000);
    const handle = async selector => {
      const b = await t.page.locator(selector).first().boundingBox();
      return [b.x + b.width / 2, b.y + 300];
    };

    await t.step('Seitenbereich breiter ziehen', async () => {
      const before = await t.width('.panel-surface'),
        from = await handle('.workarea > .splitter');
      await t.drag(from, [from[0] - 150, from[1]]);
      t.near(await t.width('.panel-surface'), before + 150, 12, 'Breite nach Ziehen');
    });
    await t.step('Projektleiste breiter ziehen', async () => {
      const before = await t.width('.project-nav'),
        from = await handle('.desktop-body > .splitter');
      await t.drag(from, [from[0] + 60, from[1]]);
      t.near(await t.width('.project-nav'), before + 60, 12, 'Breite nach Ziehen');
    });
    await t.step('Breiten bleiben nach dem Neuladen', async () => {
      const panel = await t.width('.panel-surface'),
        nav = await t.width('.project-nav');
      await t.page.reload();
      await t.page.waitForFunction(() => window.__studioTest, null, { timeout: 60000 });
      await t.wait(1500);
      await t.store(() => {
        const s = window.__studioTest.store;
        s.select('molecule', s.project.molecules.at(-1).id);
      });
      await t.openPanel('overview');
      await t.wait(1500);
      t.near(await t.width('.panel-surface'), panel, 12, 'Seitenbereich');
      t.near(await t.width('.project-nav'), nav, 4, 'Projektleiste');
    });
    await t.step('Doppelklick stellt die Standardbreite wieder her', async () => {
      const at = await handle('.workarea > .splitter');
      await t.page.mouse.dblclick(...at);
      await t.wait(400);
      t.equal(await t.store(() => localStorage.getItem('studio.layout.panelWidth')), null, 'Gespeicherte Breite');
    });
    await t.step('3D-Ansicht nach unten größer ziehen', async () => {
      await t.tab('3D');
      await t.page.locator('.model-viewer canvas').first().waitFor({ timeout: 30000 });
      // The grip in the middle of the window first: since 5.6.3 the view is taller and its grip may lie below.
      await t.page.locator('.model-stage .height-grip').evaluate(e => e.scrollIntoView({ block: 'center' }));
      await t.wait(300);
      const before = await t.height('.model-stage'),
        grip = await t.page.locator('.model-stage .height-grip').boundingBox();
      const from = [grip.x + grip.width / 2, grip.y + grip.height / 2];
      await t.drag(from, [from[0], from[1] + 300]);
      t.check((await t.height('.model-stage')) >= before + 200, '3D-Ansicht nicht größer geworden');
    });
    await t.step('3D-Bereich scrollt mit, Einstellungen bleiben erreichbar', async () => {
      const result = await t.page.evaluate(() => {
        const panel = document.querySelector('.workbench-3d');
        panel.scrollTop = panel.scrollHeight;
        const options = document.querySelector('.model-options').getBoundingClientRect();
        return {
          scrolls: panel.scrollHeight > panel.clientHeight,
          reachable: options.bottom <= innerHeight + 2,
          sideways: panel.scrollWidth > panel.clientWidth + 1,
        };
      });
      t.check(result.scrolls && result.reachable, 'Einstellungen unter der 3D-Ansicht nicht erreichbar');
      t.check(!result.sideways, 'Waagerechter Überlauf im 3D-Bereich');
    });
    await t.closePanel();

    // Fit drawing (Strg+0): a third of the structure's width or height free on either side in the tighter direction,
    // so it fills 3/5 of the canvas, centred (before, small structures stayed small).
    /** Where the drawing sits on the canvas: its size, its share of the canvas, its offset from the canvas middle. */
    const placement = () =>
      t.page.evaluate(() => {
        const svg = document.querySelector('.octet-surface svg.canvas'),
          c = svg.getBoundingClientRect();
        const marks = [...svg.querySelectorAll('text, path, line, polyline, polygon, circle, ellipse')]
          .filter(e => !e.closest('.pages, .page, .selection-marks'))
          .map(e => e.getBoundingClientRect())
          .filter(b => b.width > 0 || b.height > 0);
        const left = Math.min(...marks.map(b => b.left)),
          right = Math.max(...marks.map(b => b.right)),
          top = Math.min(...marks.map(b => b.top)),
          bottom = Math.max(...marks.map(b => b.bottom));
        return {
          size: [right - left, bottom - top],
          share: Math.max((right - left) / c.width, (bottom - top) / c.height),
          offset: [(left + right) / 2 - (c.left + c.width / 2), (top + bottom) / 2 - (c.top + c.height / 2)],
        };
      });
    await t.step('Zeichnung einpassen: ein Drittel der Strukturgröße Rand', async () => {
      await t.molecule('Ibuprofen', 'CC(C)Cc1ccc(cc1)[C@H](C)C(=O)O');
      await t.page.evaluate(() => window.__studioTest.octet.current.run('zoom_actual'));
      await t.wait(800);
      await t.key('0', ['control']);
      await t.wait(1200);
      const fit = await placement();
      t.near(fit.share, 0.6, 0.05, 'Anteil der Struktur an der Zeichenfläche');
      t.check(Math.abs(fit.offset[0]) < 30 && Math.abs(fit.offset[1]) < 30, 'Nicht mittig: ' + fit.offset.join(', '));
    });
    // Centre on page: the view (not the drawing) moves to the middle of everything drawn, zoom unchanged, even with
    // a few atoms selected (before, it moved the selection to the page's middle).
    await t.step('Auf der Seite zentrieren: Ansicht zur Mitte, Zoom bleibt', async () => {
      const atoms = await t.page.evaluate(() =>
        JSON.stringify(window.__studioTest.store.graph.atoms.map(a => [a.x, a.y])),
      );
      const box = await t.page.locator('.octet-surface svg.canvas').boundingBox();
      await t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await t.page.mouse.wheel(260, 160);
      await t.wait(800);
      const before = await placement();
      t.check(Math.hypot(...before.offset) > 100, 'Ansicht vorher nicht verschoben: ' + before.offset.join(', '));
      await t.page.evaluate(() => window.__studioTest.octet.current.select([0, 1]));
      await t.page.evaluate(() => window.__studioTest.octet.current.run('centre_page'));
      await t.wait(1500);
      const after = await placement();
      t.near(after.size[0], before.size[0], 2, 'Zoom verändert (Breite)');
      t.check(
        Math.abs(after.offset[0]) < 60 && Math.abs(after.offset[1]) < 30,
        'Nicht mittig: ' + after.offset.join(', '),
      );
      const moved = await t.page.evaluate(() =>
        JSON.stringify(window.__studioTest.store.graph.atoms.map(a => [a.x, a.y])),
      );
      t.equal(moved, atoms, 'Zeichnung verschoben statt Ansicht');
    });
  },
};
