// Every atom (without hydrogens) of an idealised DNA double helix (B form) or RNA strand (A form), as PDB text for the
// 3D view: each base in its standard reference frame (Olson et al. 2001), one helical step per base pair, the backbone
// of each nucleotide from a template fitted so the chain closes (nucleic-template.ts, made by
// scripts/nucleic-template.py). A teaching model – straight, without the bends and breathing of a real molecule.
// Also the coarse points of the schematic helix (phosphates and base pairs), taken from the same templates, so the
// schematic and the atom model agree.
import { A_BACKBONE, A_FORM, B_BACKBONE, B_FORM, BASE_ATOMS, type Xyz } from './nucleic-template';
import { complementCodes } from './chemistry';
import type { Strand } from './model';

export const MAX_ATOM_PAIRS = 400;
/** A circular DNA is bent into a ring from this many base pairs on; a smaller ring would crowd its inner side. */
export const MIN_RING_PAIRS = 40;
type Form = { twist: number; rise: number; dx: number; incl: number };
type Frame = { R: number[][]; o: Xyz };

const mul = (R: number[][], v: Xyz): Xyz => [
  R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
  R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
  R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
];
/** Base pair k's frame: a turn about the helix axis (z), the form's inclination and displacement. */
function frame(f: Form, k: number): Frame {
  const a = ((f.twist * k) / 180) * Math.PI,
    i = (f.incl / 180) * Math.PI;
  const Rz = [
    [Math.cos(a), -Math.sin(a), 0],
    [Math.sin(a), Math.cos(a), 0],
    [0, 0, 1],
  ];
  const Rx = [
    [1, 0, 0],
    [0, Math.cos(i), -Math.sin(i)],
    [0, Math.sin(i), Math.cos(i)],
  ];
  const R = Rz.map(row => [0, 1, 2].map(c => row[0] * Rx[0][c] + row[1] * Rx[1][c] + row[2] * Rx[2][c]));
  const d = mul(Rz, [f.dx, 0, 0]);
  return { R, o: [d[0], d[1], d[2] + f.rise * k] };
}
/** The helix axis upright on the screen (3Dmol looks along z with y up): a proper rotation, so the helix stays
 * right-handed (the 5.8 test builds swapped two axes, which mirrored the helix into a left-handed one). */
export const upright = (p: Xyz): Xyz => [p[0], p[2], -p[1]];
/** A point of the helix on screen; ring > 0: the straight axis laid on a circle of that radius in the x–z plane,
 * each point keeping its distance from the axis (an idealised relaxed ring, no supercoiling). */
const place = (fr: Frame, v: Xyz, flip: boolean, ring = 0): Xyz => {
  const w: Xyz = flip ? [v[0], -v[1], -v[2]] : v;
  const r = mul(fr.R, w);
  const q: Xyz = [r[0] + fr.o[0], r[1] + fr.o[1], r[2] + fr.o[2]];
  if (!ring) return upright(q);
  const a = q[2] / ring;
  return upright([(ring + q[0]) * Math.cos(a) - ring, q[1], (ring + q[0]) * Math.sin(a)]);
};
const RESNAME: Record<string, string> = { A: 'A', C: 'C', G: 'G', T: 'T', U: 'U' };

export type NucleicModel = {
  pdb: string;
  atoms: number;
  pairs: number;
  paired: boolean;
  form: 'B' | 'A';
  /** Bent into a ring (a circular DNA of at least MIN_RING_PAIRS base pairs, all of them shown). */
  ring: boolean;
  /** Schematic points (upright): phosphates of each strand, the C1′ atoms and the pair centres. */
  p1: Xyz[];
  p2: Xyz[];
  c1: Xyz[];
  c2: Xyz[];
  centre: Xyz[];
  /** The ends as the strand has them (user's test of 29.11.2026: the 3′ end changed nothing in 3D): a 5′ phosphate,
   * and a 3′ phosphate with the place of its phosphorus (none in a ring, or when only part of the chain is shown). */
  start5: boolean;
  end3?: Xyz;
};

/** DNA: the double helix (the second strand the complement); RNA: the single strand as an A-form helix. A circular
 * DNA (since the user's test of 28.11.2026: “circular” changed nothing in 3D) is bent into a ring. */
