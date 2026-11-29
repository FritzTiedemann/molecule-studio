// Coordinate files of macromolecules – PDB (legacy) and PDBx/mmCIF – read for the polymer editor: the chains of the
// first model with the residues that have coordinates (author chain and residue numbers with insertion codes, as the
// file names them), the title, the experimental method and the resolution. The sequence taken from coordinates is the
// observed one: residues missing in the structure are a gap, named as such, never filled in. The drawing itself is
// left to 3Dmol.js, which reads both formats.
import { label } from '../app-language';
import type { BioKind } from './model';

export type CoordResidue = { chain: string; number: string; name: string; protein: boolean; nucleic: boolean };
export type CoordChain = {
  chain: string;
  kind: BioKind;
  codes: string[];
  numbers: string[];
  gaps: [string, string][];
  unknown: number;
};
export type CoordFile = {
  format: 'pdb' | 'cif';
  title?: string;
  method?: string;
  resolution?: number;
  id?: string;
  chains: CoordChain[];
  ligands: string[];
  atoms: number;
  models: number;
};

// Three-letter residue names: the 20 amino acids, selenomethionine as M, other modified ones as X; nucleotides.
export const AMINO3: Record<string, string> = {
  ALA: 'A',
  ARG: 'R',
  ASN: 'N',
  ASP: 'D',
  CYS: 'C',
  GLN: 'Q',
  GLU: 'E',
  GLY: 'G',
  HIS: 'H',
  ILE: 'I',
  LEU: 'L',
  LYS: 'K',
  MET: 'M',
  PHE: 'F',
  PRO: 'P',
  SER: 'S',
  THR: 'T',
  TRP: 'W',
  TYR: 'Y',
  VAL: 'V',
  MSE: 'M',
};
export const NUC: Record<string, [BioKind, string]> = {
  A: ['rna', 'A'],
  C: ['rna', 'C'],
  G: ['rna', 'G'],
  U: ['rna', 'U'],
  DA: ['dna', 'A'],
  DC: ['dna', 'C'],
  DG: ['dna', 'G'],
  DT: ['dna', 'T'],
  DU: ['dna', 'T'],
};
const WATER = new Set(['HOH', 'WAT', 'DOD', 'H2O']);

type Atom = { model: number; chain: string; resn: string; resi: string; icode: string; atom: string; hetero: boolean };

function readPdb(text: string) {
  const atoms: Atom[] = [];
  let model = 1,
    models = 0,
    title = '',
    method = '',
    resolution: number | undefined,
    id = '';
  for (const line of text.split(/\r?\n/)) {
    const rec = line.slice(0, 6);
    if (rec === 'MODEL ') {
      model = Number(line.slice(10, 14)) || models + 1;
      models++;
    } else if (rec === 'ATOM  ' || rec === 'HETATM')
      atoms.push({
        model,
        hetero: rec === 'HETATM',
        atom: line.slice(12, 16).trim(),
        resn: line.slice(17, 20).trim(),
        chain: line.slice(21, 22).trim() || '_',
        resi: line.slice(22, 26).trim(),
        icode: line.slice(26, 27).trim(),
      });
    else if (rec === 'TITLE ') title += (title ? ' ' : '') + line.slice(10).trim();
    else if (rec === 'EXPDTA') method = line.slice(10).trim();
    else if (rec === 'HEADER') id = line.slice(62, 66).trim();
    else if (/^REMARK   2 RESOLUTION\./.test(line)) {
      const r = /([\d.]+)\s+ANGSTROM/.exec(line);
      if (r) resolution = Number(r[1]);
    }
  }
  return { atoms, models: Math.max(1, models), title, method, resolution, id };
}

/** Splits an mmCIF value line into its fields (quotes keep spaces). */
export function fields(line: string): string[] {
  const out: string[] = [];
  const re = /'([^']*)'(?=\s|$)|"([^"]*)"(?=\s|$)|(\S+)/g;
  for (const m of line.matchAll(re)) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}
