// Studio: the Sequence tool's facts and tools (Molecule Studio, 23.11.2026; not in Octet). While a sequence is typed,
// the line under the name field shows its length, formula and masses; for a peptide its net charge at pH 7, its
// isoelectric point and ε280; for DNA and RNA the GC content, and for DNA an estimated melting temperature. DNA and RNA
// can be turned into their complementary strand or translated into a peptide. German or English (en).
// Sources: average atomic masses IUPAC 2021 (conventional), monoisotopic masses of ¹H ¹²C ¹⁴N ¹⁶O ³¹P ³²S; pKa values
// of EMBOSS iep; ε280 after Pace et al., Protein Sci. 4 (1995) 2411; Tm as OligoCalc's basic formula (Wallace rule
// below 14 bases).
import type { SeqKind, SeqParts } from "./sequence.ts";
import { CODES, MAX_RESIDUES } from "./peptide.ts";
import { MAX_NUCLEOTIDES } from "./nucleic.ts";

type Element = "C" | "H" | "N" | "O" | "S" | "P";
type Formula = Partial<Record<Element, number>>;
const ORDER: Element[] = ["C", "H", "N", "O", "P", "S"];
const AVERAGE: Record<Element, number> = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, P: 30.974, S: 32.06 };
const MONO: Record<Element, number> = { C: 12, H: 1.00782503207, N: 14.0030740048, O: 15.99491461956, P: 30.97376163, S: 31.97207100 };
const f = (text: string): Formula => {
  const out: Formula = {};
  for (const [, el, n] of text.matchAll(/([A-Z])(-?\d*)/g)) out[el as Element] = (out[el as Element] ?? 0) + Number(n || 1);
  return out;
};
// Each amino acid as a residue in a chain (the free amino acid less H2O).
const RESIDUE: Record<string, Formula> = Object.fromEntries(Object.entries({
  A: "C3H5NO", R: "C6H12N4O", N: "C4H6N2O2", D: "C4H5NO3", C: "C3H5NOS", E: "C5H7NO3", Q: "C5H8N2O2", G: "C2H3NO",
  H: "C6H7N3O", I: "C6H11NO", L: "C6H11NO", K: "C6H12N2O", M: "C5H9NOS", F: "C9H9NO", P: "C5H7NO", S: "C3H5NO2",
  T: "C4H7NO2", W: "C11H10N2O", Y: "C9H9NO2", V: "C5H9NO",
}).map(([k, v]) => [k, f(v)]));
// The nucleosides (ribo- and 2'-deoxyribo-), joined 3'-O to 5'-O through phosphodiester bridges.
const NUCLEOSIDE: Record<"rna" | "dna", Record<string, Formula>> = {
  rna: { A: f("C10H13N5O4"), G: f("C10H13N5O5"), C: f("C9H13N3O5"), U: f("C9H12N2O6") },
  dna: { A: f("C10H13N5O3"), G: f("C10H13N5O4"), C: f("C9H13N3O4"), T: f("C10H14N2O5") },
};
const add = (a: Formula, b: Formula, times = 1): Formula => {
  const out = { ...a };
  for (const el of ORDER) if (b[el]) out[el] = (out[el] ?? 0) + b[el]! * times;
  return out;
};

// The codes of a sequence, ready to read: no spaces, capitals, and T or U as the kind has it. Undefined when a code is
// not one of the kind's or there are none or too many.
export function cleanCodes(kind: SeqKind, codes: string): string | undefined {
  const c = codes.replace(/\s+/g, "");
  if (kind === "peptide") return c && c.length <= MAX_RESIDUES && [...c].every((ch) => CODES[ch]) ? c : undefined;
  const up = c.toUpperCase().replace(kind === "dna" ? /U/g : /T/g, kind === "dna" ? "T" : "U");
  return up && up.length <= MAX_NUCLEOTIDES && /^[ACGTU]+$/.test(up) ? up : undefined;
}

