'use strict';
// Switching the language in Settings while the program runs: everything shown afterwards is in the new language –
// also results calculated before the switch, the toolbar, the status bar and the project bar – without a restart.
const { germanLines } = require('./language-check.cjs');

const PANELS = [
  'overview',
  'properties',
  'nmr',
  'names',
  'validation',
  'variants',
  'oxidation',
  '3d',
  'help',
  'settings',
];

module.exports = {
  title: 'Sprache im laufenden Programm umschalten',
  async run(t) {
    const found = [];
    const look = async (where, selector = 'body') => {
      const text = await t.page.evaluate(s => {
        for (const d of document.querySelectorAll(s + ' details')) d.open = true;
        return document.querySelector(s)?.innerText ?? '';
      }, selector);
      for (const line of germanLines(text)) found.push(`${where}: ${line}`);
    };
    await t.step('Auf Deutsch rechnen', async () => {
      await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
      for (const panel of PANELS.slice(0, 7)) {
        await t.openPanel(panel);
        await t.wait(2500);
      }
      await t.closePanel();
    });
    await t.step('In den Einstellungen auf Englisch umschalten', async () => {
      await t.openPanel('settings');
      await t.wait(800);
      await t.page.locator('.settings-content select').first().selectOption('en');
      await t.wait(2500);
      await look('Einstellungen nach dem Umschalten');
      await t.closePanel();
      await t.wait(1000);
      await look('Hauptfenster');
    });
    await t.step('Vorher berechnete Bereiche', async () => {
      for (const panel of PANELS) {
        await t.openPanel(panel);
        await t.wait(2500);
        await look(panel, '.workbench');
      }
      await t.closePanel();
    });
    await t.step('Keine deutschen Texte nach dem Umschalten', async () => {
      const lines = [...new Set(found)];
      require('node:fs').writeFileSync(require('node:path').join(t.out, 'deutsch.txt'), lines.join('\n'), 'utf8');
      t.check(
        !lines.length,
        `${lines.length} deutsche Stellen (Liste: deutsch.txt), z. B. ${lines.slice(0, 3).join(' | ')}`,
      );
    });
  },
};
