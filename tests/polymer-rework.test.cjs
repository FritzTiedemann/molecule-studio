'use strict';
// The polymer editor after the user's test of 28.11.2026: atom models of DNA and RNA, analyses, the alignment that
// lays a found structure onto a chain, one molecule per document, own repeat units, chain pieces for 3D, base symbols.
// Reference values: B-DNA rise 3.38 Å per base pair and an O3′–P bond of about 1.6 Å; ubiquitin's GRAVY −0.489
// (ExPASy ProtParam, human ubiquitin P0CG48 1–76); EcoRI cuts G^AATTC; lysozyme-free sequences give no false sites.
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
  nucleic = load('nucleic-atoms.ts'),
  analysis = load('analysis.ts'),
  align = load('align.ts'),
  atoms = load('atoms.ts'),
  online = load('online.ts'),
  svg = load('svg.ts');
const UBIQUITIN = 'MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG';

/** Atoms of a PDB text: chain, residue, name, xyz. */
const readPdb = text =>
  text
    .split('\n')
    .filter(l => l.startsWith('ATOM'))
    .map(l => ({
      name: l.slice(12, 16).trim(),
      chain: l[21],
      resi: Number(l.slice(22, 26)),
      xyz: [30, 38, 46].map(k => Number(l.slice(k, k + 8))),
    }));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('DNA-Atommodell: geschlossene Ketten, Anstieg 3,38 Å, keine Zusammenstöße', () => {
  const s = model.newStrand('dna', [...'CGCGAATTCGCG']);
  const m = nucleic.nucleicModel(s);
  const at = readPdb(m.pdb);
  const find = (chain, resi, name) => at.find(a => a.chain === chain && a.resi === resi && a.name === name);
  for (let k = 1; k < 12; k++) {
    const d1 = dist(find('A', k, "O3'").xyz, find('A', k + 1, 'P').xyz);
    assert.ok(d1 > 1.45 && d1 < 1.75, `Strang A ${k}: O3′–P ${d1}`);
    // The second strand runs the other way: residue k+1's O3′ joins residue k's phosphate.
    const d2 = dist(find('B', k + 1, "O3'").xyz, find('B', k, 'P').xyz);
    assert.ok(d2 > 1.45 && d2 < 1.75, `Strang B ${k}: O3′–P ${d2}`);
  }
  // Base pairs one rise apart along the (upright) axis.
  const rise = Math.abs(find('A', 6, 'N1').xyz[1] - find('A', 5, 'N1').xyz[1]);
  assert.ok(Math.abs(rise - 3.38) < 0.2, 'Anstieg ' + rise);
  // Watson–Crick contact of the A·T pair 5 (A N1 … T N3 about 2.9 Å).
  assert.ok(Math.abs(dist(find('A', 5, 'N1').xyz, find('B', 5, 'N3').xyz) - 2.95) < 0.2);
  // No two atoms of residues that are not neighbours closer than 2.4 Å.
  let close = 99;
  for (let i = 0; i < at.length; i++)
    for (let j = i + 1; j < at.length; j++) {
      const a = at[i],
        b = at[j];
      if (a.chain === b.chain && Math.abs(a.resi - b.resi) <= 1) continue;
      if (a.chain !== b.chain && a.resi === b.resi) continue;
      close = Math.min(close, dist(a.xyz, b.xyz));
    }
  assert.ok(close > 2.4, 'nächster Abstand ' + close);
  assert.equal(m.pairs, 12);
  assert.ok(m.paired);
});

test('RNA-Atommodell: A-Form, Einzelstrang mit O2′, mehrdeutige Base nur mit Rückgrat', () => {
  const s = model.newStrand('rna', [...'GGCNUAGCC']);
  const m = nucleic.nucleicModel(s);
  const at = readPdb(m.pdb);
  assert.ok(!m.paired);
  assert.ok(at.every(a => a.chain === 'A'));
  assert.ok(at.some(a => a.name === "O2'"));
  // N (index 3, residue 4) has its sugar but no base atoms.
  const r4 = at.filter(a => a.resi === 4).map(a => a.name);
  assert.ok(r4.includes("C1'") && !r4.includes('N9') && !r4.includes('N1'));
  for (let k = 1; k < 9; k++) {
    const o3 = at.find(a => a.resi === k && a.name === "O3'"),
      p = at.find(a => a.resi === k + 1 && a.name === 'P');
    const d = dist(o3.xyz, p.xyz);
    assert.ok(d > 1.45 && d < 1.75, `O3′–P ${k}: ${d}`);
  }
});

