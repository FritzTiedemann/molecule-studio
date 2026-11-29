// Text formats of the polymer editor, in and out.
// - FASTA: any number of records; description and order are kept. A record whose letters could be a peptide or a
//   nucleic acid (ACGT…) is reported as ambiguous, so the user chooses the type. IUPAC ambiguity codes are kept.
// - HELM 2 (the part described in docs/Handbuch, “Polymere”): PEPTIDE and RNA polymers of natural monomers,
//   [ac]/[am] ends on a peptide, phosphate ends on RNA/DNA ([dR] sugars), disulfide connections between cysteines
//   (Cx:R3-Cy:R3). Anything else – unknown monomers, CHEM or BLOB polymers, other connections – is a diagnostic, not a
//   guess.
// - Plain text: the letters of one chain.
// Each writer says what the format loses (lost), so the export can warn before it writes.
import { label } from '../app-language';
import { pairTable } from './structure';
import { allowedCodes, newStrand, readCodes, type BioKind, type Polymer, type PolymerLink, type Strand } from './model';

export type Diagnostic = { record?: number; position?: number; text: string };
export type ReadRecord = { description: string; codes: string; kind?: BioKind; ambiguous: boolean; structure?: string };
/** A dot-bracket line of the Vienna format, with RNAfold's free energy after it if there is one. */
const DOT_BRACKET = /^([.()[\]{}]+)(\s+\(\s*-?\d+(\.\d+)?\))?$/;

const NUCLEIC_LETTERS = /^[ACGTUNRYSWKMBDHV]+$/;

/** The kind a chain of letters must be, or undefined when it could be a peptide as well as DNA or RNA. */
export function guessKind(codes: string): { kind?: BioKind; ambiguous: boolean } {
  const up = codes.toUpperCase();
  if (!NUCLEIC_LETTERS.test(up)) return { kind: 'peptide', ambiguous: false };
  const kind: BioKind = up.includes('U') && !up.includes('T') ? 'rna' : 'dna';
  // Only A, C, G, T/U (and N): almost surely a nucleic acid, yet still valid amino acid letters (Ala, Cys, Gly, Thr).
  return { kind, ambiguous: !/[^ACGTUN]/.test(up) ? up.length < 8 : true };
}

