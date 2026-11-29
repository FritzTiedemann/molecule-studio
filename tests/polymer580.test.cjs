'use strict';
// The polymer editor's core (src/polymer/, 28.11.2026): model, analysis, formats and atom parts, without the window.
// Reference values: diglycine C4H8N2O3, monoisotopic 132.053492 Da (PubChem CID 11163); angiotensin II DRVYIHPF
// C50H71N13O12, 1046.18 g/mol; PE with H ends and n = 3 is hexane C6H14; equal numbers of chains of 100 and 200 g/mol
// give Mn 150, Mw 166.67, Đ 1.111 (IUPAC definitions); the DNA ATGC pairs with TACG (3′→5′), its reverse complement
// written 5′→3′ is GCAT.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function load(file) {
  const pnpm = path.join(root, 'node_modules', '.pnpm');
  const dir = fs.readdirSync(pnpm).find(n => /^esbuild@\d/.test(n));
  const esbuild = require(path.join(pnpm, dir, 'node_modules', 'esbuild'));
  const out = esbuild.buildSync({
    entryPoints: [path.join(root, 'src', 'polymer', file)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    logLevel: 'error',
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, require);
  return module.exports;
}
const model = load('model.ts'),
  chem = load('chemistry.ts'),
  formats = load('formats.ts'),
  formula = load('formula.ts'),
  atoms = load('atoms.ts'),
  svg = load('svg.ts');
const peptide = codes => ({ ...model.newPolymer('peptide', 'P'), strands: [model.newStrand('peptide', [...codes])] });
const fact = (facts, key) => facts.facts.find(f => f.key === key)?.value;

test('Diglycin und Angiotensin II: Formel und Massen', () => {
  const gg = peptide('GG'),
    f = chem.strandFacts(gg, gg.strands[0]);
  assert.equal(formula.formulaText(f.formula, true), 'C4H8N2O3');
  assert.ok(Math.abs(f.mono - 132.053492) < 1e-5, String(f.mono));
  const ang = peptide('DRVYIHPF'),
    a = chem.strandFacts(ang, ang.strands[0]);
  assert.equal(formula.formulaText(a.formula, true), 'C50H71N13O12');
  assert.ok(Math.abs(a.average - 1046.18) < 0.05);
});

test('Lange Kette: 10 000 Bausteine ohne Grenze der Atomzeichnung', () => {
  const long = peptide('ACDEFGHIKLMNPQRSTVWY'.repeat(500));
  const t0 = Date.now(),
    f = chem.strandFacts(long, long.strands[0]);
  assert.equal(f.length, 10000);
  assert.ok(f.formula && Date.now() - t0 < 1500, 'zu langsam: ' + (Date.now() - t0) + ' ms');
  assert.ok(svg.sequenceSvg(long).length > 10000);
});

test('Disulfidbrücke: −2 H, ε280 mit Cystin, freie Cysteine für die Ladung', () => {
  let p = peptide('CAAC');
  const s = p.strands[0];
  const before = chem.strandFacts(p, s).formula;
  p = model.addLink(p, 'disulfide', { strand: s.id, residue: s.ids[0] }, { strand: s.id, residue: s.ids[3] });
  const after = chem.strandFacts(p, p.strands[0]);
  assert.equal(after.formula.H, before.H - 2);
  assert.match(after.facts.find(x => x.key === 'eps280').value, /^125 /);
  assert.throws(
    () => model.addLink(p, 'disulfide', { strand: s.id, residue: s.ids[1] }, { strand: s.id, residue: s.ids[2] }),
    /Cystein/,
  );
});

test('Einfügen vor einem verknüpften Rest: die Brücke bleibt beim richtigen Partner', () => {
  let p = peptide('CAAC');
  const s = p.strands[0];
  p = model.addLink(p, 'disulfide', { strand: s.id, residue: s.ids[0] }, { strand: s.id, residue: s.ids[3] });
  p = model.insertCodes(p, s.id, 0, ['G', 'G']);
  const l = p.links[0];
  assert.equal(model.indexOf(p, l.a), 2);
  assert.equal(model.indexOf(p, l.b), 5);
  assert.equal(p.strands[0].codes[model.indexOf(p, l.b)], 'C');
  // Removing a bridged residue says what goes with it, then removes the bridge too.
  assert.equal(model.touched(p, s.id, 5, 5).links.length, 1);
  p = model.removeRange(p, s.id, 5, 5);
  assert.equal(p.links.length, 0);
  assert.equal(p.strands[0].codes.join(''), 'GGCAA');
});

test('Bereiche schrumpfen beim Löschen auf das, was bleibt', () => {
  let p = peptide('AAAAAAAAAA');
  const s = p.strands[0];
  p.features.push({ id: 'f', name: 'Tag', strand: s.id, from: s.ids[2], to: s.ids[6] });
  p = model.removeRange(p, s.id, 0, 3);
  assert.deepEqual(
    [
      model.indexOf(p, { strand: s.id, residue: p.features[0].from }),
      model.indexOf(p, { strand: s.id, residue: p.features[0].to }),
    ],
    [0, 2],
  );
  p = model.removeRange(p, s.id, 0, 2);
  assert.equal(p.features.length, 0);
});

test('DNA ATGC: Gegenstrang antiparallel, revers-komplementär GCAT', () => {
  const p = model.newPolymer('dna', 'D');
  p.strands = [model.newStrand('dna', [...'ATGC'])];
  assert.equal(chem.complementCodes(p.strands[0]).join(''), 'TACG');
  assert.equal(chem.reverseComplement(p.strands[0]).join(''), 'GCAT');
  const ladder = svg.ladderSvg(p);
  assert.match(ladder, /3′→5′/);
});

test('DNA und RNA: unterschiedliche Zucker, mehrdeutige Basen blockieren nur die Formel', () => {
  const dna = model.newStrand('dna', [...'AC']),
    rna = model.newStrand('rna', [...'AC']);
  const fd = chem.strandFormula(dna),
    fr = chem.strandFormula(rna);
  assert.equal(fr.O - fd.O, 2, 'RNA hat je Nukleotid ein O mehr (2′-OH)');
  const p = model.newPolymer('dna', 'D');
  p.strands = [model.newStrand('dna', [...'ACGNT'])];
  const f = chem.strandFacts(p, p.strands[0]);
  assert.equal(f.formula, undefined);
  assert.equal(f.notes[0].position.index, 3);
  assert.ok(fact(f, 'gc'), 'GC trotzdem angegeben');
});

test('Synthetisch: PE als Wiederholungseinheit C2H4, ohne Gesamtmasse bei unbekanntem n', () => {
  const p = model.newPolymer('synthetic', 'PE');
  let f = chem.syntheticFacts(p);
  assert.equal(formula.formulaText(f.unitFormula, true), 'C2H4');
  assert.equal(f.formula, undefined);
  assert.match(fact(f, 'mass-n'), /M\(n\) = 28[.,]05 · n/);
  p.synthetic.n = 3;
  f = chem.syntheticFacts(p);
  assert.equal(formula.formulaText(f.formula, true), 'C6H14');
});

test('Mn, Mw und Đ für gleiche Anzahl Ketten von 100 und 200 g/mol', () => {
  const a = chem.averages({
    basis: 'number',
    rows: [
      { M: 100, amount: 1 },
      { M: 200, amount: 1 },
    ],
    source: 'assumed',
  });
  assert.ok(Math.abs(a.Mn - 150) < 1e-9);
  assert.ok(Math.abs(a.Mw - 166.6667) < 1e-3);
  assert.ok(Math.abs(a.D - 1.1111) < 1e-3);
  // Mass basis: equal masses of 100 and 200 g/mol mean twice as many short chains.
  const m = chem.averages({
    basis: 'mass',
    rows: [
      { M: 100, amount: 1 },
      { M: 200, amount: 1 },
    ],
    source: 'assumed',
  });
  assert.ok(Math.abs(m.Mw - 150) < 1e-9 && Math.abs(m.Mn - 133.333) < 1e-3);
});

test('PET-Kondensation, PLLA mit Stereo, n aus Mn', () => {
  const p = model.newPolymer('synthetic', 'PET');
  p.synthetic = { ...model.newSynthetic('pet'), n: 2 };
  const f = chem.syntheticFacts(p);
  // H–[C10H8O4]2–OH: C20H18O9 (two units plus water, counted once).
  assert.equal(formula.formulaText(f.formula, true), 'C20H18O9');
  assert.equal(chem.nFromMn(p, 192.17 * 100 + 18.02), 100);
  const pla = model.newPolymer('synthetic', 'PLLA');
  pla.synthetic = { ...model.newSynthetic('plla'), n: 3 };
  const part = atoms.syntheticSmiles(pla);
  assert.equal(part.smiles, 'O[C@@H](C)C(=O)O[C@@H](C)C(=O)O[C@@H](C)C(=O)O');
});

test('FASTA: mehrere Einträge, Beschreibung, mehrdeutiger Typ, ungültiges Zeichen mit Position', () => {
  const r = formats.readFasta('>sp|P01|INS_A Insulin A\nGIVEQCCTSI\nCSLYQLENYCN\n>dna1 Primer\nACGTACGTAC\n>x\nAC7G\n');
  assert.equal(r.records.length, 2);
  assert.equal(r.records[0].codes, 'GIVEQCCTSICSLYQLENYCN');
  assert.equal(r.records[0].kind, 'peptide');
  assert.equal(r.records[1].kind, 'dna');
  assert.equal(r.diagnostics[0].position, 3);
  assert.equal(formats.guessKind('ACGT').ambiguous, true);
  const strands = formats.strandsFrom(r.records, 'peptide');
  assert.equal(strands.strands[0].description, 'sp|P01|INS_A Insulin A');
  const dna = formats.strandsFrom([{ codes: 'ACGRYN', description: '' }], 'dna');
  assert.equal(dna.strands[0].codes.join(''), 'ACGRYN', 'IUPAC-Mehrdeutigkeit bleibt erhalten');
  const wrong = formats.strandsFrom([{ codes: 'ACGJ', description: '' }], 'dna');
  assert.equal(wrong.diagnostics[0].position, 4);
});

test('FASTA schreiben nennt die Verluste', () => {
  let p = peptide('CAAC');
  const s = p.strands[0];
  p = model.addLink(p, 'disulfide', { strand: s.id, residue: s.ids[0] }, { strand: s.id, residue: s.ids[3] });
  p.strands[0].start = true;
  const w = formats.writeFasta(p);
  assert.match(w.text, /^>A\nCAAC\n$/);
  assert.equal(w.lost.length, 2);
});

test('HELM: zwei Ketten mit Disulfidbrücke hin und zurück; unbekannte Bausteine als Diagnose', () => {
  const helm =
    'PEPTIDE1{G.I.V.E.Q.C.C.T.S.I.C.S.L.Y.Q.L.E.N.Y.C.N}|' +
    'PEPTIDE2{F.V.N.Q.H.L.C.G.S.H.L.V.E.A.L.Y.L.V.C.G.E.R.G.F.F.Y.T.P.K.T}' +
    '$PEPTIDE1,PEPTIDE2,7:R3-7:R3|PEPTIDE1,PEPTIDE2,20:R3-19:R3|PEPTIDE1,PEPTIDE1,6:R3-11:R3$$$V2.0';
  const r = formats.readHelm(helm);
  assert.deepEqual(r.diagnostics, []);
  assert.equal(r.polymer.strands.length, 2);
  assert.equal(r.polymer.links.length, 3);
  const p = { ...model.newPolymer('peptide', 'Insulin'), ...r.polymer };
  assert.equal(formats.writeHelm(p).text, helm);
  // Human insulin C257H383N65O77S6 (PubChem CID 16129672).
  assert.equal(formula.formulaText(chem.polymerFormula(p), true), 'C257H383N65O77S6');
  assert.match(formats.readHelm('PEPTIDE1{A.[Nle].C}$$$$V2.0').diagnostics[0].text, /Nle/);
  assert.match(
    formats.readHelm('PEPTIDE1{A.C}$PEPTIDE1,PEPTIDE1,1:R2-2:R1$$$V2.0').diagnostics[0].text,
    /nicht unterstützt/,
  );
  const rna = formats.readHelm('RNA1{P.R(A)P.R(C)P.R(G)}$$$$V2.0');
  assert.equal(rna.polymer.strands[0].kind, 'rna');
  assert.equal(rna.polymer.strands[0].start, true);
});

test('Gespeichertes Polymer wird geprüft und repariert', () => {
  const p = peptide('ACD');
  const back = model.normalizePolymer(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(back.strands[0].codes, ['A', 'C', 'D']);
  assert.throws(
    () => model.normalizePolymer({ ...p, strands: [{ ...p.strands[0], codes: ['A', 'Z', 'D'] }] }),
    /Position 2/,
  );
  assert.throws(() => model.normalizePolymer({ ...p, model: 2 }), /Modellversion/);
  const dangling = {
    ...p,
    links: [{ id: 'x', type: 'disulfide', a: { strand: 'nope', residue: 1 }, b: { strand: 'nope', residue: 2 } }],
  };
  assert.equal(model.normalizePolymer(dangling).links.length, 0);
});

test('Atomansicht: Abschnitte mit den Grenzen des Sequenz-Werkzeugs', () => {
  const s = model.newStrand('peptide', [...'ACDEFGHIK']);
  s.start = true;
  const part = atoms.strandPartSmiles(s, 0, 1, 'P');
  assert.match(part.smiles, /^CC\(=O\)N/);
  assert.match(atoms.strandPartSmiles(model.newStrand('peptide', [...'A'.repeat(61)]), 0, 60, 'P').problem, /60/);
  assert.match(atoms.strandPartSmiles(model.newStrand('dna', [...'ACN']), 0, 2, 'D').problem, /N/);
});

test('RNA-Sekundärstruktur: Punkt-Klammer prüfen, zusammenfassen, beim Bearbeiten mitführen', () => {
  const st = load('structure.ts');
  const p = model.newPolymer('rna', 'Haarnadel', true);
  const s = p.strands[0];
  assert.equal(s.structure, '((((((......))))))');
  const t = st.pairTable(s.structure);
  assert.equal(t.pairs[0], 17);
  const sum = st.summarize(s, t.pairs);
  assert.deepEqual([sum.pairs, sum.stems, sum.hairpins, sum.odd.length], [6, 1, 1, 0]);
  assert.match(st.pairTable('((.)').problem, /Position 1/);
  assert.match(st.pairTable('(.))').problem, /Position 4/);
  // Inserting adds unpaired bases; removing a paired base frees its partner.
  let q = model.insertCodes(p, s.id, 9, ['A', 'A']);
  assert.equal(q.strands[0].structure, '((((((........))))))');
  q = model.removeRange(q, s.id, 0, 0);
  assert.equal(q.strands[0].structure, '(((((........))))).');
  // Every base gets a place in the drawing, the stem one step apart.
  const l = st.layoutStructure(s.structure);
  assert.equal(l.points.filter(Boolean).length, 18);
  const d = Math.hypot(l.points[0][0] - l.points[1][0], l.points[0][1] - l.points[1][1]);
  assert.ok(Math.abs(d - 1) < 1e-9);
  assert.match(svg.structureSvg(p), /6 Basenpaare/);
  // A pseudoknot is kept and drawn as an extra line.
  assert.equal(st.layoutStructure('((..[[..))..]]').extra.length, 2);
  // Vienna format in and out; a structure of the wrong length is not taken.
  const vienna = formats.writeVienna(p).text;
  const back = formats.readFasta(vienna);
  assert.equal(back.records[0].structure, s.structure);
  assert.equal(formats.strandsFrom(back.records, 'rna').strands[0].structure, s.structure);
  assert.equal(formats.readFasta('>x\nACGU\n((..)) (-1.20)\n').records[0].structure, undefined);
  assert.equal(model.normalizePolymer({ ...p, strands: [{ ...s, structure: '((' }] }).strands[0].structure, undefined);
});

test('Strukturdateien (PDB, mmCIF): Ketten aus beobachteten Resten, Lücken, Methode, Liganden', () => {
  const coords = load('coordinates.ts');
  const dir = path.join(root, 'tests', 'fixtures', 'polymer');
  for (const file of ['test-structure.pdb', 'test-structure.cif']) {
    const r = coords.readCoordinates(fs.readFileSync(path.join(dir, file), 'utf8'), file);
    assert.equal(r.format, file.endsWith('.cif') ? 'cif' : 'pdb', file);
    assert.equal(r.id, '1TST', file);
    assert.equal(r.resolution, 1.8, file);
    assert.match(r.method, /X-RAY/, file);
    assert.deepEqual(
      r.chains.map(c => [c.chain, c.kind, c.codes.join('')]),
      [
        // Residues 1–10 and 15–24 of MKTAYIAKQR QISF VKSHFSRQLE (11–14 not observed).
        ['A', 'peptide', 'MKTAYIAKQR' + 'VKSHFSRQLE'],
        ['B', 'dna', 'ACGTAC'],
      ],
      file,
    );
    assert.deepEqual(r.chains[0].gaps, [['10', '15']], file);
    assert.deepEqual(r.ligands, ['HEM'], file + ': Wasser ist kein Ligand');
  }
  assert.match(coords.readCoordinates('HEADER nothing\nEND\n', 'x.pdb').problem, /keine Atomkoordinaten/);
});

test('Aus dem Handtest: Tm nur für Oligos, Summe eines Komplexes, lesbare Titel, UniProt-Bereiche und Brücken', () => {
  const coords = load('coordinates.ts'),
    online = load('online.ts');
  const long = model.newPolymer('dna', 'Operon');
  long.strands = [model.newStrand('dna', [...'ACGT'.repeat(30)])];
  const f = chem.strandFacts(long, long.strands[0]);
  assert.equal(fact(f, 'tm'), undefined);
  assert.match(f.notes.map(n => n.text).join(' '), /bis 100 Basen/);
  // Two chains joined by a bridge: 2 H less than both chains apart.
  const p = peptide('AC');
  p.strands.push(model.newStrand('peptide', [...'CG'], 'B'));
  const linked = model.addLink(
    p,
    'disulfide',
    { strand: p.strands[0].id, residue: p.strands[0].ids[1] },
    { strand: p.strands[1].id, residue: p.strands[1].ids[0] },
  );
  const all = chem.complexFacts(linked);
  const h = formula.parseFormula(all[0].value.replace(/[₀-₉]/g, d => '₀₁₂₃₄₅₆₇₈₉'.indexOf(d)));
  const apart = ['AC', 'CG'].map(c => chem.strandFormula(model.newStrand('peptide', [...c])).H).reduce((a, b) => a + b);
  assert.equal(h.H, apart - 2);
  assert.equal(chem.complexFacts(peptide('AC')), undefined);
  assert.equal(
    coords.niceTitle('THE CRYSTAL STRUCTURE OF HUMAN DEOXYHAEMOGLOBIN'),
    'The crystal structure of human deoxyhaemoglobin',
  );
  assert.equal(coords.niceTitle('Crystal structure of GFP'), 'Crystal structure of GFP');
  assert.ok(coords.documentName('4HHB', 'X'.repeat(200), 'f').length <= 72);
  // UniProt: regions become marked regions, disulfide bonds bridges between the right cysteines.
  const u = online.fromUniprot({
    id: 'P00000',
    title: 'Test',
    sequence: 'MACDCAAAC',
    reviewed: true,
    url: 'https://www.uniprot.org/uniprotkb/P00000',
    license: 'CC BY 4.0 (UniProt)',
    features: [
      { type: 'Signal', start: 1, end: 2, description: '' },
      { type: 'Disulfide bond', start: 3, end: 9, description: '' },
      { type: 'Helix', start: 3, end: 5, description: '' },
    ],
  });
  assert.deepEqual(
    u.features.map(x => x.name),
    ['Signalpeptid'],
  );
  assert.equal(u.links.length, 1);
  assert.deepEqual([model.indexOf(u, u.links[0].a), model.indexOf(u, u.links[0].b)], [2, 8]);
  assert.equal(u.origin.source, 'uniprot');
});