test('Analysen: GRAVY von Ubiquitin, Hydropathie-Fenster, Ladung und pI', () => {
  const s = model.newStrand('peptide', [...UBIQUITIN]);
  const x = analysis.proteinIndices(s);
  assert.ok(Math.abs(x.gravy - -0.489) < 0.002, 'GRAVY ' + x.gravy);
  assert.equal(x.n, 76);
  const p = analysis.hydropathy(s.codes, 9);
  assert.equal(p[3], null);
  assert.equal(p[4], [...'MQIFVKTLT'].reduce((a, c) => a + analysis.KYTE_DOOLITTLE[c], 0) / 9);
  assert.ok(x.charge(2) > 0 && x.charge(12) < 0);
  assert.ok(Math.abs(x.charge(x.pI)) < 0.01);
  // Stretches above a limit.
  assert.deepEqual(analysis.hydrophobicStretches([null, 2, 2, 0, 3, null], 1.6), [
    [1, 2],
    [4, 4],
  ]);
});

test('DNA-Analysen: GC-Verlauf, Leseraster in beiden Strängen, EcoRI-Schnitt', () => {
  const s = model.newStrand('dna', [...'GGGAATTCAAATGAAACCCTTTGGGTAAGAATTCTTACCC']);
  assert.deepEqual(analysis.gcProfile([...'GGAA'], 2), [1, 0.5, 0]);
  const sites = analysis.restrictionSites(s);
  const eco = sites.sites.filter(x => x.enzyme === 'EcoRI');
  assert.equal(eco.length, 2);
  assert.equal(eco[0].at, 2);
  assert.equal(eco[0].cut, 3);
  assert.ok(sites.none.includes('NotI'));
  // ATG AAA CCC TTT GGG TAA: 5 amino acids, forward frame.
  const orfs = analysis.openReadingFrames(s, 5);
  const f = orfs.find(o => o.strand === '+' && o.protein === 'MKPFG');
  assert.ok(f, JSON.stringify(orfs));
  assert.equal(s.codes.slice(f.from, f.to + 1).join(''), 'ATGAAACCCTTTGGGTAA');
  // The complement holds an ORF too (reverse complement of the end: GGGTAAGAATTCTTACCC → … ATG?).
  const rc = model.newStrand('dna', [...'TTACATGCCCAAACATTT']);
  const back = analysis.openReadingFrames(rc, 3).filter(o => o.strand === '-');
  for (const o of back) assert.ok(o.from >= 0 && o.to < rc.codes.length && o.from <= o.to);
});

test('Ausrichtung: gefundene Struktur auf die eigene Kette legen', () => {
  const map = align.align('MKTAYIAK', 'MKTAYAK');
  assert.equal(map.filter(j => j < 0).length, 1);
  assert.ok(align.identity('MKTAYIAK', 'MKTAYAK', map) > 0.85);
  assert.deepEqual(align.align('ABC', 'ABC'), [0, 1, 2]);
  assert.deepEqual(align.align('', 'ABC'), []);
});

test('pLDDT von ESMFold (0–1) wird in Prozent geschrieben', () => {
  const line = 'ATOM      1  N   THR A   1      -3.935  -9.109  -5.184  1.00  0.42           N';
  const out = online.plddtToPercent(line);
  assert.equal(out.slice(60, 66).trim(), '42.00');
  assert.equal(out.length, line.length);
  const af = line.replace(' 0.42', '87.50');
  assert.equal(online.plddtToPercent(af), af);
});

