// Formulas of the polymer editor with any element its library uses (the Sequence tool's tables in
// octet/src/seqtables.ts know only C, H, N, O, P and S). Average atomic masses: IUPAC 2021 conventional values, as in
// seqtables.ts; monoisotopic masses of the lightest stable isotope (¹⁹F, ³⁵Cl, ⁷⁹Br, ²⁸Si).
import { AVERAGE as BIO_AVERAGE, MONO as BIO_MONO, type Formula as BioFormula } from '../../octet/src/seqtables';

export type Formula = Record<string, number>;
const AVERAGE: Record<string, number> = { ...BIO_AVERAGE, F: 18.998, Cl: 35.45, Br: 79.904, Si: 28.085 };
const MONO: Record<string, number> = {
  ...BIO_MONO,
  F: 18.99840316,
  Cl: 34.96885268,
  Br: 78.9183376,
  Si: 27.97692653,
};

/** "C2H4", "H-1PO2" (negative counts allowed, for what a bridge takes away). */
export function parseFormula(text: string): Formula {
  const out: Formula = {};
  for (const [, el, n] of text.matchAll(/([A-Z][a-z]?)(-?\d*)/g)) {
    if (!(el in AVERAGE)) throw Error('Unknown element ' + el);
    out[el] = (out[el] ?? 0) + Number(n === '' ? 1 : n === '-' ? -1 : n);
  }
  return out;
}
export const fromBio = (m: BioFormula): Formula => ({ ...(m as Formula) });
export function addFormula(a: Formula, b: Formula, times = 1): Formula {
  const out = { ...a };
  for (const [el, n] of Object.entries(b)) out[el] = (out[el] ?? 0) + n * times;
  for (const el of Object.keys(out)) if (!out[el]) delete out[el];
  return out;
}
export const averageMass = (m: Formula) => Object.entries(m).reduce((s, [el, n]) => s + n * AVERAGE[el], 0);
export const monoMass = (m: Formula) => Object.entries(m).reduce((s, [el, n]) => s + n * MONO[el], 0);
/** Hill order: C, H, then the others alphabetically (all alphabetically without carbon). */
export function hillOrder(m: Formula): string[] {
  const rest = Object.keys(m)
    .filter(el => m[el] && !(m.C && (el === 'C' || el === 'H')))
    .sort();
  return [...(m.C ? ['C', ...(m.H ? ['H'] : [])] : []), ...rest];
}
const SUB = '₀₁₂₃₄₅₆₇₈₉';
/** C₂H₄ – with subscripts (plain: C2H4). */
export function formulaText(m: Formula, plain = false): string {
  return hillOrder(m)
    .map(el => el + (m[el] === 1 ? '' : plain ? String(m[el]) : String(m[el]).replace(/\d/g, d => SUB[+d])))
    .join('');
}
export const isValidFormula = (m: Formula) => Object.values(m).every(n => Number.isInteger(n) && n >= 0);
