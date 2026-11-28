'use strict';
// 3D and partial charges say before starting what they cannot take (27.11.2026, audit F08): a salt of separate ions
// and a metal ion, instead of a worker error after the start.
module.exports = {
  title: '3D und Partialladungen: Hinweis vor dem Start',
  async run(t) {
    const p = t.page;
    await t.molecule('Natriumbenzoat', '[Na+].[O-]C(=O)c1ccccc1');
    await t.step('3D nennt die getrennten Teile und rechnet nicht', async () => {
      await t.openPanel('3d');
      await t.wait(2500);
      const text = await p.locator('body').innerText();
      t.check(/2 getrennten Teilen/.test(text), 'Hinweis fehlt');
      t.equal(await p.locator('.model-viewer canvas').count(), 0, '3D-Modell trotzdem gerechnet');
      await t.closePanel();
    });
    await t.step('Partialladungen nennen fehlende Parameter für Na', async () => {
      await t.openPanel('partialCharges');
      await t.wait(1500);
      const text = await p.locator('body').innerText();
      t.check(/keine Parameter für Na/.test(text), 'Hinweis fehlt');
      t.check(await p.getByRole('button', { name: 'Partialladungen berechnen' }).isDisabled(), 'Start nicht gesperrt');
      await t.closePanel();
    });
  },
};
