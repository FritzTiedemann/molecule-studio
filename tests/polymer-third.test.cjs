'use strict';
// The polymer editor after the user's third test (29.11.2026): one model of an NMR ensemble per tab (the ensemble had
// been drawn on top of each other), each model compared with another, a structure mapped again after the sequence was
// edited, the tab names of models, and the lock of entries opened from a database.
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
  s3 = load('structure3d.ts'),
  online = load('online.ts');

// A small ensemble: a five-residue chain as Cα atoms, model 2 shifted and its last residue moved by 3 Å.
const CA = [
  [0, 0, 0],
  [3.8, 0, 0],
  [7.6, 0.5, 0],
  [11.4, 0, 0.5],
  [15.2, 0.4, 0],
];
const NAMES = ['ALA', 'GLY', 'LYS', 'LEU', 'SER'];
const atom = (n, i, [x, y, z]) =>
  'ATOM  ' +
  String(n).padStart(5) +
  '  CA  ' +
  NAMES[i] +
  ' A' +
  String(i + 1).padStart(4) +
  '    ' +
  [x, y, z].map(v => v.toFixed(3).padStart(8)).join('') +
  '  1.00  0.00           C';
function ensemble() {
  const lines = ['HEADER    TEST                                    29-NOV-26   9XYZ', 'EXPDTA    SOLUTION NMR'];
  for (const m of [1, 2, 3]) {
    lines.push('MODEL     ' + String(m).padStart(4));
    CA.forEach((p, i) => {
      const q = p.map((v, k) => v + (m - 1) * 10 * (k === 0 ? 1 : 0));
      if (m === 2 && i === 4) q[1] += 3;
      lines.push(atom(i + 1, i, q));
    });
    lines.push('ENDMDL');
  }
  lines.push('END');
  return lines.join('\n');
}
function ensembleCif() {
  const rows = [];
  for (const m of [1, 2])
    CA.forEach((p, i) =>
      rows.push(
        `ATOM ${rows.length + 1} C CA . ${NAMES[i]} A 1 ${i + 1} ? ${p.map(v => (v + m).toFixed(3)).join(' ')} 1.00 0.00 ? ${i + 1} ${NAMES[i]} A CA ${m}`,
      ),
    );
  return [
    'data_9XYZ',
    '#',
    'loop_',
    ...[
      'group_PDB',
      'id',
      'type_symbol',
      'label_atom_id',
      'label_alt_id',
      'label_comp_id',
      'label_asym_id',
      'label_entity_id',
      'label_seq_id',
      'pdbx_PDB_ins_code',
      'Cartn_x',
      'Cartn_y',
      'Cartn_z',
      'occupancy',
      'B_iso_or_equiv',
      'pdbx_formal_charge',
      'auth_seq_id',
      'auth_comp_id',
      'auth_asym_id',
      'auth_atom_id',
      'pdbx_PDB_model_num',
    ].map(c => '_atom_site.' + c),
    ...rows,
    '#',
  ].join('\n');
}

test('NMR-Ensemble: Modelle erkannt, je Tab genau ein Modell (PDB und mmCIF)', () => {
  const pdb = ensemble();
  assert.deepEqual(s3.modelsOf(pdb), [1, 2, 3]);
  const two = s3.oneModel(pdb, 2);
  assert.equal(two.model, 2);
  assert.equal(two.text.split('\n').filter(l => l.startsWith('ATOM')).length, 5);
  assert.match(two.text, /^EXPDTA/m, 'Kopfzeilen bleiben');
  assert.equal(s3.oneModel(pdb).model, 1, 'ohne Angabe: das erste Modell');
  assert.equal(s3.oneModel(pdb, 99).model, 1, 'unbekannte Nummer: das erste Modell');
  const cif = ensembleCif();
  assert.deepEqual(s3.modelsOf(cif), [1, 2]);
  const c2 = s3.oneModel(cif, 2).text;
  assert.equal(c2.split('\n').filter(l => l.startsWith('ATOM')).length, 5);
  assert.equal(s3.residuesOf(c2, 'A')[0].at[0], 2, 'Koordinaten von Modell 2');
  // A file with one model stays exactly as it is.
  const single = s3.oneModel(pdb, 1).text;
  assert.equal(s3.oneModel(single).text, single);
});

test('Modelle untereinander verglichen: gleiche Form RMSD 0, ein verschobener Rest erhöht ihn', () => {
  const pdb = ensemble();
  const by = s3.residuesByModel(pdb, 'A');
  assert.deepEqual([...by.keys()], [1, 2, 3]);
  const ref = by.get(1);
  const same = s3.compare(ref, by.get(3));
  assert.ok(same.rmsd < 1e-6, 'Modell 3 ist nur verschoben: RMSD ' + same.rmsd);
  const moved = s3.compare(ref, by.get(2));
  assert.ok(moved.rmsd > 0.5 && moved.rmsd < 3, 'Modell 2: RMSD ' + moved.rmsd);
});

