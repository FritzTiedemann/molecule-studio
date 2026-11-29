// The atoms of a short part of a polymer, as SMILES, for “Als Molekül öffnen”: the drawing then is an ordinary
// molecule (a copy – editing it does not change the polymer). Peptides and nucleic acids are built by the Sequence
// tool's own builders (octet/src/peptide.ts, nucleic.ts), so the copy is the structure the Sequence tool draws;
// synthetic polymers from the library's units, joined head to tail with their end groups. Limits as the Sequence tool
// has them (60 amino acids, 30 nucleotides; 12 repeat units): longer parts take long to lay out and are hard to read.
import { MAX_RESIDUES as MAX_AMINO, peptideSmiles } from '../../octet/src/peptide';
import { MAX_NUCLEOTIDES, nucleicSmiles } from '../../octet/src/nucleic';
import { label } from '../app-language';
import { endById, unitById, type Polymer, type Strand } from './model';

export const MAX_UNITS = 12;
export type AtomPart = { smiles: string; name: string } | { problem: string };

/** The residues from index `from` to `to` of a chain; the chain's ends only where the part reaches them. */
export function strandPartSmiles(s: Strand, from: number, to: number, polymerName: string): AtomPart {
  const a = Math.max(0, Math.min(from, to)),
    b = Math.min(s.codes.length - 1, Math.max(from, to));
  const codes = s.codes.slice(a, b + 1);
  if (!codes.length) return { problem: label('Zuerst Bausteine auswählen.', 'Select residues first.') };
  const range = a === 0 && b === s.codes.length - 1 ? '' : ` (${a + 1}–${b + 1})`;
  const name = polymerName + range;
  if (s.kind === 'peptide') {
    if (codes.length > MAX_AMINO)
      return {
        problem: label(`Höchstens ${MAX_AMINO} Aminosäuren auf einmal.`, `At most ${MAX_AMINO} amino acids at a time.`),
      };
    if (codes.includes('X'))
      return { problem: label('X (unbekannte Aminosäure) hat keine Atome.', 'X (unknown amino acid) has no atoms.') };
    const text = `peptide: ${s.start && a === 0 ? 'Ac-' : ''}${codes.join('')}${s.end && b === s.codes.length - 1 ? '-NH2' : ''}`;
    const smiles = peptideSmiles(text);
    return smiles
      ? { smiles, name }
      : {
          problem: label(
            'Diese Kette lässt sich nicht als Struktur bauen.',
            'This chain cannot be built as a structure.',
          ),
        };
  }
  if (codes.length > MAX_NUCLEOTIDES)
    return {
      problem: label(
        `Höchstens ${MAX_NUCLEOTIDES} Nukleotide auf einmal.`,
        `At most ${MAX_NUCLEOTIDES} nucleotides at a time.`,
      ),
    };
  const odd = codes.find(c => !'ACGTU'.includes(c));
  if (odd)
    return {
      problem: label(`Die mehrdeutige Base ${odd} hat keine Atome.`, `The ambiguous base ${odd} has no atoms.`),
    };
  const text = `${s.start && a === 0 ? 'p' : ''}${codes.join('')}${s.end && b === s.codes.length - 1 ? 'p' : ''}`;
  const r = nucleicSmiles(text, s.kind === 'dna');
  return r && 'smiles' in r
    ? { smiles: r.smiles, name }
    : {
        problem: label(
          'Diese Kette lässt sich nicht als Struktur bauen.',
          'This chain cannot be built as a structure.',
        ),
      };
}