export function nucleicModel(s: Strand, max = MAX_ATOM_PAIRS): NucleicModel {
  const dna = s.kind === 'dna',
    form = dna ? B_FORM : A_FORM,
    backbone = dna ? B_BACKBONE : A_BACKBONE,
    n = Math.min(s.codes.length, max),
    partner = dna ? complementCodes(s) : [];
  const ring = dna && !!s.circular && n === s.codes.length && n >= MIN_RING_PAIRS,
    R = ring ? (n * form.rise) / (2 * Math.PI) : 0;
  const lines: string[] = [];
  let serial = 0;
  const atom = (name: string, res: string, chain: string, seq: number, p: Xyz) => {
    serial++;
    const element = name.replace(/[^A-Z]/g, '')[0] || 'C';
    const field = name.length < 4 ? ' ' + name.padEnd(3) : name;
    const resName = (dna ? 'D' + res : res).padStart(3);
    lines.push(
      'ATOM  ' +
        String(serial).padStart(5) +
        ' ' +
        field +
        ' ' +
        resName +
        ' ' +
        chain +
        String(seq).padStart(4) +
        '    ' +
        p.map(x => x.toFixed(3).padStart(8)).join('') +
        '  1.00  0.00          ' +
        element.padStart(2),
    );
  };
  const p1: Xyz[] = [],
    p2: Xyz[] = [],
    c1: Xyz[] = [],
    c2: Xyz[] = [],
    centre: Xyz[] = [];
  const residue = (k: number, code: string, chain: string, flip: boolean, withP: boolean) => {
    const fr = frame(form, k);
    const res = RESNAME[code];
    for (const [name, v] of Object.entries(backbone)) {
      if (!withP && (name === 'P' || name === 'OP1' || name === 'OP2')) continue;
      atom(name, res || 'N', chain, k + 1, place(fr, v as Xyz, flip, R));
    }
    // An ambiguous base (N, R …) has no atoms of its own: only its backbone is drawn.
    if (res)
      for (const [name, x, y, z] of BASE_ATOMS[code]) atom(name, res, chain, k + 1, place(fr, [x, y, z], flip, R));
  };
  for (let k = 0; k < n; k++) {
    // In a ring every nucleotide has its phosphate (the bond across the joint).
    residue(k, s.codes[k], 'A', false, k > 0 || !!s.start || ring);
    const fr = frame(form, k);
    p1.push(place(fr, backbone.P as Xyz, false, R));
    c1.push(place(fr, backbone["C1'"] as Xyz, false, R));
    if (dna) {
      p2.push(place(fr, backbone.P as Xyz, true, R));
      c2.push(place(fr, backbone["C1'"] as Xyz, true, R));
    }
    centre.push(place(fr, [0, 0, 0], false, R));
  }
  // A 3′ phosphate: on the O3′ of the last nucleotide, where the next nucleotide's phosphate would be, its third
  // oxygen where that nucleotide's O5′ would be.
  let end3: Xyz | undefined;
  if (s.end && !ring && n === s.codes.length && n > 0) {
    const fr = frame(form, n),
      res = RESNAME[s.codes[n - 1]] || 'N';
    for (const [name, v] of [
      ['P3T', backbone.P],
      ['O1T', backbone.OP1],
      ['O2T', backbone.OP2],
      ['O3T', backbone["O5'"]],
    ] as [string, Xyz][])
      atom(name, res, 'A', n, place(fr, v, false, R));
    end3 = place(fr, backbone.P as Xyz, false, R);
  }
  if (dna) {
    lines.push('TER');
    // The second strand runs the other way: its 5′ end pairs with the last base of the first.
    for (let k = n - 1; k >= 0; k--) residue(k, partner[k], 'B', true, k < n - 1 || ring);
  }
  lines.push('END');
  return {
    pdb: lines.join('\n'),
    atoms: serial,
    pairs: n,
    paired: dna,
    form: dna ? 'B' : 'A',
    ring,
    start5: !!s.start || ring,
    end3,
    p1,
    p2,
    c1,
    c2,
    centre,
  };
}