export function sequenceFormula(s: SeqParts): Formula | undefined {
  const codes = cleanCodes(s.kind, s.codes);
  if (!codes) return undefined;
  if (s.kind === "peptide") {
    let m = add([...codes].reduce((sum, c) => add(sum, RESIDUE[c]), {} as Formula), f("H2O"));
    if (s.start) m = add(m, f("C2H2O"));
    if (s.end) m = add(m, f("NHO-1"));
    return m;
  }
  const n = codes.length;
  let m = [...codes].reduce((sum, c) => add(sum, NUCLEOSIDE[s.kind as "rna" | "dna"][c]), {} as Formula);
  // Each bridge: + H3PO4 − 2 H2O; a phosphate on an end: + H3PO4 − H2O.
  m = add(m, f("H-1PO2"), n - 1);
  if (s.start) m = add(m, f("HPO3"));
  if (s.end) m = add(m, f("HPO3"));
  return m;
}
const mass = (m: Formula, table: Record<Element, number>) => ORDER.reduce((sum, el) => sum + (m[el] ?? 0) * table[el], 0);
const SUB = "₀₁₂₃₄₅₆₇₈₉";
export const formulaText = (m: Formula) => ORDER.filter((el) => m[el]).map((el) => el + (m[el] === 1 ? "" : String(m[el]).replace(/\d/g, (d) => SUB[+d]))).join("");

