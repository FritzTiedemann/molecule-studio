'use strict';
// Reaction mechanisms without the AI assistant and in schemes (27.11.2026):
// - the rule-based search runs locally when the assistant is off (audit F14: it was unreachable),
// - a mechanism inserted into a scheme arrives in the drawing editor as Octet's own electron arrows (not free pen
//   curves of the old drawing module), with its highlights on atoms and bonds and formulas with subscripts.
module.exports = {
  title: 'Mechanismus ohne KI und im Schema',
  async run(t) {
    const p = t.page;
    await t.scheme('Fischer', [
      { id: 'a', name: 'Essigsäure', smiles: 'CC(=O)O' },
      '+',
      { id: 'b', name: 'Ethanol', smiles: 'CCO' },
      { id: 'c', name: 'Ethylacetat', smiles: 'CCOC(C)=O' },
      '+',
      { id: 'd', name: 'Wasser', smiles: 'O' },
    ]);
    await t.store(() => {
      const s = window.__studioTest.store;
      s.change(
        'Rollen',
        () => {
          for (const o of s.reaction.objects)
            if (o.graph) {
              o.role = ['a', 'b'].includes(o.id) ? 'reactant' : 'product';
              o.roleMode = 'manual';
            }
        },
        false,
      );
    });
    await t.wait(1200);

    await t.step('Ohne KI-Assistent: regelbasierte Suche findet die Fischer-Veresterung', async () => {
      await t.openPanel('analysis');
      await t.wait(1200);
      await t.tab('Reaktion und Mechanismus');
      const start = p.getByRole('button', { name: 'Regelbasiert suchen (ohne KI)' });
      t.check((await start.count()) === 1, 'Kein Start ohne KI');
      // The search with the local reaction model (F15) is offered exactly when the models are installed.
      const installed = await p.evaluate(() =>
        window.studio
          .mlStatus()
          .then(s => !!s.installed)
          .catch(() => false),
      );
      t.equal(
        await p.getByRole('button', { name: /Mit Reaktionsmodell suchen/ }).count(),
        installed ? 1 : 0,
        'Knopf „Mit Reaktionsmodell suchen“ (Modelle installiert: ' + installed + ')',
      );
      // Without the assistant: neither the assistant's search nor "all searches" (5.7.0, separate searches).
      t.equal(await p.getByRole('button', { name: 'Mit KI-Assistent suchen' }).count(), 0, 'Assistentensuche ohne KI');
      t.equal(await p.getByRole('button', { name: /Alle Suchen starten/ }).count(), 0, '„Alle Suchen“ ohne KI');
      await start.click();
      await p.waitForFunction(
        () => !/werden geprüft/.test(document.querySelector('.reaction-planner')?.innerText || ''),
        null,
        { timeout: 120000, polling: 500 },
      );
      await t.wait(1500);
      const preview = await p.evaluate(() => document.querySelector('.rp-preview')?.innerText || '');
      t.check(/Fischer-Veresterung/.test(preview), 'Kein Ergebnis: ' + preview.slice(0, 200));
      t.check(!/KI-Hypothese|KI-Plausibilität/.test(preview), 'Ergebnis ohne KI als KI bezeichnet');
    });

    await t.step('Ins Schema: Octet-Elektronenpfeile, Hervorhebungen, Formeln mit tiefgestellten Zahlen', async () => {
      await p.getByRole('button', { name: /Gesamten Mechanismus ins Schema einfügen/ }).click();
      await t.wait(4000);
      await t.closePanel();
      await t.wait(1000);
      const doc = await p.evaluate(() => {
        const m = window.__studioTest.toOctet();
        // A '+' closer to an electron arrow's arc than a third of a bond (user report 5.7.0: signs under arcs).
        const arcs = (m.arrows || []).filter(a => a.kind === 'curved' || a.kind === 'fishhook'),
          close = (m.captions || [])
            .filter(c => c.text === '+')
            .filter(c =>
              arcs.some(a => {
                const [x1, y1] = a.from,
                  [x2, y2] = a.to,
                  mx = (x1 + x2) / 2 - a.bend * (y2 - y1),
                  my = (y1 + y2) / 2 + a.bend * (x2 - x1);
                for (let i = 2; i <= 18; i++) {
                  const t = i / 20,
                    cx = 2 * mx - (x1 + x2) / 2,
                    cy = 2 * my - (y1 + y2) / 2,
                    x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2,
                    y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2;
                  if (Math.hypot(x - c.x, y - c.y) < 0.7) return true;
                }
                return false;
              }),
            ).length;
        return {
          kinds: (m.arrows || []).map(a => a.kind),
          coloured: m.atoms.filter(a => a.colour).length,
          texts: (m.captions || []).map(c => c.text).join(' | '),
          maps: m.atoms.filter(a => a.map).length,
          either: m.bonds.filter(b => b.display === 'either').length,
          lonelyH: m.atoms.filter(
            (a, i) =>
              a.label === 'H' &&
              m.bonds.some(
                b => b.atoms.includes(i) && m.atoms[b.atoms[0] === i ? b.atoms[1] : b.atoms[0]].label === 'O',
              ),
          ).length,
          close,
        };
      });
      // User report 5.7.0: blue map numbers, crossed C=O⁺H bonds, "HO—H" and '+' under arcs in the scheme.
      t.equal(doc.maps, 0, 'Atom-Mapping-Nummern im Schema');
      t.equal(doc.either, 0, 'Gekreuzte Doppelbindungen (E/Z unbekannt) im Schema');
      t.check(doc.lonelyH <= 4, 'Zu viele einzeln gezeichnete H an O: ' + doc.lonelyH);
      t.equal(doc.close, 0, 'Pluszeichen unter einem Elektronenpfeil');
      const electron = doc.kinds.filter(k => k === 'curved' || k === 'fishhook').length;
      t.check(electron >= 6, 'Elektronenpfeile als Octet-Pfeile: ' + doc.kinds.join(','));
      t.check(!doc.kinds.includes('curve'), 'Freie Kurven statt Elektronenpfeilen: ' + doc.kinds.join(','));
      t.check(doc.coloured > 0, 'Keine Hervorhebungen im Schema');
      t.check(/C₂H₆O/.test(doc.texts) && !/C2H6O/.test(doc.texts), 'Formel ohne tiefgestellte Zahlen: ' + doc.texts);
      await t.run('zoom_fit');
      await t.wait(800);
      await t.shot('mechanismus-im-schema');
    });

    await t.openPanel('analysis');
    await t.wait(1200);
    await t.tab('Reaktion und Mechanismus');
    await t.step('Stoff hinzufügen per Name, ohne Online-Suche (F17)', async () => {
      const inputs = p.locator('details.rp-inputs');
      if (!(await inputs.evaluate(d => d.open))) await inputs.locator('summary').first().click();
      const add = p.locator('details.rp-add');
      if (!(await add.evaluate(d => d.open))) await add.locator('summary').click();
      await add.getByRole('button', { name: 'Name', exact: true }).click();
      const online = add.getByRole('checkbox');
      if (await online.isChecked()) await online.uncheck();
      await add.getByRole('textbox').fill('Aceton');
      await add.getByRole('button', { name: 'In Entwurf aufnehmen' }).click();
      await p.waitForFunction(() => /Aceton/.test(document.querySelector('.rp-input-list')?.innerText || ''), null, {
        timeout: 30000,
      });
    });
  },
};
