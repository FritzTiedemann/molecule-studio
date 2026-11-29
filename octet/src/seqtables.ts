// Studio: the tables and formulas behind the Sequence tool's facts (seqfacts.ts) and the polymer editor
// (src/polymer/), in one place and without imports, so the program's own code can use them too (Molecule Studio,
// 28.11.2026; not in Octet). Sources: average atomic masses IUPAC 2021 (conventional), monoisotopic masses of ¹H ¹²C
// ¹⁴N ¹⁶O ³¹P ³²S; pKa values of EMBOSS iep; ε280 after Pace et al., Protein Sci. 4 (1995) 2411; Tm as OligoCalc's
// basic formula (Wallace rule below 14 bases).

export type Element = "C" | "H" | "N" | "O" | "S" | "P";
export type Formula = Partial<Record<Element, number>>;
export const ORDER: Element[] = ["C", "H", "N", "O", "P", "S"];
export const AVERAGE: Record<Element, number> = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, P: 30.974, S: 32.06 };
export const MONO: Record<Element, number> = { C: 12, H: 1.00782503207, N: 14.0030740048, O: 15.99491461956, P: 30.97376163, S: 31.97207100 };
export const f = (text: string): Formula => {
  const out: Formula = {};
  for (const [, el, n] of text.matchAll(/([A-Z])(-?\d*)/g)) out[el as Element] = (out[el as Element] ?? 0) + Number(n || 1);
  return out;
};
// Each amino acid as a residue in a chain (the free amino acid less H2O).
export const RESIDUE: Record<string, Formula> = Object.fromEntries(Object.entries({
  A: "C3H5NO", R: "C6H12N4O", N: "C4H6N2O2", D: "C4H5NO3", C: "C3H5NOS", E: "C5H7NO3", Q: "C5H8N2O2", G: "C2H3NO",
  H: "C6H7N3O", I: "C6H11NO", L: "C6H11NO", K: "C6H12N2O", M: "C5H9NOS", F: "C9H9NO", P: "C5H7NO", S: "C3H5NO2",
  T: "C4H7NO2", W: "C11H10N2O", Y: "C9H9NO2", V: "C5H9NO",
}).map(([k, v]) => [k, f(v)]));
// The nucleosides (ribo- and 2'-deoxyribo-), joined 3'-O to 5'-O through phosphodiester bridges.
export const NUCLEOSIDE: Record<"rna" | "dna", Record<string, Formula>> = {
  rna: { A: f("C10H13N5O4"), G: f("C10H13N5O5"), C: f("C9H13N3O5"), U: f("C9H12N2O6") },
  dna: { A: f("C10H13N5O3"), G: f("C10H13N5O4"), C: f("C9H13N3O4"), T: f("C10H14N2O5") },
};
export const add = (a: Formula, b: Formula, times = 1): Formula => {
  const out = { ...a };
  for (const el of ORDER) if (b[el]) out[el] = (out[el] ?? 0) + b[el]! * times;
  return out;
};
export const massOf = (m: Formula, table: Record<Element, number>) => ORDER.reduce((sum, el) => sum + (m[el] ?? 0) * table[el], 0);

// Net charge of a peptide at a pH (Henderson–Hasselbalch, EMBOSS pKa). An N-acetyl (acetyl) or C-amide (amide) end
// carries none.
export const PKA = { nterm: 8.6, cterm: 3.6, K: 10.8, R: 12.5, H: 6.5, D: 3.9, E: 4.1, C: 8.5, Y: 10.1 };
export function chargeAt(codes: string, pH: number, acetyl = false, amide = false, cysteines?: number): number {
  const count = (c: string) => [...codes].filter((x) => x === c).length;
  const plus = (pKa: number) => 1 / (1 + 10 ** (pH - pKa)), minus = (pKa: number) => -1 / (1 + 10 ** (pKa - pH));
  let q = (acetyl ? 0 : plus(PKA.nterm)) + (amide ? 0 : minus(PKA.cterm));
  for (const c of ["K", "R", "H"] as const) q += count(c) * plus(PKA[c]);
  for (const c of ["D", "E", "Y"] as const) q += count(c) * minus(PKA[c]);
  // Cysteines in a disulfide bridge have no thiol left to lose a proton (cysteines: the free ones).
  q += (cysteines ?? count("C")) * minus(PKA.C);
  return q;
}
// The pH at which the net charge is zero, by halving the interval 0–14.
export function isoelectric(charge: (pH: number) => number): number {
  let lo = 0, hi = 14;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (charge(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// ε280 in M⁻¹ cm⁻¹ (Pace 1995): Trp 5500, Tyr 1490, each cystine (disulfide bridge) 125.
export const EPSILON = { W: 5500, Y: 1490, cystine: 125 };
export const epsilon280 = (codes: string, cystines = 0) =>
  [...codes].reduce((e, c) => e + (c === "W" ? EPSILON.W : c === "Y" ? EPSILON.Y : 0), 0) + cystines * EPSILON.cystine;
export const gcFraction = (codes: string) => [...codes].filter((c) => c === "G" || c === "C").length / codes.length;
// Melting temperature of a DNA oligonucleotide (OligoCalc basic): Wallace rule below 14 bases.
export function meltingBasic(codes: string): number {
  const gc = [...codes].filter((c) => c === "G" || c === "C").length, n = codes.length;
  return n < 14 ? 2 * (n - gc) + 4 * gc : 64.9 + (41 * (gc - 16.4)) / n;
}
// The standard genetic code, codons in the order TCAG × TCAG × TCAG; * is a stop codon.
export const CODON_BASES = "TCAG", CODON_AMINO = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
export const codonAmino = (codon: string) =>
  CODON_AMINO[16 * CODON_BASES.indexOf(codon[0]) + 4 * CODON_BASES.indexOf(codon[1]) + CODON_BASES.indexOf(codon[2])];