function readCif(text: string) {
  const lines = text.split(/\r?\n/);
  const atoms: Atom[] = [];
  const single = (key: string) => {
    const line = lines.find(l => l.startsWith(key + ' ') || l === key);
    if (!line) return undefined;
    const v = fields(line.slice(key.length))[0];
    return v && v !== '?' && v !== '.' ? v : undefined;
  };
  // The _atom_site loop: its column names, then one row per atom.
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== 'loop_' || !lines[i + 1]?.startsWith('_atom_site.')) continue;
    const cols: string[] = [];
    let k = i + 1;
    while (lines[k]?.startsWith('_atom_site.')) cols.push(lines[k++].trim().slice('_atom_site.'.length));
    const col = (name: string) => cols.indexOf(name);
    const c = {
      group: col('group_PDB'),
      atom: col('label_atom_id'),
      resn: col('label_comp_id'),
      authChain: col('auth_asym_id'),
      labelChain: col('label_asym_id'),
      authSeq: col('auth_seq_id'),
      labelSeq: col('label_seq_id'),
      icode: col('pdbx_PDB_ins_code'),
      model: col('pdbx_PDB_model_num'),
      authAtom: col('auth_atom_id'),
    };
    for (; k < lines.length; k++) {
      const line = lines[k];
      if (!line.trim() || line.startsWith('#') || line.startsWith('loop_') || line.startsWith('_')) break;
      const f = fields(line);
      const v = (j: number) => (j >= 0 && f[j] !== '?' && f[j] !== '.' ? f[j] : '');
      atoms.push({
        model: Number(v(c.model)) || 1,
        hetero: v(c.group) === 'HETATM',
        atom: v(c.authAtom) || v(c.atom),
        resn: v(c.resn),
        chain: v(c.authChain) || v(c.labelChain) || '_',
        resi: v(c.authSeq) || v(c.labelSeq),
        icode: v(c.icode),
      });
    }
    break;
  }
  const res =
    single('_refine.ls_d_res_high') ??
    single('_em_3d_reconstruction.resolution') ??
    single('_reflns.d_resolution_high');
  return {
    atoms,
    models: new Set(atoms.map(a => a.model)).size || 1,
    title: single('_struct.title') || '',
    method: single('_exptl.method') || '',
    resolution: res ? Number(res) : undefined,
    id: single('_entry.id') || '',
  };
}

/** A title in capitals (as PDB entries have them) in sentence case, and a short document name from id and title:
 * “4HHB – The crystal structure of human deoxyhaemoglobin at 1.74 …”. */
export function niceTitle(title: string): string {
  const t = title.trim();
  if (!t || /[a-z]/.test(t)) return t;
  return t.charAt(0) + t.slice(1).toLowerCase();
}
export function documentName(id: string | undefined, title: string | undefined, fallback: string): string {
  const t = niceTitle(title || '') || fallback;
  const name = (id ? id + ' – ' : '') + t;
  return name.length > 70 ? name.slice(0, 68).replace(/\s+\S*$/, '') + ' …' : name;
}

export function readCoordinates(text: string, name = ''): CoordFile | { problem: string } {
  const cif = /\.(cif|mmcif)$/i.test(name) || /^data_/m.test(text.slice(0, 2000));
  const r = cif ? readCif(text) : readPdb(text);
  if (!r.atoms.length)
    return { problem: label('In der Datei stehen keine Atomkoordinaten.', 'The file has no atom coordinates.') };
  const first = Math.min(...r.atoms.map(a => a.model));
  const atoms = r.atoms.filter(a => a.model === first);
  // Residues in file order, one per chain + number + insertion code.
  const residues = new Map<
    string,
    { chain: string; number: string; resn: string; atomNames: Set<string>; hetero: boolean }
  >();
  for (const a of atoms) {
    const key = a.chain + '|' + a.resi + a.icode;
    let r0 = residues.get(key);
    if (!r0)
      residues.set(
        key,
        (r0 = { chain: a.chain, number: a.resi + a.icode, resn: a.resn, atomNames: new Set(), hetero: a.hetero }),
      );
    r0.atomNames.add(a.atom);
  }
  const chains = new Map<string, CoordChain>(),
    ligands = new Set<string>();
  for (const r0 of residues.values()) {
    const amino =
      AMINO3[r0.resn] ?? (r0.atomNames.has('CA') && r0.atomNames.has('N') && r0.atomNames.has('C') ? 'X' : undefined);
    const nuc = NUC[r0.resn];
    if (!amino && !nuc) {
      if (!WATER.has(r0.resn)) ligands.add(r0.resn);
      continue;
    }
    const kind: BioKind = amino ? 'peptide' : nuc![0];
    let c = chains.get(r0.chain + '/' + (kind === 'peptide' ? 'p' : 'n'));
    if (!c)
      chains.set(
        r0.chain + '/' + (kind === 'peptide' ? 'p' : 'n'),
        (c = { chain: r0.chain, kind, codes: [], numbers: [], gaps: [], unknown: 0 }),
      );
    // DNA and RNA in one chain: the kind of most of its nucleotides wins (a modified base is rare).
    const code = amino ?? nuc![1];
    if (code === 'X') c.unknown++;
    const prev = c.numbers[c.numbers.length - 1];
    if (prev !== undefined && Number.parseInt(r0.number) - Number.parseInt(prev) > 1) c.gaps.push([prev, r0.number]);
    c.codes.push(kind === 'rna' && c.kind === 'dna' && code === 'U' ? 'T' : code);
    c.numbers.push(r0.number);
  }
  const list = [...chains.values()].filter(c => c.codes.length >= 2);
  if (!list.length)
    return {
      problem: label(
        'Die Datei enthält keine Protein-, DNA- oder RNA-Kette.',
        'The file contains no protein, DNA or RNA chain.',
      ),
    };
  return {
    format: cif ? 'cif' : 'pdb',
    title: r.title || undefined,
    method: r.method || undefined,
    resolution: r.resolution,
    id: r.id || undefined,
    chains: list,
    ligands: [...ligands],
    atoms: atoms.length,
    models: r.models,
  };
}
