// What the polymer editor calculates, locally and at once: for a chain its length, composition, formula and masses
// (when every residue is defined), for a peptide its net charge, pI and ε280, for DNA and RNA the GC content, a melting
// temperature estimate, the complementary strand and the translation; for a synthetic polymer the repeat unit, the
// formula and mass of a chain of known length, or the mass as a function of n, and Mn, Mw and Đ from a distribution.
// Each value says how it was obtained (method) and what it assumes, and a value that cannot be given says why (notes).
// Tables: octet/src/seqtables.ts (the Sequence tool's, with their sources) and library.json.
import {
  RESIDUE,
  NUCLEOSIDE,
  chargeAt,
  isoelectric,
  epsilon280,
  gcFraction,
  meltingBasic,
  codonAmino,
} from '../../octet/src/seqtables';
import { addFormula, averageMass, formulaText, monoMass, parseFormula, fromBio, type Formula } from './formula';
import { endById, unitById, type Polymer, type Strand, type Synthetic } from './model';
import { label } from '../app-language';
import { RISE } from './helix';

export type Fact = { key: string; label: string; value: string; method?: string };
export type Note = { level: 'info' | 'warning'; text: string; position?: { strand: string; index: number } };
export type StrandFacts = {
  strand: string;
  length: number;
  composition: [code: string, count: number][];
  formula?: Formula;
  average?: number;
  mono?: number;
  facts: Fact[];
  notes: Note[];
};