export function readFasta(text: string): { records: ReadRecord[]; diagnostics: Diagnostic[] } {
  const records: ReadRecord[] = [],
    diagnostics: Diagnostic[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let current: { description: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    // Vienna format: lines of dot-bracket after the sequence are its secondary structure.
    const structureLines = current.lines.filter(l => DOT_BRACKET.test(l));
    const structure = structureLines.map(l => DOT_BRACKET.exec(l)![1]).join('');
    const codes = current.lines
      .filter(l => !DOT_BRACKET.test(l))
      .join('')
      .replace(/[\s*]/g, '');
    const k = records.length + 1;
    if (!codes) diagnostics.push({ record: k, text: label('Eintrag ohne Sequenz.', 'Record without a sequence.') });
    else {
      const bad = /[^A-Za-z-]/.exec(codes);
      if (bad)
        diagnostics.push({
          record: k,
          position: bad.index + 1,
          text: label(
            `Ungültiges Zeichen „${bad[0]}“ an Position ${bad.index + 1}.`,
            `Invalid character “${bad[0]}” at position ${bad.index + 1}.`,
          ),
        });
      else
        records.push({
          description: current.description,
          codes: codes.replace(/-/g, ''),
          ...guessKind(codes),
          ...(structure && structure.length === codes.replace(/-/g, '').length ? { structure } : {}),
        });
      if (structure && structure.length !== codes.replace(/-/g, '').length)
        diagnostics.push({
          record: k,
          text: label(
            `Die Sekundärstruktur hat ${structure.length} Zeichen, die Sequenz ${codes.length} Basen; sie wurde nicht übernommen.`,
            `The secondary structure has ${structure.length} characters, the sequence ${codes.length} bases; it was not taken.`,
          ),
        });
    }
    current = null;
  };
  for (const line of lines) {
    if (line.startsWith('>')) {
      flush();
      current = { description: line.slice(1).trim(), lines: [] };
    } else if (line.startsWith(';')) continue;
    else if (line.trim()) {
      current ??= { description: '', lines: [] };
      current.lines.push(line.trim());
    }
  }
  flush();
  return { records, diagnostics };
}

/** Chains from text records for a kind; a letter the kind does not have is a diagnostic with its position. */
export function strandsFrom(records: ReadRecord[], kind: BioKind): { strands: Strand[]; diagnostics: Diagnostic[] } {
  const strands: Strand[] = [],
    diagnostics: Diagnostic[] = [];
  records.forEach((r, k) => {
    const read = readCodes(kind, r.codes);
    if ('problem' in read) {
      diagnostics.push({
        record: k + 1,
        position: read.problem.position,
        text: label(
          `„${read.problem.char}“ an Position ${read.problem.position} gibt es in ${kindName(kind)} nicht.`,
          `“${read.problem.char}” at position ${read.problem.position} is not a ${kindName(kind)} code.`,
        ),
      });
      return;
    }
    const s = newStrand(kind, read.codes, shortName(r.description, k, kind));
    if (r.description) s.description = r.description;
    if (r.structure && kind !== 'peptide' && 'pairs' in pairTable(r.structure)) s.structure = r.structure;
    strands.push(s);
  });
  return { strands, diagnostics };
}
const kindName = (k: BioKind) =>
  k === 'peptide' ? label('einem Peptid', 'peptide') : k === 'dna' ? label('DNA', 'DNA') : label('RNA', 'RNA');
function shortName(description: string, k: number, kind: BioKind) {
  const first = description.split(/\s+/)[0]?.split('|').filter(Boolean).pop();
  return (first || (kind === 'peptide' ? String.fromCharCode(65 + (k % 26)) : kind.toUpperCase() + (k + 1))).slice(
    0,
    40,
  );
}

export type Lost = string[];

/** FASTA of every chain, 60 letters a line. lost: what FASTA does not keep. */
export function writeFasta(p: Polymer): { text: string; lost: Lost } {
  const lost: Lost = [];
  const text = p.strands
    .map(s => {
      const lines = [];
      for (let i = 0; i < s.codes.length; i += 60) lines.push(s.codes.slice(i, i + 60).join(''));
      return '>' + (s.description || s.name) + '\n' + lines.join('\n');
    })
    .join('\n');
  if (p.strands.some(s => s.start || s.end))
    lost.push(label('Endgruppen (Acetyl, Amid, Phosphat)', 'end groups (acetyl, amide, phosphate)'));
  if (p.strands.some(s => s.circular)) lost.push(label('ringförmige Ketten', 'circular chains'));
  if (p.links.length) lost.push(label('Disulfidbrücken und Verknüpfungen', 'disulfide bridges and links'));
  if (p.features.length) lost.push(label('markierte Bereiche', 'marked regions'));
  if (p.double)
    lost.push(
      label(
        'der Gegenstrang (nur der angezeigte Strang wird geschrieben)',
        'the complementary strand (only the strand shown is written)',
      ),
    );
  return { text: text + '\n', lost };
}

/** The Vienna format (as RNAfold writes it): FASTA with the dot-bracket structure under each sequence. */
export function writeVienna(p: Polymer): { text: string; lost: Lost } {
  const rows = p.strands
    .filter(s => s.kind !== 'peptide')
    .map(
      s =>
        '>' + (s.description || s.name) + '\n' + s.codes.join('') + '\n' + (s.structure || '.'.repeat(s.codes.length)),
    );
  return { text: rows.join('\n') + '\n', lost: writeFasta(p).lost };
}

// ——— HELM ———
const HELM_PEPTIDE = /^PEPTIDE(\d+)$/,
  HELM_RNA = /^RNA(\d+)$/;

/** Splits at a separator outside brackets and parentheses. */
function splitTop(text: string, sep: string): string[] {
  const out = [''];
  let depth = 0;
  for (const ch of text) {
    depth += '[('.includes(ch) ? 1 : ')]'.includes(ch) ? -1 : 0;
    if (ch === sep && !depth) out.push('');
    else out[out.length - 1] += ch;
  }
  return out;
}

export function readHelm(text: string): {
  polymer?: { strands: Strand[]; links: PolymerLink[] };
  diagnostics: Diagnostic[];
} {
  const diagnostics: Diagnostic[] = [];
  const s = text.trim().replace(/\s+/g, '');
  const sections = s.split('$');
  const [polymerPart, connections = ''] = sections;
  if (!polymerPart || !/^(PEPTIDE|RNA|CHEM|BLOB)\d+\{/.test(polymerPart))
    return { diagnostics: [{ text: label('Kein HELM-Text.', 'Not HELM text.') }] };
  const strands: Strand[] = [],
    names = new Map<string, Strand>();
  for (const part of splitTop(polymerPart, '|')) {
    const m = /^([A-Z]+\d+)\{(.*)\}$/.exec(part);
    if (!m) {
      diagnostics.push({
        text: label('HELM-Abschnitt nicht lesbar: ', 'HELM section cannot be read: ') + part.slice(0, 40),
      });
      continue;
    }
    const [, id, body] = m;
    const units = splitTop(body, '.');
    if (HELM_PEPTIDE.test(id)) {
      const start = units[0] === '[ac]',
        end = units.length > 1 && units[units.length - 1] === '[am]',
        core = units.slice(start ? 1 : 0, end ? -1 : undefined);
      const bad = core.findIndex(u => !(u.length === 1 && allowedCodes('peptide').includes(u) && u !== 'X'));
      if (bad >= 0) {
        diagnostics.push({
          position: bad + 1,
          text: label(
            `${id}: unbekannter Baustein ${core[bad]} an Position ${bad + 1}.`,
            `${id}: unknown monomer ${core[bad]} at position ${bad + 1}.`,
          ),
        });
        continue;
      }
      const st = newStrand('peptide', core, id);
      if (start) st.start = true;
      if (end) st.end = true;
      strands.push(st);
      names.set(id, st);
    } else if (HELM_RNA.test(id)) {
      const startP = units[0] === 'P',
        body2 = units.slice(startP ? 1 : 0);
      const read = body2.map(u => /^(R|\[dR\])\(([ACGTU])\)(P?)$/.exec(u));
      const bad = read.findIndex((r, k) => !r || (!r[3] && k < read.length - 1));
      if (bad >= 0) {
        diagnostics.push({
          position: bad + 1,
          text: label(
            `${id}: Baustein ${body2[bad]} an Position ${bad + 1} wird nicht gelesen.`,
            `${id}: monomer ${body2[bad]} at position ${bad + 1} is not read.`,
          ),
        });
        continue;
      }
      const dna = read.every(r => r![1] === '[dR]');
      if (!dna && read.some(r => r![1] === '[dR]')) {
        diagnostics.push({
          text: label(
            `${id}: RNA und DNA in einer Kette werden nicht gelesen.`,
            `${id}: RNA and DNA in one chain are not read.`,
          ),
        });
        continue;
      }
      const kind: BioKind = dna ? 'dna' : 'rna';
      const codes = read.map(r =>
        kind === 'dna' && r![2] === 'U' ? 'T' : kind === 'rna' && r![2] === 'T' ? 'U' : r![2],
      );
      const st = newStrand(kind, codes, id);
      if (startP) st.start = true;
      if (read[read.length - 1]?.[3]) st.end = true;
      strands.push(st);
      names.set(id, st);
    } else
      diagnostics.push({
        text: label(
          `${id}: CHEM- und BLOB-Polymere werden nicht gelesen.`,
          `${id}: CHEM and BLOB polymers are not read.`,
        ),
      });
  }
  const links: PolymerLink[] = [];
  for (const c of connections ? connections.split('|') : []) {
    const m = /^([A-Z]+\d+),([A-Z]+\d+),(\d+):R3-(\d+):R3$/.exec(c);
    const a = m && names.get(m[1]),
      b = m && names.get(m[2]);
    const ia = m ? Number(m[3]) - 1 : -1,
      ib = m ? Number(m[4]) - 1 : -1;
    // Positions count every monomer of the HELM chain, the [ac] start too.
    const off = (st: Strand) => (st.start ? 1 : 0);
    if (
      !m ||
      !a ||
      !b ||
      a.kind !== 'peptide' ||
      b.kind !== 'peptide' ||
      a.codes[ia - off(a)] !== 'C' ||
      b.codes[ib - off(b)] !== 'C'
    ) {
      diagnostics.push({ text: label('Verknüpfung nicht unterstützt: ', 'Connection not supported: ') + c });
      continue;
    }
    links.push({
      id: Math.random().toString(36).slice(2, 10),
      type: 'disulfide',
      a: { strand: a.id, residue: a.ids[ia - off(a)] },
      b: { strand: b.id, residue: b.ids[ib - off(b)] },
    });
  }
  return strands.length ? { polymer: { strands, links }, diagnostics } : { diagnostics };
}

export function writeHelm(p: Polymer): { text: string; lost: Lost } {
  const lost: Lost = [],
    count = { PEPTIDE: 0, RNA: 0 },
    helmId = new Map<string, string>();
  const polymers = p.strands.map(s => {
    const kind = s.kind === 'peptide' ? 'PEPTIDE' : 'RNA',
      id = kind + ++count[kind];
    helmId.set(s.id, id);
    if (s.kind === 'peptide')
      return `${id}{${[...(s.start ? ['[ac]'] : []), ...s.codes, ...(s.end ? ['[am]'] : [])].join('.')}}`;
    const sugar = s.kind === 'dna' ? '[dR]' : 'R';
    const units = s.codes.map(
      (c, i) => `${sugar}(${'ACGTU'.includes(c) ? c : 'N'})${i < s.codes.length - 1 || s.end ? 'P' : ''}`,
    );
    if (s.codes.some(c => !'ACGTU'.includes(c)))
      lost.push(label('mehrdeutige Basen (als N geschrieben)', 'ambiguous bases (written as N)'));
    return `${id}{${[...(s.start ? ['P'] : []), ...units].join('.')}}`;
  });
  if (p.strands.some(s => s.circular)) lost.push(label('ringförmige Ketten', 'circular chains'));
  if (p.features.length) lost.push(label('markierte Bereiche', 'marked regions'));
  if (p.links.some(l => l.type !== 'disulfide'))
    lost.push(label('andere Verknüpfungen als Disulfidbrücken', 'links other than disulfide bridges'));
  const conns = p.links
    .filter(l => l.type === 'disulfide')
    .map(l => {
      const pos = (r: { strand: string; residue: number }) => {
        const s = p.strands.find(x => x.id === r.strand)!;
        return s.ids.indexOf(r.residue) + 1 + (s.start ? 1 : 0);
      };
      return `${helmId.get(l.a.strand)},${helmId.get(l.b.strand)},${pos(l.a)}:R3-${pos(l.b)}:R3`;
    });
  return { text: `${polymers.join('|')}$${conns.join('|')}$$$V2.0`, lost: [...new Set(lost)] };
}

/** What a pasted text is: HELM, FASTA, or plain letters. */
export function readSequenceText(text: string) {
  const t = text.trim();
  if (/^(PEPTIDE|RNA|CHEM|BLOB)\d+\{/.test(t)) return { format: 'helm' as const, ...readHelm(t) };
  if (t.startsWith('>')) return { format: 'fasta' as const, ...readFasta(t) };
  return { format: 'plain' as const, ...readFasta('>\n' + t) };
}
