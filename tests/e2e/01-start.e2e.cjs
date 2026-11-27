'use strict';
// Start, version, the one bar (no Windows menu bar), header menu and keyboard shortcuts.
const path = require('node:path');
const { root } = require('./lib.cjs');

module.exports = {
  title: 'Start, Leisten und Tastenkürzel',
  async run(t) {
    const version = require(path.join(root, 'package.json')).version;

    await t.step('Version im Kopf = package.json', async () => {
      t.equal(await t.page.locator('.brand small').innerText(), version, 'Version');
    });
    await t.step('Keine Windows-Menüleiste', async () => {
      t.check(
        await t.app.evaluate(({ Menu }) => Menu.getApplicationMenu() === null),
        'Es gibt noch eine Anwendungsmenüleiste.',
      );
    });

    await t.molecule('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O');
    await t.step('Werkzeugleiste bei Molekülen', async () => {
      const bar = (await t.page.locator('.chemistry-bar').innerText())
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);
      t.equal(bar.join(' · '), 'Suche · Elemente · Analyse · Zeichnung', 'Werkzeugleiste');
    });
    await t.step('Dateimenü im Kopf', async () => {
      await t.page.locator('.save-group summary').click();
      const entries = await t.page.locator('.save-group .menu').innerText();
      for (const entry of ['Neues Projekt', 'Speichern unter', 'Drucken', 'Projektverlauf', 'Im Explorer zeigen'])
        t.check(entries.includes(entry), 'Fehlt im Dateimenü: ' + entry);
      await t.page.locator('.save-group summary').click();
    });
    await t.step('Menü Zeichnung: Anordnen, Ansicht, Stil', async () => {
      await t.toolbar('Zeichnung').click();
      const entries = (await t.menuEntries()).join(' | ');
      await t.page.keyboard.press('Escape');
      for (const entry of [
        'ANORDNEN',
        'Struktur anordnen',
        'ANSICHT',
        'Zeichnung einpassen',
        'Raster anzeigen',
        'STIL',
        'Zeichenstil und Seite …',
      ])
        t.check(entries.includes(entry), 'Fehlt: ' + entry);
      for (const gone of ['Fischer', 'Spektren', 'KI'])
        t.check(!entries.includes(gone), 'Gehört nicht ins Menü Zeichnung: ' + gone);
    });

    await t.step('F1 öffnet die Hilfe', async () => {
      await t.key('F1');
      t.equal(await t.panelTitle(), 'Hilfe', 'Panel nach F1');
      const text = await t.page.locator('.help').innerText();
      t.check(
        text.includes('Tastenkürzel') && text.includes('Handbuch öffnen'),
        'Hilfe ohne Tastenkürzel oder Handbuch-Knopf',
      );
      await t.closePanel();
    });
    await t.step('Selbsttest auf der Hilfe-Seite: alles in Ordnung', async () => {
      await t.key('F1');
      await t.page.locator('.self-test li').first().waitFor({ timeout: 30000 });
      const rows = await t.page.locator('.self-test li').allInnerTexts();
      t.equal(rows.length, 4, 'Zahl der geprüften Teile');
      t.check(
        rows.every(r => r.startsWith('✓')),
        'Selbsttest meldet Probleme: ' + rows.filter(r => !r.startsWith('✓')).join(' | '),
      );
      await t.closePanel();
    });
    await t.step('Fehler der Oberfläche landen im Fehlerprotokoll', async () => {
      const fs = require('node:fs'),
        path = require('node:path');
      const log = path.join(t.out, 'profile', 'logs', 'molecule-studio.log');
      await t.page.evaluate(() => {
        setTimeout(() => {
          throw new Error('E2E-Testfehler (absichtlich)');
        });
      });
      await t.wait(1000);
      t.check(
        fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('E2E-Testfehler'),
        'Fehler nicht im Protokoll: ' + log,
      );
    });
    await t.step('Strg+E öffnet den Export', async () => {
      await t.key('E', ['control']);
      t.equal(await t.panelTitle(), 'Zeichnung exportieren', 'Panel nach Strg+E');
      await t.closePanel();
    });
    await t.step('Strg+K öffnet die Befehlssuche', async () => {
      await t.key('K', ['control']);
      t.check((await t.page.locator('dialog[open]').count()) > 0, 'Befehlssuche nicht offen');
      await t.page.keyboard.press('Escape');
    });
    await t.step('Strg+Umschalt+Plus / 0 ändern die Oberflächengröße', async () => {
      const zoom = () =>
        t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomLevel());
      await t.key('Plus', ['control', 'shift']);
      t.equal(await zoom(), 0.5, 'Zoomstufe nach Strg+Umschalt+Plus');
      await t.key('0', ['control', 'shift']);
      t.equal(await zoom(), 0, 'Zoomstufe nach Strg+Umschalt+0');
    });
  },
};