const num = (x: number, digits: number) =>
  x.toLocaleString(label('de-DE', 'en-US'), { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const formatNumber = num;

/** The residues of a chain that have no defined chemistry: ambiguity codes, X. */
export function undefinedResidues(s: Strand): number[] {
  const known = s.kind === 'peptide' ? RESIDUE : NUCLEOSIDE[s.kind];
  return s.codes.flatMap((c, i) => (known[c] ? [] : [i]));
}

/** The formula of one chain with its ends; undefined when a residue is not defined. cystines: bridges inside it. */
export function strandFormula(s: Strand, cystines = 0): Formula | undefined {
  if (!s.codes.length || undefinedResidues(s).length) return undefined;
  if (s.kind === 'peptide') {
    let m: Formula = {};
    for (const c of s.codes) m = addFormula(m, fromBio(RESIDUE[c]));
    // Ends: H- and -OH (+ H2O); N-acetyl adds C2H2O, C-amide swaps OH for NH2. A cyclic peptide has neither.
    if (!s.circular) {
      m = addFormula(m, parseFormula('H2O'));
      if (s.start) m = addFormula(m, parseFormula('C2H2O'));
      if (s.end) m = addFormula(m, parseFormula('NHO-1'));
    }
    // Each disulfide bridge: two thiols become S–S (− 2 H).
    return addFormula(m, parseFormula('H-2'), cystines);
  }
  let m: Formula = {};
  for (const c of s.codes) m = addFormula(m, fromBio(NUCLEOSIDE[s.kind][c]));
  // Each bridge: + H3PO4 − 2 H2O; a phosphate on an end: + H3PO4 − H2O. Circular: one bridge more, no ends.
  const bridges = s.circular ? s.codes.length : s.codes.length - 1;
  m = addFormula(m, parseFormula('H-1PO2'), bridges);
  if (!s.circular && s.start) m = addFormula(m, parseFormula('HPO3'));
  if (!s.circular && s.end) m = addFormula(m, parseFormula('HPO3'));
  return m;
}

const PAIR: Record<string, string> = {
  A: 'T',
  T: 'A',
  G: 'C',
  C: 'G',
  U: 'A',
  R: 'Y',
  Y: 'R',
  S: 'S',
  W: 'W',
  K: 'M',
  M: 'K',
  B: 'V',
  V: 'B',
  D: 'H',
  H: 'D',
  N: 'N',
};
/** The complementary bases in the same order as the strand (the partner of each base, read 3′→5′). */
export function complementCodes(s: Strand, kind: 'dna' | 'rna' = s.kind as 'dna' | 'rna'): string[] {
  return s.codes.map(c => {
    const p = PAIR[c] ?? 'N';
    return kind === 'rna' && p === 'T' ? 'U' : kind === 'dna' && p === 'U' ? 'T' : p;
  });
}
/** The reverse complement, written 5′→3′ as a new strand is. */
export const reverseComplement = (s: Strand) => complementCodes(s).reverse();

/** The translation in reading frame 0, 1 or 2 (standard genetic code) up to the first stop codon. */
export function translate(s: Strand, frame = 0): { protein: string; stop: boolean; undefinedCodon?: number } {
  const codes = s.codes.map(c => (c === 'U' ? 'T' : c));
  let protein = '';
  for (let k = frame; k + 3 <= codes.length; k += 3) {
    const codon = codes.slice(k, k + 3).join('');
    if (!/^[ACGT]{3}$/.test(codon)) return { protein, stop: false, undefinedCodon: k };
    const aa = codonAmino(codon);
    if (aa === '*') return { protein, stop: true };
    protein += aa;
  }
  return { protein, stop: false };
}

/** Bridges inside a chain and between chains, of one type. */
export const bridges = (p: Polymer, type = 'disulfide') => p.links.filter(l => l.type === type);

export function strandFacts(p: Polymer, s: Strand): StrandFacts {
  const counts = new Map<string, number>();
  for (const c of s.codes) counts.set(c, (counts.get(c) ?? 0) + 1);
  const composition = [...counts].sort((a, b) => b[1] - a[1]);
  const notes: Note[] = [],
    facts: Fact[] = [];
  const n = s.codes.length;
  const out: StrandFacts = { strand: s.id, length: n, composition, facts, notes };
  if (!n) {
    notes.push({ level: 'info', text: label('Die Kette ist noch leer.', 'The chain is still empty.') });
    return out;
  }
  const inside = bridges(p).filter(l => l.a.strand === s.id && l.b.strand === s.id).length;
  const missing = undefinedResidues(s);
  if (missing.length)
    notes.push({
      level: 'warning',
      text:
        label('Keine Summenformel: ', 'No formula: ') +
        (s.kind === 'peptide'
          ? label('unbekannte Aminosäure X', 'unknown amino acid X')
          : label('mehrdeutige Base ', 'ambiguous base ') + s.codes[missing[0]]) +
        label(' an Position ', ' at position ') +
        (missing[0] + 1) +
        (missing.length > 1 ? label(` (und ${missing.length - 1} weitere)`, ` (and ${missing.length - 1} more)`) : '') +
        label('. Die übrigen Angaben gelten weiter.', '. The other values still apply.'),
      position: { strand: s.id, index: missing[0] },
    });
  const m = strandFormula(s, inside);
  if (m) {
    out.formula = m;
    out.average = averageMass(m);
    out.mono = monoMass(m);
    facts.push(
      { key: 'formula', label: label('Summenformel', 'Formula'), value: formulaText(m) },
      {
        key: 'average',
        label: label('Mittlere Masse', 'Average mass'),
        value: num(out.average, 2) + ' g/mol',
        method: label('Atommassen IUPAC 2021', 'atomic masses IUPAC 2021'),
      },
      {
        key: 'mono',
        label: label('Monoisotopische Masse', 'Monoisotopic mass'),
        value: num(out.mono, 4) + ' Da',
        method: label('leichteste Isotope', 'lightest isotopes'),
      },
    );
  }
  const codes = s.codes.join('');
  if (s.kind === 'peptide') {
    // Cysteines in a bridge (inside the chain or to another chain) are not free thiols.
    const bridged = bridges(p)
        .filter(l => [l.a, l.b].some(r => r.strand === s.id))
        .flatMap(l => [l.a, l.b]),
      free = [...counts].find(([c]) => c === 'C')?.[1] ?? 0,
      freeCys = free - bridged.filter(r => r.strand === s.id).length;
    // A cyclic peptide has no free N- and C-terminus: no terminal charges (as with blocked ends).
    const q = (pH: number) => chargeAt(codes, pH, !!s.start || !!s.circular, !!s.end || !!s.circular, freeCys);
    // Short method texts: the user reads them beside every value (manual test 28.11.2026: long ones crowded the column).
    const pKaNote = label(
      'Schätzung: Henderson-Hasselbalch, pKa nach EMBOSS',
      'estimate: Henderson–Hasselbalch, EMBOSS pKa values',
    );
    const q7 = q(7);
    facts.push(
      {
        key: 'charge7',
        label: label('Nettoladung bei pH 7', 'Net charge at pH 7'),
        value: (q7 > 0.05 ? '+' : q7 < -0.05 ? '−' : '±') + num(Math.abs(q7), 1),
        method: pKaNote,
      },
      {
        key: 'pI',
        label: label('Isoelektrischer Punkt', 'Isoelectric point'),
        value: 'pI ' + num(isoelectric(q), 2),
        method: label('wie die Ladung', 'as the charge'),
      },
    );
    const cystines = bridges(p).filter(l => [l.a, l.b].some(r => r.strand === s.id)).length;
    const e = epsilon280(codes, 0),
      eOx = epsilon280(codes, cystines);
    facts.push({
      key: 'eps280',
      label: 'ε₂₈₀',
      value:
        e || eOx ? num(cystines ? eOx : e, 0) + ' M⁻¹ cm⁻¹' : label('ohne Trp/Tyr: kein A₂₈₀', 'no Trp/Tyr: no A₂₈₀'),
      method: cystines
        ? label(
            `Pace 1995, mit ${cystines} Disulfidbrücke${cystines === 1 ? '' : 'n'}; reduziert ${num(e, 0)}`,
            `Pace 1995, with ${cystines} disulfide bridge${cystines === 1 ? '' : 's'}; reduced ${num(e, 0)}`,
          )
        : label('Pace 1995, alle Cys reduziert', 'Pace 1995, all Cys reduced'),
    });
  } else {
    const defined = s.codes.filter(c => 'ACGTU'.includes(c));
    if (defined.length) {
      facts.push({
        key: 'gc',
        label: label('GC-Gehalt', 'GC content'),
        value: num(gcFraction(defined.join('')) * 100, 1) + ' %',
        method:
          defined.length < n
            ? label(`bezogen auf ${defined.length} eindeutige Basen`, `of the ${defined.length} defined bases`)
            : undefined,
      });
    }
    // Both formulas are for oligonucleotides; for a gene or a genome a value would mislead (manual test: 87 °C for
    // the 7.5 kb lac operon), so above 100 bases there is none.
    if (s.kind === 'dna' && n > 100)
      notes.push({
        level: 'info',
        text: label(
          'Eine Schmelztemperatur wird nur für Oligonukleotide bis 100 Basen geschätzt.',
          'A melting temperature is estimated for oligonucleotides of up to 100 bases only.',
        ),
      });
    if (s.kind === 'dna' && n >= 4 && n <= 100 && !missing.length)
      facts.push({
        key: 'tm',
        label: label('Schmelztemperatur (Näherung)', 'Melting temperature (estimate)'),
        value: '≈ ' + num(meltingBasic(codes), 0) + ' °C',
        method:
          n < 14
            ? label('Wallace-Regel, ohne Salz und Konzentration', 'Wallace rule, no salt or concentration')
            : label(
                'OligoCalc-Grundformel, ohne Salz und Konzentration',
                'OligoCalc basic formula, no salt or concentration',
              ),
      });
    if (p.double && s.kind === 'dna' && out.formula) {
      const partner = { ...s, codes: reverseComplement(s) };
      const pm = strandFormula(partner);
      if (pm)
        facts.push({
          key: 'duplex',
          label: label('Doppelstrang (beide Stränge)', 'Double strand (both strands)'),
          value: num(averageMass(pm) + out.average!, 2) + ' g/mol',
          method: label('Summe beider Stränge mit gleichen Enden', 'sum of both strands with the same ends'),
        });
    }
    if (p.double && s.kind === 'dna')
      facts.push({
        key: 'length-nm',
        label: label('Länge als B-DNA', 'Length as B-DNA'),
        value: `≈ ${num((n * RISE) / 10, 1)} nm · ${num(n / 10.5, 1)} ${label('Windungen', 'turns')}`,
        method: label(
          '3,38 Å je Basenpaar, 10,5 Basenpaare je Windung',
          '3.38 Å per base pair, 10.5 base pairs per turn',
        ),
      });
  }
  return out;
}

/** The formula of the whole document: every chain, less 2 H for each disulfide bridge between chains. */
export function polymerFormula(p: Polymer): Formula | undefined {
  if (!p.strands.length) return undefined;
  let m: Formula = {};
  for (const s of p.strands) {
    const inside = bridges(p).filter(l => l.a.strand === s.id && l.b.strand === s.id).length;
    const f = strandFormula(s, inside);
    if (!f) return undefined;
    m = addFormula(m, f);
  }
  const between = bridges(p).filter(l => l.a.strand !== l.b.strand).length;
  return addFormula(m, parseFormula('H-2'), between);
}

// ——— Synthetic polymers ———
export type SyntheticFacts = {
  unitFormula?: Formula;
  unitMass?: number;
  endMass?: number;
  formula?: Formula;
  average?: number;
  mono?: number;
  /** The mass as a function of n when n is not known: M(n) = slope·n + offset. */
  slope?: number;
  offset?: number;
  symbolic?: string;
  facts: Fact[];
  notes: Note[];
};

const unitFormula = (id: string) => parseFormula(unitById(id)!.formula);
const endFormula = (id: string) => (id === 'unknown' ? undefined : parseFormula(endById(id)!.formula));

/** The repeat unit as it repeats n times: one unit (homo), a pair (alternating), or undefined (block, statistical). */
export function repeatFormula(sy: Synthetic): Formula | undefined {
  if (sy.arrangement === 'homo') return unitFormula(sy.units[0].unit);
  if (sy.arrangement === 'alternating' && sy.units.length >= 2)
    return sy.units.reduce((m, u) => addFormula(m, unitFormula(u.unit)), {} as Formula);
  return undefined;
}

/** Number- and mass-average molar mass and dispersity of a distribution (IUPAC: Đ = Mw/Mn). */
export function averages(d: NonNullable<Synthetic['distribution']>) {
  const rows = d.rows.filter(r => r.M > 0 && r.amount > 0);
  if (!rows.length) return undefined;
  // Number basis: amounts Ni (chains); mass basis: amounts wi (mass), so Ni ∝ wi/Mi.
  const N = rows.map(r => (d.basis === 'number' ? r.amount : r.amount / r.M));
  const sumN = N.reduce((a, b) => a + b, 0),
    sumNM = rows.reduce((a, r, i) => a + N[i] * r.M, 0),
    sumNM2 = rows.reduce((a, r, i) => a + N[i] * r.M * r.M, 0);
  const Mn = sumNM / sumN,
    Mw = sumNM2 / sumNM;
  return { Mn, Mw, D: Mw / Mn };
}

export function syntheticFacts(p: Polymer): SyntheticFacts {
  const sy = p.synthetic!,
    facts: Fact[] = [],
    notes: Note[] = [],
    out: SyntheticFacts = { facts, notes };
  const names = sy.units.map(u => unitById(u.unit)!);
  const ends = [endFormula(sy.start), endFormula(sy.end)];
  const endsKnown = ends.every(Boolean);
  const endSum = endsKnown ? addFormula(ends[0]!, ends[1]!) : undefined;
  out.endMass = endSum ? averageMass(endSum) : undefined;
  const repeat = repeatFormula(sy);
  for (const u of names)
    facts.push({
      key: 'unit-' + u.id,
      label: label('Wiederholungseinheit ', 'Repeat unit ') + u.abbr,
      value: formulaText(parseFormula(u.formula)) + ' · ' + num(averageMass(parseFormula(u.formula)), 2) + ' g/mol',
    });
  if (repeat) {
    out.unitFormula = repeat;
    out.unitMass = averageMass(repeat);
  }
  const unitText = (f: Formula) => '(' + formulaText(f) + ')';
  if (!endsKnown)
    notes.push({
      level: 'info',
      text: label(
        'Endgruppen unbekannt: Formel und Masse gelten nur für die Wiederholungseinheiten.',
        'End groups unknown: formula and mass cover the repeat units only.',
      ),
    });
  if (sy.arrangement === 'block') {
    const counts = sy.units.map(u => u.count);
    if (counts.every(c => Number.isInteger(c) && c! > 0) && endSum) {
      const m = sy.units.reduce((acc, u) => addFormula(acc, unitFormula(u.unit), u.count!), endSum);
      Object.assign(out, { formula: m, average: averageMass(m), mono: monoMass(m) });
    } else
      notes.push({
        level: 'info',
        text: label(
          'Blockcopolymer: für eine Gesamtformel bei jedem Block die Zahl der Einheiten angeben.',
          'Block copolymer: give the number of units in each block for a total formula.',
        ),
      });
    out.symbolic =
      (sy.start === 'unknown' ? '?' : endById(sy.start)!.label) +
      '–' +
      sy.units.map((u, i) => unitText(unitFormula(u.unit)) + (u.count ?? ['m', 'n', 'o', 'p'][i] ?? 'x')).join('–') +
      '–' +
      (sy.end === 'unknown' ? '?' : endById(sy.end)!.label);
  } else if (sy.arrangement === 'statistical') {
    const fr = sy.units.map(u => u.fraction ?? NaN);
    const sum = fr.reduce((a, b) => a + b, 0);
    if (fr.every(x => x > 0) && Math.abs(sum - 1) < 0.005) {
      const mean = sy.units.reduce((a, u, i) => a + fr[i] * averageMass(unitFormula(u.unit)), 0);
      out.slope = mean;
      out.offset = out.endMass ?? 0;
      facts.push({
        key: 'mean-unit',
        label: label('Mittlere Wiederholungseinheit', 'Mean repeat unit'),
        value: num(mean, 2) + ' g/mol',
        method: label('nach den angegebenen Stoffmengenanteilen', 'from the given mole fractions'),
      });
      if (sy.n && endsKnown)
        facts.push({
          key: 'mean-mass',
          label: label('Mittlere Kettenmasse', 'Mean chain mass'),
          value: num(mean * sy.n + out.endMass!, 1) + ' g/mol',
          method: label(
            'Mittelwert; eine statistische Kette hat keine einzelne Summenformel',
            'average; a statistical chain has no single formula',
          ),
        });
    } else
      notes.push({
        level: 'warning',
        text: label(
          'Statistisches Copolymer: die Stoffmengenanteile müssen zusammen 1 ergeben.',
          'Statistical copolymer: the mole fractions must add up to 1.',
        ),
      });
    out.symbolic = sy.units.map(u => unitText(unitFormula(u.unit))).join('-stat-');
  } else if (repeat) {
    out.slope = averageMass(repeat);
    out.offset = out.endMass ?? 0;
    out.symbolic =
      (sy.start === 'unknown' ? '?' : endById(sy.start)!.label) +
      '–' +
      unitText(repeat) +
      (sy.n ?? 'n') +
      '–' +
      (sy.end === 'unknown' ? '?' : endById(sy.end)!.label);
    if (sy.n && endSum) {
      const m = addFormula(endSum, repeat, sy.n);
      Object.assign(out, { formula: m, average: averageMass(m), mono: monoMass(m) });
    }
  }
  if (out.formula) {
    facts.push(
      {
        key: 'formula',
        label: label('Summenformel der Kette', 'Formula of the chain'),
        value: formulaText(out.formula),
      },
      {
        key: 'average',
        label: label('Molare Masse der Kette', 'Molar mass of the chain'),
        value: num(out.average!, 2) + ' g/mol',
        method: label('genau diese Kettenlänge und diese Endgruppen', 'exactly this chain length and these end groups'),
      },
      { key: 'mono', label: label('Monoisotopische Masse', 'Monoisotopic mass'), value: num(out.mono!, 4) + ' Da' },
    );
  } else if (out.slope && !sy.n) {
    facts.push({
      key: 'mass-n',
      label: label('Molare Masse', 'Molar mass'),
      value: `M(n) = ${num(out.slope, 2)} · n ${out.offset ? '+ ' + num(out.offset, 2) : ''} g/mol`,
      method: endsKnown
        ? label('Wiederholungseinheit mal n plus Endgruppen', 'repeat unit times n plus end groups')
        : label('nur Wiederholungseinheiten, Endgruppen unbekannt', 'repeat units only, end groups unknown'),
    });
    notes.push({
      level: 'info',
      text: label(
        'Ohne n gibt es keine Gesamtmasse. n eintragen oder aus Mn berechnen lassen.',
        'Without n there is no total mass. Enter n or have it worked out from Mn.',
      ),
    });
  }
  if (sy.distribution) {
    const a = averages(sy.distribution);
    if (a) {
      const src =
        sy.distribution.source === 'measured'
          ? label('gemessen', 'measured') + (sy.distribution.note ? ': ' + sy.distribution.note : '')
          : label('angenommene Verteilung (Beispiel)', 'assumed distribution (example)');
      facts.push(
        { key: 'Mn', label: 'Mn', value: num(a.Mn, 2) + ' g/mol', method: 'Mn = ΣNᵢMᵢ / ΣNᵢ · ' + src },
        { key: 'Mw', label: 'Mw', value: num(a.Mw, 2) + ' g/mol', method: 'Mw = ΣNᵢMᵢ² / ΣNᵢMᵢ · ' + src },
        { key: 'D', label: label('Dispersität Đ', 'Dispersity Đ'), value: num(a.D, 3), method: 'Đ = Mw / Mn' },
      );
      if (out.slope)
        facts.push({
          key: 'Xn',
          label: label('Mittlerer Polymerisationsgrad', 'Mean degree of polymerisation'),
          value: num((a.Mn - (out.offset ?? 0)) / out.slope, 1),
          method: label('(Mn − Endgruppen) / Wiederholungseinheit', '(Mn − end groups) / repeat unit'),
        });
    }
  }
  if (names.some(u => u.stereo) && sy.tacticity === 'unknown')
    notes.push({
      level: 'info',
      text: label(
        'Taktizität nicht angegeben: Die Stereochemie entlang der Kette bleibt offen.',
        'Tacticity not given: the stereochemistry along the chain stays open.',
      ),
    });
  notes.push({
    level: 'info',
    text: label(
      'Aus der Struktur allein folgen keine Glasübergangstemperatur, Kristallinität oder mechanischen Kennwerte. Messwerte mit Verfahren und Quelle unter „Messwerte“ eintragen.',
      'The structure alone gives no glass transition, crystallinity or mechanical properties. Enter measured values with method and source under “Measured values”.',
    ),
  });
  return out;
}

/** n from a number-average molar mass: (Mn − end groups) / repeat unit, rounded. */
export function nFromMn(p: Polymer, Mn: number): number | undefined {
  const f = syntheticFacts(p);
  if (!f.slope || !(Mn > (f.offset ?? 0))) return undefined;
  return Math.max(1, Math.round((Mn - (f.offset ?? 0)) / f.slope));
}

/** All chains together (a complex such as haemoglobin): formula and masses, or undefined with one chain. */
export function complexFacts(p: Polymer): Fact[] | undefined {
  if (p.strands.length < 2) return undefined;
  const m = polymerFormula(p);
  if (!m) return undefined;
  const between = bridges(p).filter(l => l.a.strand !== l.b.strand).length;
  return [
    { key: 'complex-formula', label: label('Summenformel', 'Formula'), value: formulaText(m) },
    {
      key: 'complex-mass',
      label: label('Mittlere Masse', 'Average mass'),
      value: num(averageMass(m), 2) + ' g/mol',
      method:
        label(`${p.strands.length} Ketten`, `${p.strands.length} chains`) +
        (between
          ? label(`, ${between} Disulfidbrücken zwischen Ketten`, `, ${between} disulfide bridges between chains`)
          : '') +
        label('; ohne Liganden und Cofaktoren', '; without ligands and cofactors'),
    },
  ];
}
