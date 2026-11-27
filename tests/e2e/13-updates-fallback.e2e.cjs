'use strict';
// Fallback updates (desktop/updates.cjs, src/Updates.tsx): GitHub cannot be reached (a closed local port). Since 5.6.7
// the start-up check and the settings ask GitHub first and then, by themselves, the fallback server – a local test
// server with a version list signed by a key made for this test – which answers with a newer version. Before, the
// settings only offered "Fallback-Update prüfen" and the start-up check stayed silent.
const http = require('node:http');
const crypto = require('node:crypto');
const { newKeyPair } = require('../../desktop/feed-signature.cjs');

let server;
module.exports = {
  title: 'Updates über den Ersatzserver',
  async env() {
    const keys = newKeyPair();
    server = http.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/`;
    const setup = Buffer.from('MZ Testsetup '.repeat(200));
    const text =
      JSON.stringify(
        {
          format: 1,
          product: 'Molecule Studio',
          versions: [
            {
              version: '9.9.9',
              date: '2026-11-21',
              notes: 'Testversion vom Ersatzserver',
              files: [
                {
                  kind: 'setup',
                  name: 'MoleculeStudio-Setup-9.9.9-x64.exe',
                  url: base + 'v9.9.9/MoleculeStudio-Setup-9.9.9-x64.exe',
                  size: setup.length,
                  sha256: crypto.createHash('sha256').update(setup).digest('hex'),
                },
              ],
            },
          ],
        },
        null,
        2,
      ) + '\n';
    const signature = crypto.sign(null, Buffer.from(text), crypto.createPrivateKey(keys.privatePem)).toString('base64');
    server.on('request', (req, res) => {
      const body = {
        '/molecule-studio-updates.json': text,
        '/molecule-studio-updates.json.sig': signature,
        '/v9.9.9/MoleculeStudio-Setup-9.9.9-x64.exe': setup,
      }[req.url];
      res.writeHead(body == null ? 404 : 200);
      res.end(body ?? '');
    });
    return {
      // Port 1 on this computer: nothing listens there, as when GitHub cannot be reached.
      MOLECULE_STUDIO_UPDATE_FEED: 'http://127.0.0.1:1/molecule-studio-updates.json',
      MOLECULE_STUDIO_UPDATE_FALLBACK: base + 'molecule-studio-updates.json',
      MOLECULE_STUDIO_UPDATE_KEY: keys.publicBase64,
    };
  },
  async cleanup() {
    await new Promise(resolve => server?.close(resolve));
  },
  async run(t) {
    await t.step('Beim Start: GitHub nicht erreichbar, der Ersatzserver bietet 9.9.9 an', async () => {
      // The start-up check runs 4 s after the window is ready.
      await t.page.locator('.update-prompt').filter({ hasText: '9.9.9' }).waitFor({ timeout: 30000 });
      await t.shot('angebot-beim-start');
      await t.page.keyboard.press('Escape');
    });
    await t.step('Einstellungen: GitHub zuerst, dann von selbst der Ersatzserver', async () => {
      await t.openPanel('settings', { tab: 'updates' });
      await t.page.locator('.update-state').filter({ hasText: '9.9.9' }).waitFor({ timeout: 30000 });
      const text = await t.page.locator('.update-settings').innerText();
      t.check(
        /GitHub ist gerade nicht erreichbar, deshalb wurde der Ersatzserver gefragt/.test(text),
        'Hinweis fehlt: ' + text.slice(0, 300),
      );
      t.check(
        !(await t.page.locator('.update-settings .warning').isVisible()),
        'Fehlermeldung trotz Antwort des Ersatzservers',
      );
      t.check(!(await t.page.locator('.update-fallback').isVisible()), 'Knopf „Fallback-Update prüfen“ trotz Antwort');
      await t.shot('ersatzserver');
    });
  },
};
