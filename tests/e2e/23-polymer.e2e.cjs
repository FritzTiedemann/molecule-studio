'use strict';
// The polymer editor (5.8.0): a third kind of drawing beside molecules and schemes. Each kind is created from the
// project sidebar, edited, analysed, exported, saved and opened again; a part opens as an ordinary molecule.
// Since the user's test of 28.11.2026: one molecule per document, zoomable views, base symbols, 3D for every kind
// (atom models, a computed stretch of plastic, ways to a protein structure), analyses and own repeat units.
const path = require('node:path');
const fs = require('node:fs');

module.exports = {
  title: 'Polymer-Editor',
  async run(t) {
    const p = t.page;
    const polymer = () =>
      p.evaluate(() => {
        const s = window.__studioTest.store;
        const x = s.state.kind === 'polymer' ? s.project.polymers.find(y => y.id === s.state.documentId) : null;
        return (
          x && {
            name: x.name,
            type: x.type,
            strands: x.strands.map(y => y.codes.join('')),
            links: x.links.length,
            synthetic: x.synthetic,
          }
        );
      });
    const props = () => p.evaluate(() => document.querySelector('.poly-properties')?.innerText || '');
    const create = async (kind, start = 'Beispiel', text = '') => {
      await p.getByRole('button', { name: 'Polymer anlegen' }).first().click();
      const dialog = p.locator('.poly-new');
      await dialog.getByText(kind, { exact: true }).click();
      await dialog.getByText(new RegExp('^' + start)).click();
      if (text) await dialog.getByRole('textbox', { name: 'Sequenztext' }).fill(text);
      await dialog.getByRole('button', { name: 'Anlegen' }).click();
      await t.wait(600);
    };

    await t.step('Peptid aus dem Beispiel: Angiotensin II mit Formel, pI und ε280', async () => {
      t.check((await p.locator('.nav-section', { hasText: 'Polymere' }).count()) >= 1, 'Abschnitt „Polymere“ fehlt');
      await create('Peptid / Protein');
      const x = await polymer();
      t.equal(x?.strands[0], 'DRVYIHPF', 'Beispielsequenz');
      const text = await props();
      t.check(/C₅₀H₇₁N₁₃O₁₂/.test(text), 'Formel fehlt: ' + text.slice(0, 300));
      t.check(/pI \d/.test(text) && /ε₂₈₀/.test(text), 'pI oder ε280 fehlt');
      t.check(/Polymer/.test(await p.locator('.active-title').innerText()), 'Titel nennt nicht „Polymer“');
      await t.shot('polymer-peptid');
    });

    await t.step('Tippen, Rückgängig, Disulfidbrücke, verknüpften Rest entfernen', async () => {
      await p.locator('.poly-sequence').click();
      await p.keyboard.press('Control+End');
      await p.keyboard.type('CAC');
      await t.wait(300);
      t.equal((await polymer()).strands[0], 'DRVYIHPFCAC', 'Getippt');
      await p.keyboard.type('z');
      t.check(
        /kein Baustein/.test(await p.locator('.poly-hint').innerText()),
        'Kein Hinweis bei ungültigem Buchstaben',
      );
      await t.wait(1400);
      await t.store(() => window.__studioTest.store.undo());
      await t.wait(300);
      t.equal((await polymer()).strands[0], 'DRVYIHPF', 'Rückgängig nimmt das Getippte als einen Schritt zurück');
      await t.store(() => window.__studioTest.store.redo());
      await t.wait(300);
      const selects = p.locator('.poly-properties select');
      await selects.nth(0).selectOption({ label: 'C9' });
      await selects.nth(1).selectOption({ label: 'C11' });
      await p.getByRole('button', { name: 'Verbinden' }).click();
      await t.wait(300);
      t.equal((await polymer()).links, 1, 'Brücke angelegt');
      // DRVYIHPF (C50H71N13O12) + C, A, C = C59H86N16O15S2; the bridge takes two H.
      t.check(
        /C₅₉H₈₄N₁₆O₁₅S₂/.test(await props()),
        'Formel mit Brücke (−2 H): ' + (await props()).replace(/\s+/g, ' ').slice(0, 300),
      );
      // Removing a bridged cysteine asks first.
      await p.locator('.poly-sequence').click();
      await p.keyboard.press('Control+End');
      await p.keyboard.press('Backspace');
      t.check(await p.locator('.poly-confirm').isVisible(), 'Keine Rückfrage beim Entfernen eines verknüpften Rests');
      await p.locator('.poly-confirm').getByRole('button', { name: 'Entfernen' }).click();
      await t.wait(300);
      const x = await polymer();
      t.equal([x.strands[0], x.links].join(' '), 'DRVYIHPFCA 0', 'Rest und Brücke entfernt');
    });

    await t.step('Perlenkette, Suche und Atomansicht als Molekülkopie', async () => {
      await p.getByRole('tab', { name: 'Perlenkette' }).click();
      t.check((await p.locator('.poly-picture circle').count()) === 10, 'Perlen fehlen');
      await t.shot('polymer-perlenkette');
      await p.getByRole('tab', { name: 'Sequenz' }).click();
      await p.getByRole('textbox', { name: 'Position oder Motiv suchen' }).fill('YIH');
      await p.getByRole('button', { name: 'Suchen' }).click();
      t.check(/Position 4–6/.test(await props()), 'Motiv nicht ausgewählt: ' + (await props()).slice(0, 300));
      const before = await t.store(() => window.__studioTest.store.project.molecules.length);
      await p.getByRole('button', { name: /als Molekül öffnen/i }).click();
      await p.waitForFunction(n => window.__studioTest.store.project.molecules.length > n, before, { timeout: 60000 });
      const m = await t.store(() => {
        const s = window.__studioTest.store;
        return { kind: s.state.kind, atoms: s.molecule?.graph.atoms.length, name: s.molecule?.name };
      });
      t.check(m.kind === 'molecule' && m.atoms > 20 && /\(4–6\)/.test(m.name), 'Molekülkopie: ' + JSON.stringify(m));
    });

    await t.step('DNA: Basensymbole, Zoom, GC, Übersetzen in ein neues Protein', async () => {
      await create('DNA');
      // The example opens with the base symbols: 12 pairs, two pieces each.
      t.check((await p.locator('.poly-picture').innerText()).includes('3′→5′'), 'Basensymbole fehlen');
      t.equal(await p.locator('.poly-picture path[data-index]').count(), 24, 'Basenpaare als Symbole');
      const width = () => p.locator('.poly-picture svg').evaluate(el => Number(el.getAttribute('width')));
      const before = await width();
      await p.getByRole('button', { name: 'Größer' }).click();
      t.check((await width()) > before * 1.1, 'Zoom vergrößert die Ansicht nicht');
      await p.getByRole('button', { name: 'Kleiner' }).click();
      await t.shot('polymer-dna');
      const text = await props();
      t.check(/GC-Gehalt/.test(text) && /Schmelztemperatur/.test(text), 'GC/Tm fehlt');
      const count = await t.store(() => window.__studioTest.store.project.polymers.length);
      await p.getByRole('button', { name: /Übersetzen/ }).click();
      await t.wait(400);
      // One molecule per document: the protein is a document of its own; the DNA stays open.
      t.equal((await polymer()).type, 'dna', 'DNA bleibt offen');
      const made = await t.store(() => window.__studioTest.store.project.polymers.at(-1));
      t.equal(made.type + ':' + made.strands[0].codes.join(''), 'peptide:MAS', 'ATGGCTAGCTAA → MAS (Stopp)');
      t.equal(await t.store(() => window.__studioTest.store.project.polymers.length), count + 1, 'Neues Dokument');
    });

    await t.step('Analyse: GC-Verlauf, Leseraster und Schnittstellen; Klick wählt aus', async () => {
      await p.getByRole('tab', { name: 'Analyse' }).click();
      const text = await p.locator('.poly-analysis').innerText();
      t.check(/GC-Gehalt entlang der Kette/.test(text) && /Offene Leseraster/.test(text), 'Analysen fehlen');
      t.check(
        /Restriktionsenzym/.test(text) && /NheI/.test(text),
        'NheI (GCTAGC) nicht gefunden: ' + text.slice(0, 500),
      );
      await p.locator('.poly-analysis .poly-list-pick').last().click();
      t.check(/Position 4–9/.test(await props()), 'Schnittstelle nicht ausgewählt: ' + (await props()).slice(0, 300));
      await t.shot('polymer-analyse');
      await p.getByRole('tab', { name: 'Sequenz' }).click();
    });

    await t.step('Synthetisch: PE mit n = 3 ist C6H14; Verteilung gibt Mn, Mw, Đ', async () => {
      await create('Kunststoff (synthetisches Polymer)');
      t.check(/M\(n\) = 28,05 · n/.test(await props()), 'M(n) fehlt');
      await p.getByRole('spinbutton', { name: 'Wiederholungen n' }).fill('3');
      await t.wait(300);
      t.check(/C₆H₁₄/.test(await props()), 'C6H14 fehlt: ' + (await props()).slice(0, 400));
      await p.getByRole('button', { name: 'Verteilung eintragen' }).click();
      await t.wait(300);
      const text = await props();
      t.check(
        /150,00 g\/mol/.test(text) && /166,67 g\/mol/.test(text) && /1,111/.test(text),
        'Mn/Mw/Đ: ' + text.slice(0, 600),
      );
      await t.shot('polymer-synthetisch');
    });

    await t.step('Kunststoff in 3D: ein berechnetes Kettenstück, nach Einheiten gefärbt', async () => {
      await p.getByRole('tab', { name: '3D' }).click();
      await p.waitForSelector('.poly-helix-view canvas', { timeout: 60000 });
      await t.wait(800);
      t.check(/Einheiten abwechselnd/.test(await p.locator('.poly-3d').innerText()), 'Legende der Einheiten fehlt');
      await t.shot('polymer-kunststoff-3d');
      await p.getByRole('tab', { name: 'Aufbau' }).click();
    });

    await t.step('Eigene Wiederholungseinheit über SMILES mit zwei *', async () => {
      await p.getByRole('button', { name: /Eigene Einheit/ }).click();
      const dialog = p.locator('dialog', { hasText: 'Eigene Wiederholungseinheit' });
      await dialog.getByRole('textbox').first().fill('*CC(C)(C(=O)OC)*');
      await p.waitForFunction(
        () => /C₅H₈O₂/.test(document.querySelector('.poly-unit-preview')?.textContent || ''),
        null,
        { timeout: 30000 },
      );
      await dialog.locator('.poly-two input').nth(0).fill('Mein PMMA');
      await dialog.locator('.poly-two input').nth(1).fill('MPM');
      await dialog.getByRole('button', { name: 'Einheit anlegen' }).click();
      await t.wait(400);
      const x = await polymer();
      t.check(x.synthetic.custom?.[0]?.formula === 'C5H8O2', 'Eigene Einheit nicht gespeichert');
      t.equal(x.synthetic.units[0].unit, x.synthetic.custom[0].id, 'Eigene Einheit gewählt');
      t.check(/C₅H₈O₂/.test(await props()), 'Formel der eigenen Einheit fehlt rechts');
    });

    await t.step('Import aus FASTA mit zwei Einträgen; Export nennt Verluste', async () => {
      await create(
        'Peptid / Protein',
        'Aus Text',
        '>A Insulin A-Kette\nGIVEQCCTSICSLYQLENYCN\n>B Insulin B-Kette\nFVNQHLCGSHLVEALYLVCGERGFFYTPKT\n',
      );
      // One molecule per document: the two chains of the FASTA text become two documents.
      const names = await t.store(() => window.__studioTest.store.project.polymers.map(y => y.name));
      t.check(
        names.some(n => /Insulin A-Kette/.test(n)) && names.some(n => /Insulin B-Kette/.test(n)),
        'Zwei Dokumente',
      );
      t.equal((await polymer()).strands.length, 1, 'Eine Kette je Dokument');
      await p.getByRole('button', { name: 'Exportieren' }).click();
      await t.wait(500);
      t.check(await p.locator('.poly-export').isVisible(), 'Export für Polymere fehlt');
      t.check((await p.locator('.poly-export').innerText()).includes('Alles enthalten'), 'Verlustangabe fehlt');
      await p.locator('.poly-export').getByRole('button', { name: 'Schließen' }).click();
    });

    await t.step('RNA: Haarnadel als Sekundärstruktur, falsche Klammern werden genannt', async () => {
      await create('RNA');
      t.check((await p.locator('.poly-picture circle').count()) === 18, 'Sekundärstruktur nicht gezeichnet');
      t.check(/6 Basenpaare · 1 Stamm · 1 Haarnadelschleife/.test(await props()), 'Zusammenfassung fehlt');
      await t.shot('polymer-rna');
      const input = p.getByRole('textbox', { name: /Punkt-Klammer/ });
      await input.fill('((((((......)))))');
      t.check(/17 Zeichen/.test(await props()), 'Längenfehler nicht genannt');
      await input.fill('((((((......)))))).');
      await input.blur();
      await t.wait(200);
      t.equal((await polymer()).strands[0], 'GGGAAACUUCGGUUUCCC', 'Sequenz unverändert');
      t.equal(
        await t.store(() => window.__studioTest.store.polymer.strands[0].structure),
        '((((((......))))))',
        'Ungültige Struktur nicht übernommen',
      );
    });

    await t.step('DNA in 3D: Modell und alle Atome, Bild mit Herkunft', async () => {
      await create('DNA');
      await p.getByRole('tab', { name: '3D' }).click();
      await p.waitForSelector('.poly-helix-view canvas', { timeout: 20000 });
      await t.wait(800);
      t.check(/B-Form-Doppelhelix/.test(await p.locator('.poly-3d-note').innerText()), 'Hinweis zum Modell fehlt');
      t.check(/Länge als B-DNA/.test(await props()), 'Länge in nm fehlt in den Eigenschaften');
      // The canvas fills the frame (a legend once took the whole height).
      const h = await p.locator('.poly-helix-view').evaluate(el => el.getBoundingClientRect().height);
      t.check(h > 300, '3D-Fläche zu klein: ' + h);
      await t.shot('polymer-dna-3d');
      await p.getByRole('tab', { name: 'Alle Atome' }).click();
      await t.wait(800);
      await t.shot('polymer-dna-atome');
      const picture = path.join(t.out, 'dna-3d.png');
      await t.app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, picture);
      await p.locator('.poly-3d-actions button', { hasText: 'Bild' }).first().click();
      await p.waitForFunction(() => /Bild gespeichert/.test(document.body.innerText), null, { timeout: 10000 });
      t.check(fs.statSync(picture).size > 5000, 'Bild der 3D-Ansicht nicht gespeichert');
      await p.getByRole('tab', { name: 'Sequenz' }).click();
    });

    await t.step('Protein ohne Struktur: 3D nennt die Wege und warum einer nicht geht', async () => {
      await create('Peptid / Protein');
      await p.getByRole('tab', { name: '3D' }).click();
      const text = await p.locator('.poly-finder').innerText();
      t.check(
        /Neue Struktur erstellen/.test(text) && /Struktur importieren/.test(text),
        'Meldung fehlt: ' + text.slice(0, 200),
      );
      t.check(/Braucht mindestens 20 Aminosäuren/.test(text), 'Grund für die gesperrte Suche fehlt');
      t.check(
        await p.getByRole('button', { name: 'Datenbanken durchsuchen' }).isDisabled(),
        'Suche mit 8 Aminosäuren nicht gesperrt',
      );
      t.check(/Online vorhersagen/.test(text) && /Auf diesem Rechner vorhersagen/.test(text), 'Vorhersage-Wege fehlen');
      await t.shot('polymer-protein-3d-wege');
      await p.getByRole('tab', { name: 'Sequenz' }).click();
    });

    await t.step('Lange Kette: 10 000 Aminosäuren tippen und scrollen', async () => {
      const long = 'ACDEFGHIKLMNPQRSTVWY'.repeat(500);
      await create('Peptid / Protein', 'Aus Text', '>Lang\n' + long);
      // Only the rows in view are drawn.
      const cells = await p.locator('.poly-letter').count();
      t.check(cells < 2000, 'Zu viele gezeichnete Zellen: ' + cells);
      await p.locator('.poly-sequence').click();
      await p.keyboard.press('Control+End');
      const times = [];
      for (const letter of 'WWWWW') {
        const t0 = await p.evaluate(() => performance.now());
        await p.keyboard.type(letter);
        await p.waitForFunction(
          n => window.__studioTest.store.polymer.strands[0].codes.length === n,
          10001 + times.length,
        );
        times.push((await p.evaluate(() => performance.now())) - t0);
      }
      const typing = Math.max(...times);
      const t1 = await p.evaluate(() => performance.now());
      await p.locator('.poly-sequence').evaluate(el => (el.scrollTop = el.scrollHeight / 2));
      await t.wait(50);
      const scrolled = await p.locator('.poly-letter').count();
      const scroll = (await p.evaluate(() => performance.now())) - t1;
      console.log(
        `         10 000 Reste: Tippen höchstens ${typing.toFixed(0)} ms je Taste, Scrollen ${scroll.toFixed(0)} ms`,
      );
      t.check(typing < 400, 'Tippen zu langsam: ' + typing.toFixed(0) + ' ms');
      t.check(scrolled > 100 && scrolled < 2000, 'Nach dem Scrollen nicht gezeichnet: ' + scrolled);
      t.check(/C[₀-₉]{5}H/.test(await props()), 'Formel einer langen Kette fehlt');
    });

    await t.step('Strukturdatei (PDB) importieren: Ketten, Lücke, Herkunft und 3D-Modell', async () => {
      const file = path.join(__dirname, '..', 'fixtures', 'polymer', 'test-structure.pdb');
      await t.app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, file);
      await p.getByRole('button', { name: 'Polymer anlegen' }).first().click();
      const dialog = p.locator('.poly-new');
      await dialog.getByText('Peptid / Protein', { exact: true }).click();
      await dialog.getByText(/^Aus einer Datei/).click();
      await dialog.getByRole('button', { name: 'Datei wählen …' }).click();
      await p.waitForFunction(() => /1 Lücke/.test(document.querySelector('.poly-file')?.innerText || ''), null, {
        timeout: 10000,
      });
      await dialog.getByRole('button', { name: 'Anlegen' }).click();
      await p.waitForSelector('.poly-helix-view canvas', { timeout: 20000 });
      await t.wait(800);
      const x = await polymer();
      t.equal(x.strands.join(' '), 'MKTAYIAKQRVKSHFSRQLE ACGTAC', 'Ketten aus der Datei');
      const text = await props();
      t.check(
        /Lücken in der Struktur \(nicht beobachtete Reste\): 11–14\./.test(text) &&
          /X-RAY DIFFRACTION · 1,8 Å/.test(text),
        'Herkunft fehlt: ' + text.slice(0, 400),
      );
      t.check(/Röntgenstruktur/.test(await p.locator('.poly-3d-bar').innerText()), 'Kopf der 3D-Ansicht');
      t.equal(await p.locator('.poly-tab').count(), 1, 'Ein Struktur-Tab');
      // Other representations for a structure.
      await p.locator('.poly-3d-field select').first().selectOption('surface');
      await p.locator('.poly-3d-field select').nth(1).selectOption('hydro');
      await t.wait(600);
      t.check(/wassermeidend/.test(await p.locator('.poly-3d').innerText()), 'Legende der Hydrophobie fehlt');
      await t.shot('polymer-pdb-3d');
      // Editing the chain: the model stays as the file has it, and the editor says so.
      await p.getByRole('tab', { name: 'Sequenz' }).click();
      await p.locator('.poly-sequence').click();
      await p.keyboard.press('Control+End');
      await p.keyboard.type('G');
      t.check(/seit dem Import bearbeitet/.test(await props()), 'Hinweis auf geänderte Sequenz fehlt');
      // The structure no longer fits: a message, and in 3D the button that maps the file onto the sequence again.
      t.check(/passt nicht mehr zur 3D-Struktur/.test(await p.locator('.poly-stale').innerText()), 'Meldung fehlt');
      await t.wait(1400); // the typing's undo step is closed
      await p.locator('.poly-stale').getByRole('button', { name: 'Zur 3D-Ansicht' }).click();
      await p.locator('.poly-3d .poly-stale').getByRole('button', { name: 'Neu zuordnen' }).click();
      await p.waitForFunction(() => !document.querySelector('.poly-stale'), null, { timeout: 10000 });
      const fitted = await t.store(() => {
        const x = window.__studioTest.store.polymer;
        return x.structures[0].chains.every(c => x.strands.find(s => s.id === c.strand).codes.join('') === c.codes);
      });
      t.check(fitted, 'Struktur nicht neu zugeordnet');
      await t.store(() => window.__studioTest.store.undo());
      await t.store(() => window.__studioTest.store.undo());
      await t.wait(300);
      t.equal((await polymer()).strands.join(' '), 'MKTAYIAKQRVKSHFSRQLE ACGTAC', 'Zurück zum Stand der Datei');
    });

    await t.step('Strukturen als Tabs: zweite Struktur, Vergleich, Umbenennen, Schließen mit Rückfrage', async () => {
      await p.getByRole('tab', { name: '3D' }).click();
      await p.locator('.poly-tab-add').click();
      t.check(
        /Neue Struktur erstellen/.test(await p.locator('.poly-finder').innerText()),
        'Neuer Tab zeigt keine Wege',
      );
      await p.locator('.poly-finder-card button', { hasText: 'Aus Datei' }).click();
      await p.waitForFunction(() => document.querySelectorAll('.poly-tab').length === 2, null, { timeout: 15000 });
      await p.locator('.poly-3d-actions button', { hasText: 'Vergleichen' }).click();
      await p.locator('.poly-3d-panel button.primary').click();
      await p.waitForSelector('.poly-compare .poly-helix-view canvas', { timeout: 20000 });
      const note = await p.locator('.poly-compare .poly-3d-note').innerText();
      t.check(/RMSD 0,00 Å/.test(note), 'Gleiche Datei sollte RMSD 0 ergeben: ' + note.slice(0, 200));
      await t.shot('polymer-vergleich');
      // The sticks of the different places can be switched off (each structure has its own colour for them).
      const sticks = p.locator('.poly-compare .poly-3d-check input');
      t.check(await sticks.isChecked(), 'Stäbchen sind anfangs an');
      await sticks.click();
      t.check(!(await sticks.isChecked()), 'Stäbchen ausschalten');
      await p.getByRole('button', { name: 'Vergleich beenden' }).click();
      await p.locator('.poly-tab').nth(1).dblclick();
      await p.locator('.poly-tab input').fill('Zweite Kopie');
      await p.keyboard.press('Enter');
      await t.wait(300);
      t.check((await p.locator('.poly-tab').nth(1).innerText()).includes('Zweite Kopie'), 'Umbenennen');
      await p.locator('.poly-tab-close').nth(1).click();
      t.check(/nicht exportiert/.test(await p.locator('.poly-confirm').innerText()), 'Keine Rückfrage beim Schließen');
      await p.locator('.poly-confirm').getByRole('button', { name: 'Schließen', exact: true }).click();
      await t.wait(400);
      t.equal(await p.locator('.poly-tab').count(), 1, 'Tab geschlossen');
      t.equal(await t.store(() => window.__studioTest.store.polymer.structures.length), 1, 'Struktur gelöscht');
      // Exported first: closing needs no question.
      const out = path.join(t.out, 'struktur.pdb');
      await t.app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, out);
      await p.locator('.poly-3d-actions button', { hasText: 'Exportieren' }).click();
      await p.waitForFunction(() => window.__studioTest.store.polymer.structures[0].exported === true, null, {
        timeout: 10000,
      });
      t.check(/^(HEADER|ATOM)/m.test(fs.readFileSync(out, 'utf8')), 'Exportierte Struktur');
    });

    await t.step(
      'Form und Enden: Ring schließt die Enden aus; Basensymbole mit wählbarer Abschnittslänge',
      async () => {
        await create('DNA');
        await p.locator('.poly-choice', { hasText: '5′-Ende' }).getByRole('radio', { name: '5′-Phosphat' }).click();
        t.equal(await t.store(() => window.__studioTest.store.polymer.strands[0].start), true, '5′-Phosphat');
        await p.locator('.poly-choice', { hasText: 'Form' }).getByRole('radio', { name: 'Ringförmig' }).click();
        const s = await t.store(() => window.__studioTest.store.polymer.strands[0]);
        t.check(s.circular && !s.start && !s.end, 'Ring ohne Enden: ' + JSON.stringify([s.circular, s.start, s.end]));
        t.equal(await p.locator('.poly-choice', { hasText: '5′-Ende' }).count(), 0, 'Enden beim Ring nicht wählbar');
        await p.getByRole('tab', { name: 'Basensymbole' }).click();
        await p.locator('.poly-toolbar .poly-3d-field select').selectOption('5');
        await t.wait(300);
        // 12 pairs in sections of 5: three sections, each with its own two backbones.
        t.equal(await p.locator('.poly-picture rect[rx="3"]').count(), 6, 'Drei Abschnitte');
      },
    );

    await t.step('Seitenleiste: Abschnitte einklappen und wieder ausklappen', async () => {
      const head = p.locator('.nav-section-toggle', { hasText: 'Polymere' }).first();
      const rows = () => p.locator('.library-row:has(.lucide-dna)').count();
      const before = await rows();
      t.check(before >= 3, 'Polymere in der Liste: ' + before);
      await head.click();
      t.equal(await rows(), 0, 'Eingeklappt: keine Polymere sichtbar');
      t.equal(await head.locator('small').innerText(), String(before), 'Anzahl am eingeklappten Abschnitt');
      await head.click();
      t.equal(await rows(), before, 'Wieder ausgeklappt');
    });

    await t.step('Speichern und wieder öffnen: Format 5, alle Polymere da', async () => {
      const file = path.join(t.out, 'polymere.molstudio');
      await t.app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, file);
      const before = await t.store(() => window.__studioTest.store.project.polymers.map(x => x.name + ':' + x.type));
      await p.getByRole('button', { name: 'Speichern', exact: true }).click();
      await p.waitForFunction(() => window.__studioTest.store.state.saveState === 'Gespeichert', null, {
        timeout: 20000,
      });
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      t.equal(saved.formatVersion, 5, 'Formatversion');
      await t.store(() =>
        window.__studioTest.store.load(
          window.__studioTest.store.state.document && {
            formatVersion: 4,
            appVersion: '0',
            projects: [{ id: 'x', name: 'leer', molecules: [], reactions: [], folders: [] }],
            templates: [],
            database: [],
            settings: {},
          },
        ),
      );
      await p.getByRole('button', { name: 'Öffnen', exact: true }).click();
      await p.waitForFunction(() => window.__studioTest.store.project.polymers?.length >= 5, null, { timeout: 20000 });
      const after = await t.store(() => window.__studioTest.store.project.polymers.map(x => x.name + ':' + x.type));
      t.equal(JSON.stringify(after), JSON.stringify(before), 'Polymere nach dem Öffnen');
      // The coordinate file travels inside the project, once.
      const kept = await t.store(() => {
        const d = window.__studioTest.store.state.document;
        const x = window.__studioTest.store.project.polymers.find(y => y.structures?.length);
        return [Object.keys(d.attachments || {}).length, !!d.attachments?.[x?.structures?.[0]?.attachment]];
      });
      t.equal(JSON.stringify(kept), '[1,true]', 'Strukturdatei im Projekt');
    });
  },
};
