'use strict';
// Helpers for the interface tests (tests/e2e/*.e2e.cjs, started by scripts/e2e.cjs).
// Each test file gets its own program window with an empty test profile, so nothing touches real user data.
const path = require('node:path');
const fs = require('node:fs/promises');

const root = path.resolve(__dirname, '..', '..');
const { _electron } = require(path.join(root, 'node_modules', 'playwright'));

class Failure extends Error {}

/** Starts the program (source tree or a built program folder) with an empty profile in `out`. */
async function launch({ exe, out, env: extra = {} }) {
  await fs.rm(out, { recursive: true, force: true });
  const profile = path.join(out, 'profile');
  await fs.mkdir(profile, { recursive: true });
  const env = { ...process.env, ...extra, MOLECULE_STUDIO_TEST: '1', MOLECULE_STUDIO_DATA_DIR: profile };
  delete env.ELECTRON_RUN_AS_NODE;
  // A new profile starts in the language of Windows (src/app-language.ts); the tests expect German on any Windows.
  const lang = '--lang=de-DE';
  const app = await _electron.launch(
    exe
      ? { executablePath: path.join(exe, 'Molecule Studio.exe'), args: [lang], env, timeout: 90000 }
      : {
          executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
          args: [root, lang],
          env,
          timeout: 90000,
        },
  );
  const page = await app.firstWindow();
  const errors = [];
  // Script errors on the page fail the test file, except the one a test raises on purpose.
  page.on('pageerror', error => {
    if (!error.message.includes('E2E-Testfehler')) errors.push(error.message);
  });
  // The window must be shown to render, but no window may appear on the desktop while tests run: show it off
  // screen, without focus and without a taskbar button.
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setSkipTaskbar(true);
    window.setPosition(-32000, -32000);
    window.showInactive();
  });
  await page.setViewportSize({ width: 1460, height: 940 });
  await page.waitForFunction(() => window.__studioTest, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  return { app, page, errors };
}