test('Tab-Namen: weitere Modelle heißen „PDB … · Modell n“', () => {
  const c = { key: 'k', attachment: 'h', name: '1JH4.cif', format: 'cif', source: 'rcsb', id: '1JH4', chains: [] };
  assert.equal(model.structureLabel(c), 'PDB 1JH4');
  assert.equal(model.structureLabel({ ...c, model: 1 }), 'PDB 1JH4');
  assert.match(model.structureLabel({ ...c, model: 7 }), /^PDB 1JH4 · (Modell|model) 7$/);
});

test('Struktur als Tab: Modell gemerkt; nach einer Sequenzänderung neu zugeordnet (Schlüssel und Name bleiben)', async () => {
  const pdb = ensemble();
  const p = model.newPolymer('peptide', 'Test');
  p.strands = [model.newStrand('peptide', [...'AGKLS'], 'A')];
  const made = await online.structureForStrand(p, p.strands[0].id, { text: pdb, source: 'rcsb', id: '9XYZ', model: 3 });
  const c = made.polymer.structures[0];
  assert.equal(c.model, 3);
  assert.equal(c.identity, 1);
  // The sequence edited: one residue more in the middle – the structure no longer fits.
  const edited = model.insertCodes(made.polymer, p.strands[0].id, 2, ['W']);
  const s = edited.strands[0];
  assert.notEqual(s.codes.join(''), c.chains[0].codes, 'veraltet');
  const r = await online.refreshedStructure(edited, { ...c, label: 'Mein Name' }, pdb);
  assert.equal(r.structure.key, c.key);
  assert.equal(r.structure.label, 'Mein Name');
  assert.equal(r.structure.model, 3);
  assert.equal(r.structure.chains[0].codes, s.codes.join(''), 'passt wieder zur Sequenz');
  assert.equal(r.structure.chains[0].numbers.filter(Boolean).length, 5, 'fünf Reste zugeordnet, W ohne Partner');
  assert.ok(r.structure.identity < 1);
  assert.equal(r.structure.exported, c.exported, 'gleiche Datei: Exportstand bleibt');
});

test('Aus Datenbanken geöffnet: Sequenz zunächst gesperrt', async () => {
  const p = online.fromUniprot({
    id: 'P0CG48',
    title: 'Ubiquitin',
    sequence: 'MQIFVKTLTG',
    features: [],
    url: 'https://www.uniprot.org/uniprotkb/P0CG48',
    license: 'CC BY 4.0',
  });
  assert.equal(p.locked, true);
  const n = online.fromNucleic({ id: 'X1', source: 'ena', sequence: 'ACGT', url: 'u', license: 'l' }, 'dna');
  assert.equal(n.locked, true);
  // PDB entries come as mmCIF.
  const c = await online.fromCoordinates({ id: '9XYZ', source: 'pdb', text: ensembleCif() });
  assert.equal(c.polymer.locked, true);
});

test('DNA und RNA (29.11.2026): das 3′-Phosphat erscheint im Atommodell, gebunden an das letzte O3′', () => {
  const nucleic = load('nucleic-atoms.ts');
  const xyz = l => [30, 38, 46].map(k => Number(l.slice(k, k + 8)));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const kind of ['dna', 'rna']) {
    const s = model.newStrand(kind, [...(kind === 'dna' ? 'ACGTAC' : 'ACGUAC')]);
    const plain = nucleic.nucleicModel(s),
      phos = nucleic.nucleicModel({ ...s, end: true });
    assert.equal(plain.end3, undefined);
    assert.ok(phos.end3, kind + ': Ort des 3′-Phosphats');
    assert.equal(phos.atoms - plain.atoms, 4, kind + ': P und drei O dazu');
    const lines = phos.pdb.split('\n');
    const p = lines.find(l => l.slice(12, 16).trim() === 'P3T');
    const o3 = lines.filter(l => l.slice(12, 16).trim() === "O3'" && l[21] === 'A').pop();
    const d = dist(xyz(p), xyz(o3));
    assert.ok(d > 1.45 && d < 1.75, kind + ': O3′–P ' + d);
    // In a ring there are no ends.
    if (kind === 'dna') {
      const ring = model.newStrand('dna', [...'ACGT'.repeat(10)]);
      assert.equal(nucleic.nucleicModel({ ...ring, circular: true, end: true }).end3, undefined);
    }
  }
});