test('Ein Molekül je Dokument: leere Bio-Dokumente bekommen ihre Kette, alte 3D-Ansichten werden „3d“', () => {
  const raw = { ...model.newPolymer('peptide', 'Leer'), strands: [], view: 'model3d' };
  const p = model.normalizePolymer(JSON.parse(JSON.stringify(raw)));
  assert.equal(p.strands.length, 1);
  assert.equal(p.view, '3d');
  assert.equal(model.newPolymer('dna', 'Neu').strands.length, 1);
});

test('Eigene Wiederholungseinheit: geprüft gespeichert, in Kette und Formel benutzbar', () => {
  const unit = { id: 'u-test1234', abbr: 'PMMA*', de: 'PMMA', en: 'PMMA', smiles: 'CC(C)(C(=O)OC)', formula: 'C5H8O2' };
  const raw = model.newPolymer('synthetic', 'Eigen');
  raw.synthetic.custom = [unit, { id: 'bad', smiles: 'x', formula: '?' }];
  raw.synthetic.units = [{ unit: 'u-test1234' }];
  const p = model.normalizePolymer(JSON.parse(JSON.stringify(raw)));
  assert.equal(p.synthetic.custom.length, 1);
  assert.equal(model.unitById('u-test1234').formula, 'C5H8O2');
  // (Each test bundle has its own copy of the model, so the chain pieces are tested with library units.)
  const pe = model.newPolymer('synthetic', 'PE');
  const pieces = atoms.chainParts(pe, 5);
  assert.deepEqual(pieces.parts, ['[H]', 'CC', 'CC', 'CC', 'CC', 'CC', '[H]']);
  assert.equal(pieces.note, undefined);
  // A statistical copolymer gets the same order each time.
  const co = model.newPolymer('synthetic', 'Co');
  co.synthetic.arrangement = 'statistical';
  co.synthetic.units = [
    { unit: 'pe', fraction: 0.5 },
    { unit: 'pp', fraction: 0.5 },
  ];
  assert.deepEqual(atoms.chainParts(co, 10).units, atoms.chainParts(co, 10).units);
  assert.ok(new Set(atoms.chainParts(co, 20).units).size === 2);
});

test('Basensymbole und Zoom: Paare, Spitze bei A–T, runde Kerbe bei G–C, Breite folgt dem Platz', () => {
  const p = { ...model.newPolymer('dna', 'S'), strands: [model.newStrand('dna', [...'ATGCATGCATGCATGCATGC'])] };
  const wide = svg.symbolsSvg(p, null, 2000, 1400),
    narrow = svg.symbolsSvg(p, null, 2000, 320);
  assert.equal((wide.match(/<path data-strand/g) || []).length, 40);
  assert.ok(/ A\d/.test(wide), 'G–C mit Bogen');
  const width = s => Number(/width="(\d+)"/.exec(s)[1]),
    height = s => Number(/height="(\d+)"/.exec(s)[1]);
  assert.ok(width(wide) > width(narrow) && height(narrow) > height(wide));
  assert.match(svg.zoomed(wide, 2), new RegExp(`width="${width(wide) * 2}"`));
  // RNA: one strand of pieces only.
  const r = { ...model.newPolymer('rna', 'R'), strands: [model.newStrand('rna', [...'AUGC'])] };
  assert.equal((svg.symbolsSvg(r).match(/<path data-strand/g) || []).length, 4);
});

test('pLDDT-Anteile auch aus PDB-Dateien (ESMFold)', () => {
  const ca = (n, b) =>
    `ATOM  ${String(n).padStart(5)}  CA  GLY A${String(n).padStart(4)}       0.000   0.000   0.000  1.00${b.toFixed(2).padStart(6)}           C`;
  const pdb = [ca(1, 95), ca(2, 80), ca(3, 60), ca(4, 30)].join('\n');
  assert.deepEqual(online.plddtShares(pdb), [0.25, 0.25, 0.25, 0.25]);
});