/** The test context handed to each test: steps, checks and shortcuts into the program. */
function context({ app, page, errors, out, log }) {
  const t = {
    app,
    page,
    errors,
    out,
    check(condition, message) {
      if (!condition) throw new Failure(message);
    },
    equal(actual, expected, message) {
      if (actual !== expected)
        throw new Failure(`${message}: erwartet ${JSON.stringify(expected)}, erhalten ${JSON.stringify(actual)}`);
    },
    near(actual, expected, tolerance, message) {
      if (!(Math.abs(actual - expected) <= tolerance))
        throw new Failure(`${message}: erwartet ${expected} ± ${tolerance}, erhalten ${actual}`);
    },
    async step(name, run) {
      const started = Date.now();
      try {
        await run();
        log.push({ name, ok: true, ms: Date.now() - started });
      } catch (error) {
        const shot = path.join(out, name.replace(/[^\wäöüÄÖÜß-]+/g, '_') + '.png');
        await page.screenshot({ path: shot }).catch(() => {});
        log.push({
          name,
          ok: false,
          ms: Date.now() - started,
          message: String(error.message || error).split('\n')[0],
          shot,
        });
      }
    },
    wait: ms => page.waitForTimeout(ms),
    shot: name => page.screenshot({ path: path.join(out, name + '.png') }),

    // --- Content ----------------------------------------------------------------------------------------------
    /** Adds a molecule from SMILES and opens it. */
    async molecule(name, smiles) {
      await page.evaluate(
        async ([name, smiles]) => {
          const r = await window.studio.chem({ action: 'import', text: smiles });
          window.__studioTest.store.addMolecule(name, r.graph);
        },
        [name, smiles],
      );
      await page.waitForTimeout(1800);
    },
    /** Adds a reaction scheme with structures (and optional plus signs between them) and opens it. */
    async scheme(name, items) {
      await page.evaluate(
        async ([name, items]) => {
          const s = window.__studioTest.store,
            objects = [];
          let x = 100;
          for (const item of items) {
            if (item === '+') {
              objects.push({ id: 'plus' + x, kind: 'symbol', type: 'plus', text: '+', x, y: 200 });
              x += 140;
              continue;
            }
            const graph = (await window.studio.chem({ action: 'import', text: item.smiles })).graph;
            objects.push({ id: item.id, kind: 'molecule', name: item.name, graph, x, y: 200 });
            x += 300;
          }
          s.addReaction(name);
          s.change(
            'Strukturen',
            () => {
              s.reaction.objects.push(...objects);
            },
            false,
          );
        },
        [name, items],
      );
      await page.waitForTimeout(1800);
    },
    store: fn => page.evaluate(fn),
    openPanel: (name, data) =>
      page.evaluate(([name, data]) => window.__studioTest.openPanel(name, data), [name, data ?? null]),
    closePanel: () => page.evaluate(() => window.__studioTest.openPanel('')),
    run: command => page.evaluate(command => window.__studioTest.octet.current.run(command), command),

    // --- Window -----------------------------------------------------------------------------------------------
    toolbar: label => page.locator('.chemistry-bar').getByText(label, { exact: true }),
    async tab(label) {
      await page
        .locator('.analysis-tab-row > button')
        .filter({ hasText: new RegExp('^' + label + '$') })
        .click();
      await page.waitForTimeout(1500);
    },
    panelTitle: () => page.evaluate(() => document.querySelector('.workbench h1')?.innerText ?? ''),
    /** Palette tool names, an asterisk on the active one. */
    palette: () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.octet-surface nav button[aria-label]')].map(
          b => b.getAttribute('aria-label') + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''),
        ),
      ),
    /** Entries of the open tool menu (toolbar menus, "Mehr"). */
    menuEntries: () =>
      page
        .locator('.tool-menu-content')
        .innerText()
        .then(text =>
          text
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean),
        ),
    /** Entries of the open right-click menu and of its sub-menus. */
    async contextMenu() {
      const first = await page.evaluate(
        () =>
          document
            .querySelector('[role=menu]')
            ?.innerText.split('\n')
            .map(s => s.trim())
            .filter(Boolean) ?? [],
      );
      const subs = {};
      const triggers = page.locator('[role=menu] [aria-haspopup]');
      const n = await triggers.count();
      for (let i = 0; i < n; i++) {
        const trigger = triggers.nth(i),
          label = (await trigger.innerText()).trim();
        await trigger.click().catch(() => {});
        await page.waitForTimeout(250);
        subs[label] = await page.evaluate(() =>
          [...document.querySelectorAll('[role=menu]')].slice(1).flatMap(m =>
            m.innerText
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean),
          ),
        );
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      return { entries: first, subs };
    },
    /** Screen centre of each atom label on the canvas ("O", "HO" …), in drawing order. */
    labels: text =>
      page.evaluate(
        text =>
          [...document.querySelectorAll('.octet-surface svg.canvas text')]
            .filter(t => t.textContent === text)
            .map(t => {
              const r = t.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2];
            }),
        text,
      ),
    /** A real key press as Windows delivers it (passes the window's shortcut handling, unlike page.keyboard). */
    async key(keyCode, modifiers = []) {
      await app.evaluate(
        ({ BrowserWindow }, [keyCode, modifiers]) => {
          const contents = BrowserWindow.getAllWindows()[0].webContents;
          contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
          contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
        },
        [keyCode, modifiers],
      );
      await page.waitForTimeout(500);
    },
    async drag([x1, y1], [x2, y2]) {
      await page.mouse.move(x1, y1);
      await page.mouse.down();
      await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 5 });
      await page.mouse.move(x2, y2, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(600);
    },
    width: selector =>
      page
        .locator(selector)
        .first()
        .evaluate(e => Math.round(e.getBoundingClientRect().width)),
    height: selector =>
      page
        .locator(selector)
        .first()
        .evaluate(e => Math.round(e.getBoundingClientRect().height)),
    /** Clicks the empty canvas (no selection) far from the drawing. */
    async clickEmpty() {
      await page.mouse.click(1300, 820);
      await page.waitForTimeout(200);
    },
  };
  return t;
}

module.exports = { root, launch, context, Failure };