/** An oligomer of a synthetic polymer: n repeats (n of the document, at most MAX_UNITS; 3 when n is not known). */
export function syntheticSmiles(p: Polymer, wanted?: number): AtomPart {
  const sy = p.synthetic!;
  if (sy.start === 'unknown' || sy.end === 'unknown')
    return { problem: label('Für Atome zuerst beide Endgruppen wählen.', 'Choose both end groups first for atoms.') };
  if (sy.arrangement === 'statistical')
    return {
      problem: label(
        'Ein statistisches Copolymer hat keine feste Abfolge der Einheiten.',
        'A statistical copolymer has no fixed order of units.',
      ),
    };
  const repeat =
    sy.arrangement === 'block'
      ? sy.units.flatMap(u => Array(Math.min(u.count ?? 2, MAX_UNITS)).fill(u.unit))
      : sy.units.slice(0, sy.arrangement === 'alternating' ? 2 : 1).map(u => u.unit);
  const times = sy.arrangement === 'block' ? 1 : Math.max(1, Math.min(wanted ?? sy.n ?? 3, MAX_UNITS));
  const sequence = Array.from({ length: times }, () => repeat).flat();
  if (sequence.length > MAX_UNITS * 2)
    return {
      problem: label(`Höchstens ${MAX_UNITS} Wiederholungen auf einmal.`, `At most ${MAX_UNITS} repeats at a time.`),
    };
  const units = sequence.map(id => unitById(id)!);
  const start = endById(sy.start)!,
    end = endById(sy.end)!;
  // A head or tail in brackets ([Si]) gets no implicit hydrogen: an H end is written out there.
  const head = units[0].smiles.startsWith('[') && !start.start ? '[H]' : start.start;
  const tail = /\]$/.test(units[units.length - 1].smiles) && !end.end ? '[H]' : end.end;
  const shown =
    sy.arrangement === 'block' || (sy.n && sy.n <= MAX_UNITS)
      ? ''
      : label(` (Ausschnitt, n = ${times})`, ` (excerpt, n = ${times})`);
  return { smiles: head + units.map(u => u.smiles).join('') + tail, name: p.name + shown };
}

/** The pieces of a stretch of a synthetic polymer for its 3D view: start group, `count` units, end group (joined as
 * strings by the worker, which also tells each atom's unit). A statistical copolymer gets one possible order (drawn
 * with its fractions, the same each time); unknown end groups become hydrogen, which the view says. */
export function chainParts(p: Polymer, count: number): { parts: string[]; units: string[]; note?: string } {
  const sy = p.synthetic!;
  const n = Math.max(2, Math.min(60, Math.round(count)));
  let ids: string[];
  if (sy.arrangement === 'homo') ids = Array(n).fill(sy.units[0].unit);
  else if (sy.arrangement === 'alternating')
    ids = Array.from({ length: n }, (_, i) => sy.units[i % Math.min(2, sy.units.length)].unit);
  else if (sy.arrangement === 'block') {
    const total = sy.units.reduce((a, u) => a + (u.count || 1), 0);
    ids = sy.units.flatMap(u => Array(Math.max(1, Math.round(((u.count || 1) / total) * n))).fill(u.unit));
  } else {
    let seed = 17;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const weights = sy.units.map(u => u.fraction ?? 1 / sy.units.length),
      sum = weights.reduce((a, b) => a + b, 0);
    ids = Array.from({ length: n }, () => {
      let r = random() * sum;
      for (let k = 0; k < sy.units.length; k++) if ((r -= weights[k]) <= 0) return sy.units[k].unit;
      return sy.units[sy.units.length - 1].unit;
    });
  }
  const units = ids.map(id => unitById(id)!);
  const start = sy.start === 'unknown' ? undefined : endById(sy.start),
    end = sy.end === 'unknown' ? undefined : endById(sy.end);
  const head = start && !(units[0].smiles.startsWith('[') && !start.start) ? start.start || '[H]' : '[H]';
  const tail = end && !(/\]$/.test(units[units.length - 1].smiles) && !end.end) ? end.end || '[H]' : '[H]';
  return {
    parts: [head, ...units.map(u => u.smiles), tail],
    units: ids,
    note:
      !start || !end
        ? label('Endgruppen nicht angegeben: als Wasserstoff gezeichnet.', 'End groups not given: drawn as hydrogen.')
        : undefined,
  };
}
