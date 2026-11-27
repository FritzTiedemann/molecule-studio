'use strict';
// Getting started: the hint on an empty drawing, a new project without a save dialog, examples from the help.
module.exports = {
  title: 'Einstieg',
  async run(t) {
    await t.step('Leere Zeichnung zeigt, wo man anfängt', async () => {
      const hint = t.page.locator('.canvas-empty-hint');
      await hint.waitFor({ timeout: 15000 });
      t.check((await hint.innerText()).includes('Beispiele'), 'Hinweis nennt die Beispiele');
    });
    await t.step('Neues Projekt beginnt unbenannt, ohne Speicherdialog', async () => {
      await t.openPanel('newProject');
      await t.page.locator('.workbench input').first().fill('Testprojekt');
      await t.page.getByRole('button', { name: 'Projekt anlegen' }).click();
      await t.wait(800);
      const state = await t.store(() => {
        const s = window.__studioTest.store.state;
        return { name: s.document.projects[0].name, saveState: s.saveState, token: s.token || null };
      });
      t.equal(
        JSON.stringify([state.name, state.saveState, state.token]),
        JSON.stringify(['Testprojekt', 'Speicherort wählen', null]),
        'Projekt',
      );
    });
    await t.step('Beispiel-Molekül aus der Hilfe', async () => {
      await t.openPanel('help');
      await t.page.locator('.help-examples button').filter({ hasText: 'Aspirin' }).click();
      await t.page.waitForFunction(() => window.__studioTest.store.molecule?.name === 'Aspirin', null, {
        timeout: 15000,
      });
      const atoms = await t.store(() => window.__studioTest.store.graph.atoms.length);
      t.check(atoms === 13, 'Aspirin hat 13 schwere Atome, erhalten ' + atoms);
      t.check(!(await t.page.locator('.canvas-empty-hint').count()), 'Hinweis verschwindet mit der Zeichnung');
    });
    await t.step('Beispiel-Schema mit Rollen am Pfeil', async () => {
      await t.openPanel('help');
      await t.page.locator('.help-examples button').filter({ hasText: 'Veresterung' }).click();
      await t.page.waitForFunction(() => window.__studioTest.store.reaction?.name === 'Veresterung', null, {
        timeout: 20000,
      });
      const roles = await t.store(() =>
        window.__studioTest.store.reaction.objects
          .filter(o => o.kind === 'molecule')
          .map(o => o.name + ':' + (o.role || '-')),
      );
      t.equal(
        roles.join(' '),
        'Essigsäure:reactant Ethanol:reactant Ethylacetat:product Wasser:product',
        'Rollen aus dem Pfeil',
      );
    });
    await t.step('Hinweis nur auf wirklich leerer Zeichnung', async () => {
      // As soon as anything is on the canvas (also only a text, arrow or shape) the hint is gone.
      const hint = t.page.locator('.canvas-empty-hint');
      await t.store(() => window.__studioTest.store.addMolecule());
      await hint.waitFor({ timeout: 15000 });
      await t.store(() =>
        window.__studioTest.octet.current.replace({
          atoms: [],
          bonds: [],
          captions: [{ id: 1, text: 'Notiz', x: 0, y: 0 }],
        }),
      );
      await t.wait(800);
      t.check(!(await hint.count()), 'kein Hinweis über einer Zeichnung, die nur Text enthält');
      await t.page.keyboard.press('Control+z');
      await t.wait(800);
      t.check((await hint.count()) === 1, 'Hinweis kommt zurück, wenn die Zeichnung wieder leer ist');
    });
  },
};