// Net charge of a peptide at a pH (Henderson–Hasselbalch, EMBOSS pKa). An N-acetyl or C-amide end carries none.
const PKA = { nterm: 8.6, cterm: 3.6, K: 10.8, R: 12.5, H: 6.5, D: 3.9, E: 4.1, C: 8.5, Y: 10.1 };
export function peptideCharge(s: SeqParts, pH: number): number {
  const codes = s.codes.replace(/\s+/g, ""), count = (c: string) => [...codes].filter((x) => x === c).length;
  const plus = (pKa: number) => 1 / (1 + 10 ** (pH - pKa)), minus = (pKa: number) => -1 / (1 + 10 ** (pKa - pH));
  let q = (s.start ? 0 : plus(PKA.nterm)) + (s.end ? 0 : minus(PKA.cterm));
  for (const c of ["K", "R", "H"] as const) q += count(c) * plus(PKA[c]);
  for (const c of ["D", "E", "C", "Y"] as const) q += count(c) * minus(PKA[c]);
  return q;
}
// The pH at which the net charge is zero, by halving the interval 0–14.
export function isoelectricPoint(s: SeqParts): number {
  let lo = 0, hi = 14;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (peptideCharge(s, mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// ε280 in M⁻¹ cm⁻¹ with every cysteine reduced (Pace 1995).
export const extinction280 = (codes: string) => [...codes].reduce((e, c) => e + (c === "W" ? 5500 : c === "Y" ? 1490 : 0), 0);
export const gcContent = (codes: string) => [...codes].filter((c) => c === "G" || c === "C").length / codes.length;
// Melting temperature of a DNA oligonucleotide (OligoCalc basic): Wallace rule below 14 bases.
export function meltingDna(codes: string): number {
  const gc = [...codes].filter((c) => c === "G" || c === "C").length, n = codes.length;
  return n < 14 ? 2 * (n - gc) + 4 * gc : 64.9 + (41 * (gc - 16.4)) / n;
}

// The facts line under the name field. Undefined when the text is not yet a sequence that can be drawn.
export function sequenceFacts(s: SeqParts, en: boolean): string[] | undefined {
  const codes = cleanCodes(s.kind, s.codes), m = sequenceFormula(s);
  if (!codes || !m) return undefined;
  const num = (x: number, digits: number) => x.toLocaleString(en ? "en-US" : "de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const n = codes.length, out: string[] = [];
  if (s.kind === "peptide") out.push(en ? `${n} amino acid${n === 1 ? "" : "s"}` : `${n} ${n === 1 ? "Aminosäure" : "Aminosäuren"}`);
  else out.push(en ? `${n} nucleotide${n === 1 ? "" : "s"}` : `${n} ${n === 1 ? "Nukleotid" : "Nukleotide"}`);
  out.push(formulaText(m), `M ${num(mass(m, AVERAGE), 2)} g/mol`, `${en ? "monoisotopic" : "monoisotop."} ${num(mass(m, MONO), 4)}`);
  if (s.kind === "peptide") {
    const q = peptideCharge(s, 7), e = extinction280(codes);
    out.push(`${en ? "charge at pH 7" : "Ladung bei pH 7"} ${q > 0.05 ? "+" : q < -0.05 ? "−" : "±"}${num(Math.abs(q), 1)}`, `pI ${num(isoelectricPoint(s), 2)}`);
    out.push(e ? `ε₂₈₀ ${num(e, 0)} M⁻¹ cm⁻¹` : en ? "no Trp/Tyr: no A₂₈₀" : "ohne Trp/Tyr: kein A₂₈₀");
  } else {
    out.push(`GC ${num(gcContent(codes) * 100, 0)} %`);
    if (s.kind === "dna" && n >= 4) out.push(`Tm ≈ ${num(meltingDna(codes), 0)} °C`);
  }
  return out;
}

// ——— Tools for DNA and RNA ———
// The complementary strand, written 5' to 3' as usual. Its ends are plain (5'-OH, 3'-OH).
export function complementStrand(s: SeqParts): SeqParts | undefined {
  const codes = s.kind === "peptide" ? undefined : cleanCodes(s.kind, s.codes);
  if (!codes) return undefined;
  const pair: Record<string, string> = s.kind === "dna" ? { A: "T", T: "A", G: "C", C: "G" } : { A: "U", U: "A", G: "C", C: "G" };
  return { kind: s.kind, codes: [...codes].reverse().map((c) => pair[c]).join(""), start: false, end: false };
}
// DNA or RNA read as codons from the first base (standard code) into a peptide, up to the first stop codon. Undefined
// for fewer than three bases or when the first codon is a stop codon.
const BASES = "TCAG", AMINO = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
export function translated(s: SeqParts): SeqParts | undefined {
  const codes = s.kind === "peptide" ? undefined : cleanCodes(s.kind, s.codes)?.replace(/U/g, "T");
  if (!codes) return undefined;
  let protein = "";
  for (let k = 0; k + 3 <= codes.length; k += 3) {
    const aa = AMINO[16 * BASES.indexOf(codes[k]) + 4 * BASES.indexOf(codes[k + 1]) + BASES.indexOf(codes[k + 2])];
    if (aa === "*") break;
    protein += aa;
  }
  return protein ? { kind: "peptide", codes: protein, start: false, end: false } : undefined;
}
// Another kind for the same text: between DNA and RNA, T and U swap so the text shows what is drawn.
export function retyped(s: SeqParts, kind: SeqKind): SeqParts {
  const codes = kind === "dna" && s.kind === "rna" ? s.codes.replace(/U/g, "T").replace(/u/g, "t") : kind === "rna" && s.kind === "dna" ? s.codes.replace(/T/g, "U").replace(/t/g, "u") : s.codes;
  return { kind, codes, start: false, end: false };
}

// ——— German texts ———
// The reasons peptide.ts, nucleic.ts and helm.ts give, in the program's language.
export function sequenceProblemText(problem: string, en: boolean): string {
  if (en) return problem.replace(/^Octet (does not know|reads)/, (_, v) => (v === "reads" ? "Molecule Studio reads" : "Unknown"));
  const rules: [RegExp, (m: RegExpExecArray) => string][] = [
    [/^Ends can be H-, Ac-, -OH or -NH2\.$/, () => "Als Enden gehen H-, Ac-, -OH oder -NH2."],
    [/^Type the amino acids, for example (\w+)\.$/, (m) => `Aminosäuren im Einbuchstabencode eingeben, z. B. ${m[1]}.`],
    [/^Type the amino acids in capitals, for example (\w+)\.$/, (m) => `Aminosäuren in Großbuchstaben eingeben, z. B. ${m[1]}.`],
    [/^Not an amino acid: (.+)$/, (m) => `Keine Aminosäure: ${m[1]}`],
    [/^Not amino acids: (.+)$/, (m) => `Keine Aminosäuren: ${m[1]}`],
    [/^Up to (\d+) amino acids\.$/, (m) => `Höchstens ${m[1]} Aminosäuren.`],
    [/^Type the bases, for example (\w+)\.$/, (m) => `Basen eingeben, z. B. ${m[1]}.`],
    [/^Not a nucleotide: (.+)$/, (m) => `Kein Nukleotid: ${m[1]}`],
    [/^Not nucleotides: (.+)$/, (m) => `Keine Nukleotide: ${m[1]}`],
    [/^Up to (\d+) nucleotides\.$/, (m) => `Höchstens ${m[1]} Nukleotide.`],
    [/^Octet reads HELM of one peptide, RNA or DNA chain, with no links\.$/, () => "HELM wird nur für eine einzelne Peptid-, RNA- oder DNA-Kette ohne Verknüpfungen gelesen."],
    [/^Octet does not know the HELM monomer (.+)\.$/, (m) => `Unbekannter HELM-Baustein: ${m[1]}`],
    [/^Octet reads HELM of RNA or DNA, not both in one chain\.$/, () => "HELM mit RNA und DNA in einer Kette wird nicht gelesen."],
  ];
  for (const [re, text] of rules) { const m = re.exec(problem); if (m) return text(m); }
  return problem;
}
