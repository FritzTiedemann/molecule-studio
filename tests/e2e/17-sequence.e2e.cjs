'use strict';
// The Sequence tool (peptide, RNA, DNA) after its overhaul of 23.11.2026: it draws at all (the layout worker stopped
// at once before), its box is German with the sequence's facts, DNA/RNA tools work, a sequence drawn as residue
// labels is read by the analysis (formula of the whole chain, no "Abfragestruktur" banner), and a new chain does not
// land on what is drawn.
module.exports = {
  title: 'Sequenz-Werkzeug',
  async run(t) {
    const p = t.page;
    const tool = id => p.locator(`.octet-surface nav button[data-studio-tool="${id}"]`);
    const bar = () =>
      p.evaluate(() => ({
        buttons: [...document.querySelectorAll('.name-options button')].map(b => b.textContent.trim()),
        facts: document.querySelector('.name-facts')?.textContent || '',
        field: document.querySelector('input.name-field')?.value || '',
      }));
    const status = () =>
      p.evaluate(
        () =>
          [...document.querySelectorAll('footer, .status-bar, [class*=status]')]
            .map(e => e.textContent)
            .find(x => /g\/mol/.test(x)) || '',
      );
    const open = async (x, y) => {
      await p.keyboard.press('Escape');
      await t.wait(200);
      await tool('sequence').click();
      await t.wait(200);
      const box = await p.locator('.octet-surface svg.canvas').boundingBox();
      await p.mouse.click(box.x + x, box.y + y);
      await t.wait(700);
    };
    await t.molecule('Methan', 'C');
    await t.wait(800);

    await t.step('Peptid: deutsche Leiste und Kennzahlen beim Tippen', async () => {
      await open(250, 120);
      await p.keyboard.type('DRVYIHPF');
      await t.wait(800);
      const b = await bar();
      for (const label of ['Peptid', 'N-Acetyl', 'C-Amid', 'Kurzschreibweise'])
        t.check(b.buttons.includes(label), 'Knopf fehlt: ' + label + ' (' + b.buttons.join(', ') + ')');
      for (const english of ['Peptide', 'N-acetyl', 'C-amide', 'Residue labels'])
        t.check(!b.buttons.includes(english), 'Englisch: ' + english);
      t.check(b.facts.includes('8 Aminosäuren') && b.facts.includes('C₅₀H₇₁N₁₃O₁₂'), 'Kennzahlen: ' + b.facts);
      t.check(/M 1\.046,2\d g\/mol/.test(b.facts) && b.facts.includes('pI'), 'Masse/pI: ' + b.facts);
      await p.keyboard.type('B');
      await t.wait(300);
      t.equal((await bar()).facts, 'Keine Aminosäure: B', 'Fehlertext');
      await p.keyboard.press('Backspace');
      await t.wait(200);
    });
    await t.step('Peptid wird gezeichnet, nicht auf das Methan, Analyse liest es', async () => {
      await p.keyboard.press('Enter');
      await t.wait(5000);
      t.check(!(await bar()).field, 'Feld noch offen: die Struktur wurde nicht gezeichnet');
      const s = await status();
      // Peptide C50H71N13O12 plus methane CH4.
      t.check(s.includes('C₅₁H₇₅N₁₃O₁₂'), 'Formel in der Statusleiste: ' + s);
      await t.shot('17-peptid-gezeichnet');
    });
    await t.step('DNA: Gegenstrang, RNA mit U, Übersetzen', async () => {
      await open(250, 620);
      await p.locator('.name-options .name-kinds button').nth(2).click();
      await t.wait(200);
      await p.keyboard.type('GATTACA');
      await t.wait(500);
      let b = await bar();
      t.check(b.facts.includes('GC 29 %') && b.facts.includes('Tm ≈ 18 °C'), 'DNA-Kennzahlen: ' + b.facts);
      await p.locator('.name-tools button').first().click();
      await t.wait(300);
      t.equal((await bar()).field, 'dna: TGTAATC', 'Gegenstrang');
      await p.locator('.name-options .name-kinds button').nth(1).click();
      await t.wait(300);
      t.equal((await bar()).field, 'rna: UGUAAUC', 'Als RNA mit U');
      await p.locator('.name-options .name-kinds button').nth(2).click();
      await t.wait(300);
      await p.keyboard.press('Control+A');
      await p.keyboard.type('dna: ATGGCCTGGTAA');
      await t.wait(300);
      await p.locator('.name-tools button').nth(1).click();
      await t.wait(300);
      t.equal((await bar()).field, 'peptide: MAW', 'Übersetzt');
      await p.keyboard.press('Escape');
      await t.wait(300);
    });
    await t.step('DNA in Kurzschreibweise: Analyse mit der ganzen Kette, keine Warnung', async () => {
      await t.molecule('Leer', 'C');
      await t.wait(800);
      await open(250, 620);
      await p.locator('.name-options .name-kinds button').nth(2).click();
      await t.wait(200);
      await p.keyboard.type('GATTACA');
      await t.wait(300);
      const labels = p.locator('.name-options > button').last();
      if ((await labels.getAttribute('aria-pressed')) !== 'true') await labels.click();
      await t.wait(500);
      await p.keyboard.press('Enter');
      await t.wait(5000);
      const s = await status();
      // GATTACA C69H87N27O39P6 plus methane.
      t.check(s.includes('C₇₀H₉₁N₂₇O₃₉P₆'), 'Formel in der Statusleiste: ' + s);
      t.check(
        !(await p.evaluate(() => document.body.innerText.includes('Abfragestruktur'))),
        'Warnung Abfragestruktur',
      );
      const drawn = await p.evaluate(() => document.querySelector('.octet-surface svg.canvas')?.textContent || '');
      t.check(drawn.includes('dG') && drawn.includes('dC'), 'Kürzel dG und dC gezeichnet: ' + drawn.slice(0, 80));
    });
  },
};
