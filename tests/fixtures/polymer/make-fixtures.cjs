'use strict';
// Writes the polymer editor's test structures (made-up coordinates, not a real entry): a protein chain A of an ideal
// α-helix with a gap (residues 1–10 and 15–24), a DNA strand B of six nucleotides, a haem ligand and two waters – as
// PDB and as PDBx/mmCIF. Run once: scripts\node.cmd tests\fixtures\polymer\make-fixtures.cjs
const fs = require('node:fs');
const path = require('node:path');

const protein = 'MKTAYIAKQRQISFVKSHFSRQLE'.split('');
const AA3 = { A: 'ALA', R: 'ARG', N: 'ASN', D: 'ASP', C: 'CYS', Q: 'GLN', E: 'GLU', G: 'GLY', H: 'HIS', I: 'ILE', L: 'LEU', K: 'LYS', M: 'MET', F: 'PHE', P: 'PRO', S: 'SER', T: 'THR', W: 'TRP', Y: 'TYR', V: 'VAL' };
const atoms = [];
const helix = (k, r, dz, phase) => [r * Math.cos((k * 100 * Math.PI) / 180 + phase), r * Math.sin((k * 100 * Math.PI) / 180 + phase), k * 1.5 + dz];
protein.forEach((c, k) => {
  const resi = k + 1;
  if (resi > 10 && resi < 15) return; // the gap: residues 11–14 not observed
  for (const [name, r, dz, phase, el] of [
    ['N', 1.6, -0.6, -0.4, 'N'],
    ['CA', 2.3, 0, 0, 'C'],
    ['C', 1.8, 0.7, 0.45, 'C'],
    ['O', 2.2, 1.6, 0.6, 'O'],
  ])
    atoms.push({ group: 'ATOM', name, resn: AA3[c], chain: 'A', resi, xyz: helix(k, r, dz, phase), el });
});
['DA', 'DC', 'DG', 'DT', 'DA', 'DC'].forEach((n, k) => {
  const z = 40 + k * 3.4,
    a = (k * 36 * Math.PI) / 180;
  atoms.push({ group: 'ATOM', name: 'P', resn: n, chain: 'B', resi: k + 1, xyz: [8.9 * Math.cos(a), 8.9 * Math.sin(a), z], el: 'P' });
  atoms.push({ group: 'ATOM', name: "C1'", resn: n, chain: 'B', resi: k + 1, xyz: [5.9 * Math.cos(a + 0.4), 5.9 * Math.sin(a + 0.4), z], el: 'C' });
});
atoms.push({ group: 'HETATM', name: 'FE', resn: 'HEM', chain: 'A', resi: 201, xyz: [0, 8, 10], el: 'FE' });
atoms.push({ group: 'HETATM', name: 'O', resn: 'HOH', chain: 'A', resi: 301, xyz: [5, 5, 5], el: 'O' });
atoms.push({ group: 'HETATM', name: 'O', resn: 'HOH', chain: 'A', resi: 302, xyz: [-5, 5, 5], el: 'O' });

const f = (x, w, d = 3) => x.toFixed(d).padStart(w);
const pdb = [
  'HEADER    TEST STRUCTURE                          28-NOV-26   1TST              ',
  'TITLE     MADE-UP HELIX AND DNA FOR THE POLYMER EDITOR TESTS',
  'EXPDTA    X-RAY DIFFRACTION',
  'REMARK   2 RESOLUTION.    1.80 ANGSTROMS.',
  ...atoms.map((a, i) => {
    const name = a.name.length < 4 ? ' ' + a.name.padEnd(3) : a.name;
    return (
      (a.group === 'ATOM' ? 'ATOM  ' : 'HETATM') +
      String(i + 1).padStart(5) +
      ' ' +
      name +
      ' ' +
      a.resn.padStart(3) +
      ' ' +
      a.chain +
      String(a.resi).padStart(4) +
      '    ' +
      f(a.xyz[0], 8) +
      f(a.xyz[1], 8) +
      f(a.xyz[2], 8) +
      '  1.00 20.00          ' +
      a.el.padStart(2)
    );
  }),
  'END',
].join('\n');
const cif = [
  'data_1TST',
  '_entry.id 1TST',
  "_struct.title 'Made-up helix and DNA for the polymer editor tests'",
  "_exptl.method 'X-RAY DIFFRACTION'",
  '_refine.ls_d_res_high 1.80',
  'loop_',
  ...['group_PDB', 'id', 'type_symbol', 'label_atom_id', 'label_comp_id', 'label_asym_id', 'label_seq_id', 'pdbx_PDB_ins_code', 'Cartn_x', 'Cartn_y', 'Cartn_z', 'auth_seq_id', 'auth_asym_id', 'auth_atom_id', 'pdbx_PDB_model_num'].map(
    c => '_atom_site.' + c,
  ),
  ...atoms.map((a, i) =>
    [a.group, i + 1, a.el, a.name.includes("'") ? `"${a.name}"` : a.name, a.resn, a.chain, a.group === 'ATOM' ? a.resi : '.', '?', ...a.xyz.map(x => x.toFixed(3)), a.resi, a.chain, a.name.includes("'") ? `"${a.name}"` : a.name, 1].join(' '),
  ),
  '#',
].join('\n');
fs.writeFileSync(path.join(__dirname, 'test-structure.pdb'), pdb + '\n');
fs.writeFileSync(path.join(__dirname, 'test-structure.cif'), cif + '\n');
console.log('test-structure.pdb, test-structure.cif');
