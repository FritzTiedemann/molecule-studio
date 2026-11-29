// Analyses of a chain for the polymer editor's “Analyse” view (user's test 28.11.2026: “hardly any analysis tools”).
// Proteins: hydropathy along the chain (Kyte–Doolittle), net charge against pH, composition, GRAVY, aliphatic index,
// aromaticity. DNA and RNA: GC content along the chain, open reading frames in all frames, and the sites of common
// restriction enzymes (DNA). Pure functions; each result names its method.
import { chargeAt, codonAmino, isoelectric } from '../../octet/src/seqtables';
import { complementCodes } from './chemistry';
import type { Strand } from './model';

// Kyte J., Doolittle R. F. (1982) J. Mol. Biol. 157, 105.
export const KYTE_DOOLITTLE: Record<string, number> = {
  I: 4.5,
  V: 4.2,
  L: 3.8,
  F: 2.8,
  C: 2.5,
  M: 1.9,
  A: 1.8,
  G: -0.4,
  T: -0.7,
  S: -0.8,
  W: -0.9,
  Y: -1.3,
  P: -1.6,
  H: -3.2,
  E: -3.5,
  Q: -3.5,
  D: -3.5,
  N: -3.5,
  K: -3.9,
  R: -4.5,
};

/** Mean hydropathy of a window centred on each residue (null where the window does not fit or holds X). */
export function hydropathy(codes: string[], window: number): (number | null)[] {
  const half = Math.floor(window / 2),
    out: (number | null)[] = Array(codes.length).fill(null);
  for (let i = half; i + half < codes.length; i++) {
    let sum = 0,
      ok = true;
    for (let k = i - half; k <= i + half; k++) {
      const v = KYTE_DOOLITTLE[codes[k]];
      if (v === undefined) {
        ok = false;
        break;
      }
      sum += v;
    }
    out[i] = ok ? sum / window : null;
  }
  return out;
}

/** Stretches of at least `min` residues whose window value stays above `limit` (candidate membrane helices for a
 * window of 19 and a limit of 1.6, after Kyte and Doolittle). */
export function hydrophobicStretches(profile: (number | null)[], limit = 1.6, min = 1): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  profile.forEach((v, i) => {
    if (v !== null && v > limit) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= min) out.push([start, i - 1]);
      start = -1;
    }
  });
  if (start >= 0 && profile.length - start >= min) out.push([start, profile.length - 1]);
  return out;
}

export function proteinIndices(s: Strand) {
  const codes = s.codes.filter(c => c in KYTE_DOOLITTLE),
    n = codes.length;
  const count = (set: string) => codes.filter(c => set.includes(c)).length;
  const share = (c: string) => (n ? (count(c) / n) * 100 : 0);
  const seq = codes.join('');
  const charge = (pH: number) => chargeAt(seq, pH, !!s.start || !!s.circular, !!s.end || !!s.circular);
  return {
    n,
    gravy: n ? codes.reduce((a, c) => a + KYTE_DOOLITTLE[c], 0) / n : 0,
    // Ikai A. (1980) J. Biochem. 88, 1895: Ala + 2.9 Val + 3.9 (Ile + Leu), in mole percent.
    aliphatic: share('A') + 2.9 * share('V') + 3.9 * (share('I') + share('L')),
    aromatic: n ? count('FWY') / n : 0,
    acidic: count('DE'),
    basic: count('KR'),
    charge7: n ? charge(7) : 0,
    pI: n ? isoelectric(charge) : 0,
    charge,
  };
}

/** The share of G and C in a window round each position (DNA, RNA). */
export function gcProfile(codes: string[], window: number): number[] {
  const n = codes.length,
    w = Math.max(1, Math.min(window, n)),
    gc = codes.map(c => (c === 'G' || c === 'C' || c === 'S' ? 1 : 0)),
    out: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += gc[i];
    if (i >= w) sum -= gc[i - w];
    if (i >= w - 1) out.push(sum / w);
  }
  return out;
}

export type Orf = { frame: number; strand: '+' | '-'; from: number; to: number; aminoAcids: number; protein: string };
/** Open reading frames from ATG (AUG) to a stop codon, at least `minAmino` amino acids long, in the three frames of
 * the chain and (DNA) the three of its complement. Positions are of the chain as written (0-based, inclusive). */
