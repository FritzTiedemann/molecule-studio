'use strict';
// Orbital types and the atom selection (5.6.3, src/OrbitalLadder.tsx, src/OrbitalCard.tsx, src/ElectronPairs.tsx,
// chemistry/orbital_atoms.py).
// Formaldehyde in 6-31G(d), the automatic orbital basis: the energy levels carry their textbook types (n, π, π*);
// choosing atoms fades the levels without a share on them, choosing the C=O bond colours the levels by their effect
// there; the card explains the orbital shown. A chosen atom shows its electron pairs (lone pairs, bonds) as their
// own diagram (src/ElectronPairs.tsx); a click shows the pair's orbital, the card the MOs it lies in.
// Butadiene: the HOMO is a bonding π orbital that is antibonding between
// C2 and C3 – type and local effect are told apart.
module.exports = {
  title: 'Orbitaltypen und Atomauswahl',
  async run(t) {
    const quiet = () =>
      t.page.waitForFunction(
        () => !/wird berechnet/i.test(document.querySelector('.workbench-3d')?.innerText || ''),
        null,
        { timeout: 300000, polling: 200 },
      );
    const open = async (name, smiles) => {
      await t.molecule(name, smiles);
      await t.openPanel('3d');
      await t.wait(2500);
      await t.page.locator('.three-d-toolbar .tabs button').filter({ hasText: 'Orbitale' }).click();
      await t.wait(500);
      await t.page.getByRole('button', { name: /Lokal auf der CPU berechnen/ }).click();
      await t.page.locator('.stage-levels .orbital-ladder').waitFor({ timeout: 300000 });
      await quiet();
    };
    // As a selection in the linked 2D drawing (src/OctetSurface.tsx sends this event); atoms by drawing order.
    const choose = (...indices) =>
      t.page.evaluate(indices => {
        const atoms = window.__studioTest.store.molecule.graph.atoms;
        window.dispatchEvent(new CustomEvent('studio-drawing-selection', { detail: indices.map(i => atoms[i].id) }));
      }, indices);
    const level = name => t.page.locator(`.orbital-ladder [role="button"][aria-label^="${name},"]`).first();
    const card = () => t.page.locator('.orbital-card').innerText();

    await t.step('Formaldehyd: 6-31G(d), Typen im Energieschema, Hinweis ohne Atomwahl', async () => {
      await open('Formaldehyd', 'C=O');
      t.check(/6-31G\(d\)/.test(await t.page.locator('.workbench-3d').innerText()), 'Basis nicht 6-31G(d)');
      const types = await t.page.locator('.orbital-ladder text.type-name').allTextContents();
      t.check(
        ['n', 'π', 'π*', 'σ'].every(n => types.includes(n)),
        'Typen: ' + types.join(' '),
      );
      t.check(/^HOMO · n/.test(await t.page.locator('.viewer-overlay b').innerText()), 'HOMO nicht als n');
      t.check(await t.page.locator('.orbital-card .tip').isVisible(), 'Kein Hinweis zur Atomwahl');
    });
    await t.step(
      'Sauerstoff gewählt: seine zwei freien Elektronenpaare im Schema, Klick zeigt das Orbital',
      async () => {
        await choose(1);
        await t.page.locator('.electron-pairs svg').waitFor({ timeout: 120000 });
        t.check(
          /Elektronenpaare an O 2/.test(await t.page.locator('.electron-pairs .pairs-title').innerText()),
          'Kein Elektronenpaar-Schema für O 2',
        );
        const lone = t.page.locator('.electron-pairs [role="button"][aria-label^="freies Paar"]');
        t.check((await lone.count()) === 2, 'Freie Paare am O: ' + (await lone.count()));
        // The higher lone pair (the p-type one): mostly the HOMO.
        await lone.last().click();
        await quiet();
        const text = await card();
        t.check(/Freies Elektronenpaar an O 2/.test(text), 'Karte: ' + text);
        t.check(/HOMO\s*\d+ %/.test(text), 'HOMO nicht unter den Molekülorbitalen des Paars: ' + text);
        t.check(
          /^Freies Elektronenpaar an O 2/.test(await t.page.locator('.viewer-overlay b').innerText()),
          'Bild nicht das Paar',
        );
        await t.page.locator('.stage-main').scrollIntoViewIfNeeded();
        await t.shot('formaldehyd-elektronenpaar');
        // From the pair to the molecular orbital it mainly lies in.
        await t.page
          .locator('.orbital-card .pair-orbitals button')
          .filter({ hasText: /^HOMO\s/ })
          .click();
        await quiet();
        t.check(/^HOMO · n/.test(await t.page.locator('.viewer-overlay b').innerText()), 'HOMO nicht angezeigt');
        t.check(await t.page.locator('.stage-levels text.type-name').first().isVisible(), 'Nicht zurück im MO-Schema');
      },
    );
    await t.step('Bindung C=O: Linien grün/rot, LUMO π* antibindend', async () => {
      await choose(0, 1);
      await t.page.locator('.levels-switch button').filter({ hasText: 'Molekülorbitale' }).click();
      await t.page.locator('.orbital-card .selection b').filter({ hasText: 'C 1 – O 2' }).waitFor();
      t.check((await t.page.locator('.orbital-ladder g.bond-antibindend').count()) >= 1, 'Keine rote Linie');
      t.check((await t.page.locator('.orbital-ladder g.bond-bindend').count()) >= 1, 'Keine grüne Linie');
      await level('LUMO').click();
      await quiet();
      const text = await card();
      t.check(/π\*-Orbital/.test(text) && /Knoten/.test(text), 'LUMO nicht π* mit Knoten: ' + text);
      await t.page.locator('.stage-main').scrollIntoViewIfNeeded();
      await t.shot('formaldehyd-bindung');
    });
    await t.step('Atom im 3D-Bild anklicken und mit einem zweiten Klick wieder abwählen', async () => {
      await choose();
      // The atom's place on the screen, from the 3D viewer (src/ThreeD.tsx exposes it for tests);
      // modelToScreen gives page coordinates; the picture must be in view.
      const clickAtom = async i => {
        await t.page.locator('.model-viewer').scrollIntoViewIfNeeded();
        const p = await t.page.evaluate(i => {
          const v = window.__studioTest.viewer(),
            a = v.getModel().selectedAtoms({})[i];
          return v.modelToScreen({ x: a.x, y: a.y, z: a.z });
        }, i);
        await t.page.mouse.click(p.x, p.y);
      };
      const picked = () => t.page.locator('.model-picking output').innerText();
      await clickAtom(1);
      await t.page.waitForFunction(() => /O 2/.test(document.querySelector('.model-picking output')?.innerText || ''));
      t.check(await t.page.locator('.levels-switch').isVisible(), 'Kein Umschalter nach der Atomwahl');
      await clickAtom(1);
      await t.page.waitForFunction(() => !/O 2/.test(document.querySelector('.model-picking output')?.innerText || ''));
      t.check(!/O 2/.test(await picked()), 'O 2 nicht abgewählt: ' + (await picked()));
      t.check(!(await t.page.locator('.levels-switch').isVisible()), 'Umschalter bleibt nach dem Abwählen');
      await quiet();
      t.check(/^(HOMO|LUMO)/.test(await t.page.locator('.viewer-overlay b').innerText()), 'Bild zeigt kein MO');
    });
    await t.step('Lehrhilfen: Knotenflächen und zweites Orbital zum Vergleich', async () => {
      await t.page.getByLabel('Zweites Orbital zum Vergleich').selectOption({ label: 'HOMO · n' });
      await t.page.waitForFunction(
        () => /\+ HOMO/.test(document.querySelector('.viewer-overlay')?.innerText || ''),
        null,
        { timeout: 60000 },
      );
      await t.page.getByLabel(/Knotenflächen zeigen/).check();
      await t.wait(800);
      t.check(await t.page.locator('.phase-legend.compare').isVisible(), 'Keine Legende für das zweite Orbital');
    });
    await t.step('Zweiatomige Moleküle mit beschrifteten C (H2C=O)', async () => {
      // The analysis views' drawing (src/vendor/presentation.js); the editor follows the same rule (octet/src/render.ts).
      const text = await t.page.evaluate(() => {
        const host = document.createElement('div');
        host.innerHTML = '<svg>' + window.ChemDraw.graphSVG(window.__studioTest.store.molecule.graph) + '</svg>';
        return host.textContent;
      });
      t.check(/C/.test(text) && /O/.test(text), 'Formaldehyd ohne beschriftetes C: ' + text);
      await t.closePanel();
    });
    await t.step('Butadien: HOMO π insgesamt bindend, an C2–C3 antibindend', async () => {
      await open('Butadien', 'C=CC=C');
      await choose(1, 2);
      await t.page.locator('.levels-switch button').filter({ hasText: 'Molekülorbitale' }).click();
      await t.page.locator('.orbital-card .selection b').filter({ hasText: 'C 2 – C 3' }).waitFor();
      const text = await card();
      t.check(/π-Orbital, insgesamt bindend/.test(text), 'HOMO nicht als bindendes π: ' + text);
      t.check(/antibindend – zwischen den beiden Atomen liegt ein Knoten/.test(text), 'Nicht antibindend an C2–C3');
      t.check(/hier aber antibindend/.test(text), 'Keine Erklärung des Unterschieds');
      await t.page.locator('.orbital-card').scrollIntoViewIfNeeded();
      await t.shot('butadien-karte');
      await t.closePanel();
    });
  },
};