const structure3d = load('structure3d.ts');
test('Strukturvergleich: gedrehte Kopie liegt nach der Überlagerung genau auf (RMSD 0), Verschiebung wird markiert', () => {
  const A = Array.from({ length: 30 }, (_, i) => ({
    chain: 'A',
    resi: String(i + 1),
    resn: 'ALA',
    code: 'ACDEFGHIKLMNPQRSTVWY'[i % 20],
    at: [Math.cos(i * 1.75) * 2.3, Math.sin(i * 1.75) * 2.3, i * 1.5],
  }));
  // B: A turned by 40° about z and shifted; residue 10 moved by 5 Å.
  const r = (40 / 180) * Math.PI;
  const B = A.map((x, i) => ({
    ...x,
    at: [
      Math.cos(r) * x.at[0] - Math.sin(r) * x.at[1] + 7 + (i === 9 ? 5 : 0),
      Math.sin(r) * x.at[0] + Math.cos(r) * x.at[1] - 3,
      x.at[2] + 2,
    ],
  }));
  const same = structure3d.compare(
    A,
    A.map(x => ({ ...x })),
  );
  assert.ok(same.rmsd < 1e-6, 'gleiche Struktur ' + same.rmsd);
  const c = structure3d.compare(A, B, 2);
  assert.equal(c.pairs.length, 30);
  assert.ok(c.differentA.has(9) && c.differentA.size === 1, [...c.differentA].join(','));
  // Without the moved residue everything lies on top (second pass of the fit).
  const rest = c.pairs.filter(p => p.a !== 9);
  assert.ok(Math.max(...rest.map(p => p.d)) < 1e-6);
  assert.equal(c.identity, 1);
});

test('Strukturen: alte Einzelstruktur wird zum ersten Tab; Ring-DNA schließt sich', () => {
  const raw = {
    ...model.newPolymer('peptide', 'P'),
    coordinates: { attachment: 'abc', name: 'x.pdb', format: 'pdb', source: 'file', chains: [] },
  };
  const p = model.normalizePolymer(JSON.parse(JSON.stringify(raw)));
  assert.equal(p.coordinates, undefined);
  assert.equal(p.structures.length, 1);
  assert.ok(p.structures[0].key);
  assert.equal(model.activeStructure(p).attachment, 'abc');
  // A ring of 60 bp: closed (the last O3' near the first P) and bent (not straight).
  const s = { ...model.newStrand('dna', [...'ACGT'.repeat(15)]), circular: true };
  const m = nucleic.nucleicModel(s);
  assert.ok(m.ring);
  const at = m.pdb.split('\n').filter(l => l.startsWith('ATOM'));
  const xyz = l => [30, 38, 46].map(k => Number(l.slice(k, k + 8)));
  const find = (res, name) =>
    xyz(at.find(l => l[21] === 'A' && Number(l.slice(22, 26)) === res && l.slice(12, 16).trim() === name));
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(d(find(60, "O3'"), find(1, 'P')) < 3, 'Ringschluss ' + d(find(60, "O3'"), find(1, 'P')));
  assert.ok(
    !nucleic.nucleicModel({ ...s, codes: s.codes.slice(0, 20), ids: s.ids.slice(0, 20) }).ring,
    'zu kleiner Ring bleibt gestreckt',
  );
});

test('Zyklisches Peptid: keine Endladungen, Ring löscht die Enden', () => {
  const chem = load('chemistry.ts');
  const lin = { ...model.newPolymer('peptide', 'P'), strands: [model.newStrand('peptide', [...'GGGG'])] };
  const cyc = model.normalizePolymer(
    JSON.parse(JSON.stringify({ ...lin, strands: [{ ...lin.strands[0], circular: true, start: true }] })),
  );
  assert.equal(cyc.strands[0].start, false);
  const charge = p => chem.strandFacts(p, p.strands[0]).facts.find(f => f.key === 'charge7')?.value;
  // Four glycines in a ring: no ionisable group left at all.
  assert.equal(charge(cyc), '±0,0');
  // At pH 2 the open chain carries its protonated N-terminus (+1); the ring has none.
  assert.ok(Math.abs(analysis.proteinIndices(cyc.strands[0]).charge(2)) < 0.01);
  assert.ok(analysis.proteinIndices(lin.strands[0]).charge(2) > 0.9);
});