export function openReadingFrames(s: Strand, minAmino = 30): Orf[] {
  const out: Orf[] = [];
  const scan = (codes: string[], strand: '+' | '-') => {
    const seq = codes.join('').replace(/U/g, 'T');
    for (let frame = 0; frame < 3; frame++) {
      let start = -1;
      for (let i = frame; i + 3 <= seq.length; i += 3) {
        const codon = seq.slice(i, i + 3),
          aa = /^[ACGT]{3}$/.test(codon) ? codonAmino(codon) : 'X';
        if (start < 0 && codon === 'ATG') start = i;
        else if (start >= 0 && aa === '*') {
          const length = (i - start) / 3;
          if (length >= minAmino) {
            const protein = Array.from({ length }, (_, k) => {
              const c = seq.slice(start + 3 * k, start + 3 * k + 3);
              return /^[ACGT]{3}$/.test(c) ? codonAmino(c) : 'X';
            }).join('');
            const from = start,
              to = i + 2;
            out.push(
              strand === '+'
                ? { frame: frame + 1, strand, from, to, aminoAcids: length, protein }
                : {
                    frame: frame + 1,
                    strand,
                    from: codes.length - 1 - to,
                    to: codes.length - 1 - from,
                    aminoAcids: length,
                    protein,
                  },
            );
          }
          start = -1;
        }
      }
    }
  };
  scan(s.codes, '+');
  if (s.kind === 'dna') scan([...complementCodes(s)].reverse(), '-');
  return out.sort((a, b) => b.aminoAcids - a.aminoAcids);
}

// Common type II restriction enzymes (recognition site 5′→3′ and the cut after this many bases of the top strand).
// All of these sites are palindromes, so one strand finds every site.
export const ENZYMES: { name: string; site: string; cut: number }[] = [
  { name: 'EcoRI', site: 'GAATTC', cut: 1 },
  { name: 'BamHI', site: 'GGATCC', cut: 1 },
  { name: 'HindIII', site: 'AAGCTT', cut: 1 },
  { name: 'XhoI', site: 'CTCGAG', cut: 1 },
  { name: 'XbaI', site: 'TCTAGA', cut: 1 },
  { name: 'SalI', site: 'GTCGAC', cut: 1 },
  { name: 'PstI', site: 'CTGCAG', cut: 5 },
  { name: 'SmaI', site: 'CCCGGG', cut: 3 },
  { name: 'KpnI', site: 'GGTACC', cut: 5 },
  { name: 'SacI', site: 'GAGCTC', cut: 5 },
  { name: 'NcoI', site: 'CCATGG', cut: 1 },
  { name: 'NdeI', site: 'CATATG', cut: 2 },
  { name: 'SpeI', site: 'ACTAGT', cut: 1 },
  { name: 'BglII', site: 'AGATCT', cut: 1 },
  { name: 'EcoRV', site: 'GATATC', cut: 3 },
  { name: 'NheI', site: 'GCTAGC', cut: 1 },
  { name: 'ClaI', site: 'ATCGAT', cut: 2 },
  { name: 'SphI', site: 'GCATGC', cut: 5 },
  { name: 'NotI', site: 'GCGGCCGC', cut: 2 },
  { name: 'ApaI', site: 'GGGCCC', cut: 5 },
];
export type Site = { enzyme: string; site: string; at: number; cut: number };
/** Every recognition site of the enzymes above (a circular chain also across its end). */
export function restrictionSites(s: Strand): { sites: Site[]; none: string[] } {
  const seq = s.codes.join(''),
    text = s.circular ? seq + seq.slice(0, 7) : seq;
  const sites: Site[] = [],
    none: string[] = [];
  for (const e of ENZYMES) {
    let found = false;
    for (let i = text.indexOf(e.site); i >= 0 && i < seq.length; i = text.indexOf(e.site, i + 1)) {
      sites.push({ enzyme: e.name, site: e.site, at: i, cut: (i + e.cut) % Math.max(1, seq.length) });
      found = true;
    }
    if (!found) none.push(e.name);
  }
  return { sites: sites.sort((a, b) => a.at - b.at), none };
}
