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
import { ORDER, AVERAGE, MONO, f, RESIDUE, NUCLEOSIDE, add, massOf, chargeAt, isoelectric, epsilon280, gcFraction, meltingBasic, codonAmino, type Formula } from "./seqtables.ts";

const mass = massOf;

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
const SUB = "₀₁₂₃₄₅₆₇₈₉";
export const formulaText = (m: Formula) => ORDER.filter((el) => m[el]).map((el) => el + (m[el] === 1 ? "" : String(m[el]).replace(/\d/g, (d) => SUB[+d]))).join("");

// Net charge of a peptide at a pH, its isoelectric point, ε280 with every cysteine reduced, the GC content and a DNA
// oligonucleotide's melting temperature (seqtables.ts).
export const peptideCharge = (s: SeqParts, pH: number): number => chargeAt(s.codes.replace(/\s+/g, ""), pH, s.start, s.end);
export const isoelectricPoint = (s: SeqParts): number => isoelectric((pH) => peptideCharge(s, pH));
export const extinction280 = (codes: string) => epsilon280(codes);
export const gcContent = gcFraction;
export const meltingDna = meltingBasic;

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
export function translated(s: SeqParts): SeqParts | undefined {
  const codes = s.kind === "peptide" ? undefined : cleanCodes(s.kind, s.codes)?.replace(/U/g, "T");
  if (!codes) return undefined;
  let protein = "";
  for (let k = 0; k + 3 <= codes.length; k += 3) {
    const aa = codonAmino(codes.slice(k, k + 3));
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
