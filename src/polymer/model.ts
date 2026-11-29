// The polymer editor's documents (since 5.8.0): a third kind of drawing besides molecules and schemes, kept in
// Project.polymers. A polymer is either a biopolymer – one or more chains (strands) of residues: peptide or protein,
// DNA or RNA – or a synthetic polymer described by its repeat units. Nothing here is an atom graph: residues and repeat
// units are building blocks, so a chain may be thousands long; short parts can be opened as a molecule (atoms.ts).
//
// Each residue has a stable number (Strand.ids), so links (disulfide bridges, cross-links) and features keep pointing
// at the same residue when residues are inserted or removed before it. Positions shown to the user (1, 2, 3 …) are
// only the order in the chain.
import libraryData from './library.json';
import { label } from '../app-language';
import { pairTable, structureInsert, structureRemove } from './structure';

export type PolymerType = 'peptide' | 'dna' | 'rna' | 'synthetic';
export type BioKind = 'peptide' | 'dna' | 'rna';
export type Strand = {
  id: string;
  name: string;
  kind: BioKind;
  /** One code per residue: the one-letter code (IUPAC; ambiguity codes such as N or R are kept as typed). */
  codes: string[];
  /** The residues' stable numbers, as many as codes. */
  ids: number[];
  /** The next free residue number. */
  next: number;
  /** Peptide: N-acetyl (start) and C-amide (end); DNA and RNA: a 5′- (start) or 3′-phosphate (end). */
  start?: boolean;
  end?: boolean;
  /** A cyclic peptide (head to tail) or a circular DNA (plasmid). */
  circular?: boolean;
  /** The description line of an imported FASTA record. */
  description?: string;
  /** RNA or a single DNA strand: its secondary structure in dot-bracket notation, as long as codes (structure.ts). */
  structure?: string;
};
export type ResidueRef = { strand: string; residue: number };
export type PolymerLink = { id: string; type: 'disulfide' | 'crosslink'; a: ResidueRef; b: ResidueRef; note?: string };
export type Feature = { id: string; name: string; strand: string; from: number; to: number };
export type Arrangement = 'homo' | 'alternating' | 'block' | 'statistical';
export type RepeatSpec = { unit: string; count?: number | null; fraction?: number | null };
export type Tacticity = 'unknown' | 'atactic' | 'isotactic' | 'syndiotactic';
export type Distribution = {
  /** number: amounts are numbers of chains (mol); mass: amounts are masses (g) of each fraction. */
  basis: 'number' | 'mass';
  rows: { M: number; amount: number }[];
  /** assumed: an example the user made up; measured: from a measurement (method in note). */
  source: 'assumed' | 'measured';
  note?: string;
};
export type Measurement = {
  id: string;
  property: string;
  value: string;
  unit: string;
  method: string;
  conditions: string;
  source: string;
};
export type Synthetic = {
  arrangement: Arrangement;
  units: RepeatSpec[];
  /** Number of repeats (homo, alternating: pairs, statistical: units); null when not known. */
  n: number | null;
  /** End group ids (library.json ends), or 'unknown'. */
  start: string;
  end: string;
  tacticity: Tacticity;
  distribution?: Distribution;
  measurements?: Measurement[];
  /** Repeat units the user made (since the 28.11.2026 test): kept in the document that uses them. */
  custom?: LibraryUnit[];
};
/** Coordinates imported for a polymer: the file (a project attachment), where it came from, and which chain of the
 * file each strand is, with the file's residue numbers and the codes as imported (to notice later edits). */
export type Coordinates = {
  /** Its key among the polymer's structures (since the user's test of 28.11.2026: several structures as tabs). */
  key: string;
  /** The name on its tab (the user may rename it). */
  label?: string;
  /** Saved as a file once: closing its tab then needs no question. */
  exported?: boolean;
  attachment: string;
  name: string;
  format: 'pdb' | 'cif';
  /** file: opened from disk; rcsb: an experimental PDB entry; alphafold: a predicted model (AlphaFold DB);
   * esmfold: predicted by ESMFold (online at the ESM Atlas or with the local model). */
  source: 'file' | 'rcsb' | 'alphafold' | 'esmfold';
  /** esmfold: where it ran – 'online' (ESM Atlas API) or 'local' (the downloaded model). */
  predictor?: 'online' | 'local';
  /** Found by a sequence search: the identity (0–1) of the structure's chain to this polymer's sequence. */
  identity?: number;
  url?: string;
  license?: string;
  /** Date of the download (YYYY-MM-DD). */
  retrieved?: string;
  /** Model version of a prediction. */
  version?: number;
  id?: string;
  title?: string;
  method?: string;
  resolution?: number;
  ligands?: string[];
  /** A file with several models (an NMR ensemble): the one model this tab shows (user's test of 29.11.2026 – the
   * ensemble drawn on top of each other made no sense). Absent: the first model. */
  model?: number;
  /** Show every chain of the file, not only the one belonging to this polymer (a tab opened as “whole file”). */
  whole?: boolean;
  chains: { strand: string; chain: string; numbers: string[]; codes: string; gaps: [string, string][] }[];
};
/** Where a polymer's sequence came from when it was fetched online (UniProt, ENA, RNAcentral). */
export type Origin = {
  source: 'uniprot' | 'ena' | 'rnacentral';
  id: string;
  title?: string;
  organism?: string;
  version?: number;
  url: string;
  license: string;
  retrieved: string;
  note?: string;
};
export type PolymerView = 'sequence' | 'topology' | 'ladder' | 'symbols' | 'structure' | '3d' | 'analysis';
export const VIEWS: PolymerView[] = ['sequence', 'topology', 'ladder', 'symbols', 'structure', '3d', 'analysis'];
export type Polymer = {
  id: string;
  name: string;
  folderId?: string;
  /** Version of this model (1 since 5.8.0). */
  model: 1;
  type: PolymerType;
  strands: Strand[];
  links: PolymerLink[];
  features: Feature[];
  synthetic?: Synthetic;
  /** DNA: shown and counted as a double strand; the second strand is the exact complement of each strand. */
  double?: boolean;
  view?: PolymerView;
  /** Structures of the polymer (measured, predicted or from files), each on a tab of the 3D view. */
  structures?: Coordinates[];
  /** The structure shown (its key). */
  structure?: string;
  origin?: Origin;
  notes?: string;
  /** Opened straight from a database (user's test of 29.11.2026): the sequence is protected from editing until the
   * user allows it, so that the entry is not changed by accident. */
  locked?: boolean;
  [key: string]: any;
};

export type LibraryUnit = (typeof libraryData.units)[number] & { stereo?: boolean; cip?: string; ends?: string[] };
export type LibraryEnd = (typeof libraryData.ends)[number];
export const LIBRARY = libraryData as { version: number; units: LibraryUnit[]; ends: LibraryEnd[] };
/** The user's own repeat units of every polymer read so far (ids are random, so they never clash). */
const customUnits = new Map<string, LibraryUnit>();
export const registerUnits = (units?: LibraryUnit[]) => units?.forEach(u => customUnits.set(u.id, u));
export const unitById = (id: string) => LIBRARY.units.find(u => u.id === id) ?? customUnits.get(id);
/** A user's unit as stored: checked fields only (it came from a file). */
export function checkCustomUnit(u: any): LibraryUnit | null {
  if (!u || typeof u !== 'object' || typeof u.id !== 'string' || !/^u-[a-z0-9]{4,16}$/.test(u.id)) return null;
  if (typeof u.smiles !== 'string' || !u.smiles || u.smiles.length > 400) return null;
  if (typeof u.formula !== 'string' || !/^(?:[A-Z][a-z]?\d*)+$/.test(u.formula)) return null;
  const text = (v: any, max: number) => String(v ?? '').slice(0, max);
  return {
    id: u.id,
    abbr: text(u.abbr, 12) || '?',
    de: text(u.de, 80),
    en: text(u.en || u.de, 80),
    smiles: u.smiles,
    formula: u.formula,
    monomer: { de: text(u.monomer?.de, 80), en: text(u.monomer?.en, 80) },
    kind: 'custom',
    ...(u.stereo ? { stereo: true } : {}),
  } as LibraryUnit;
}
export const endById = (id: string) => LIBRARY.ends.find(e => e.id === id);

export const AMINO = 'ACDEFGHIKLMNPQRSTVWY';
/** Peptide codes beyond the 20: X unknown (blocks the formula, not the sequence). */
export const AMINO_EXTRA = 'X';
export const NUCLEIC_AMBIGUOUS = 'RYSWKMBDHVN';
// Full names for the tooltips (user's request 29.11.2026: hovering an amino acid names it in full): German, English,
// three-letter code.
const AMINO_NAMES: Record<string, [string, string, string]> = {
  A: ['Alanin', 'Alanine', 'Ala'],
  R: ['Arginin', 'Arginine', 'Arg'],
  N: ['Asparagin', 'Asparagine', 'Asn'],
  D: ['Asparaginsäure (Aspartat)', 'Aspartic acid (aspartate)', 'Asp'],
  C: ['Cystein', 'Cysteine', 'Cys'],
  Q: ['Glutamin', 'Glutamine', 'Gln'],
  E: ['Glutaminsäure (Glutamat)', 'Glutamic acid (glutamate)', 'Glu'],
  G: ['Glycin', 'Glycine', 'Gly'],
  H: ['Histidin', 'Histidine', 'His'],
  I: ['Isoleucin', 'Isoleucine', 'Ile'],
  L: ['Leucin', 'Leucine', 'Leu'],
  K: ['Lysin', 'Lysine', 'Lys'],
  M: ['Methionin', 'Methionine', 'Met'],
  F: ['Phenylalanin', 'Phenylalanine', 'Phe'],
  P: ['Prolin', 'Proline', 'Pro'],
  S: ['Serin', 'Serine', 'Ser'],
  T: ['Threonin', 'Threonine', 'Thr'],
  W: ['Tryptophan', 'Tryptophan', 'Trp'],
  Y: ['Tyrosin', 'Tyrosine', 'Tyr'],
  V: ['Valin', 'Valine', 'Val'],
  X: ['unbekannte oder modifizierte Aminosäure', 'unknown or modified amino acid', 'Xaa'],
};
const BASE_NAMES: Record<string, [string, string]> = {
  A: ['Adenin', 'Adenine'],
  C: ['Cytosin', 'Cytosine'],
  G: ['Guanin', 'Guanine'],
  T: ['Thymin', 'Thymine'],
  U: ['Uracil', 'Uracil'],
  N: ['beliebige Base (N)', 'any base (N)'],
};
/** The full name of a residue: “Alanin (Ala)”, “Guanin”; an ambiguity code is named as such. */
export function residueName(kind: BioKind, code: string): string {
  if (kind === 'peptide') {
    const a = AMINO_NAMES[code];
    return a ? `${label(a[0], a[1])} (${a[2]})` : code;
  }
  const b = BASE_NAMES[code];
  return b ? label(b[0], b[1]) : label(`mehrdeutige Base (${code})`, `ambiguous base (${code})`);
}
export const MAX_RESIDUES = 200000,
  MAX_STRANDS = 64,
  MAX_LINKS = 20000;

const rid = () => Math.random().toString(36).slice(2, 10);
export const newId = rid;

/** The codes a chain of this kind may hold (upper case). */
export function allowedCodes(kind: BioKind): string {
  return kind === 'peptide' ? AMINO + AMINO_EXTRA : (kind === 'dna' ? 'ACGT' : 'ACGU') + NUCLEIC_AMBIGUOUS;
}

export function newStrand(kind: BioKind, codes: string[] = [], name = ''): Strand {
  return {
    id: rid(),
    name: name || (kind === 'peptide' ? 'A' : kind === 'dna' ? 'DNA' : 'RNA'),
    kind,
    codes: [...codes],
    ids: codes.map((_, i) => i + 1),
    next: codes.length + 1,
  };
}

export function newSynthetic(unit = 'pe'): Synthetic {
  const u = unitById(unit);
  return {
    arrangement: 'homo',
    units: [{ unit }],
    n: null,
    start: u?.ends?.[0] || 'h',
    end: u?.ends?.[1] || 'h',
    tacticity: u?.stereo ? 'unknown' : 'atactic',
  };
}

/** A new polymer document of a type; example: with the type's example content instead of empty. */
export function newPolymer(type: PolymerType, name: string, example = false): Polymer {
  const base = { id: rid(), name, model: 1 as const, type, strands: [], links: [], features: [] } as Polymer;
  if (type === 'synthetic') return { ...base, synthetic: newSynthetic('pe'), view: 'topology' };
  const codes = !example
    ? []
    : type === 'peptide'
      ? [...'DRVYIHPF'] // angiotensin II
      : type === 'dna'
        ? [...'ATGGCTAGCTAA']
        : [...'GGGAAACUUCGGUUUCCC'];
  const strand = newStrand(type, codes, type === 'peptide' ? 'A' : type === 'dna' ? 'DNA' : 'RNA');
  // The RNA example is a hairpin: a stem of six pairs round a loop of six bases.
  if (type === 'rna' && example) strand.structure = '((((((......))))))';
  return {
    ...base,
    strands: [strand],
    double: type === 'dna' && example,
    view: type === 'dna' && example ? 'symbols' : type === 'rna' && example ? 'structure' : 'sequence',
  };
}

// ——— Reading a stored polymer ———
const bad = (de: string, en: string) =>
  Error(label('Polymer nicht lesbar: ', 'Polymer cannot be read: ') + label(de, en));
/** Checks a polymer read from a file and fills in what older or partial data leave out. Throws when unreadable. */
export function normalizePolymer(raw: any): Polymer {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) throw bad('keine Kennung', 'no id');
  if (!['peptide', 'dna', 'rna', 'synthetic'].includes(raw.type))
    throw bad('unbekannte Art ' + raw.type, 'unknown type ' + raw.type);
  if (raw.model !== undefined && raw.model !== 1)
    throw bad('neuere Modellversion ' + raw.model, 'newer model version ' + raw.model);
  const p: Polymer = {
    ...raw,
    model: 1,
    name: String(raw.name || '').slice(0, 160) || 'Polymer',
    strands: Array.isArray(raw.strands) ? raw.strands : [],
    links: Array.isArray(raw.links) ? raw.links : [],
    features: Array.isArray(raw.features) ? raw.features : [],
  };
  if (p.strands.length > MAX_STRANDS) throw bad('zu viele Ketten', 'too many chains');
  if (p.links.length > MAX_LINKS) throw bad('zu viele Verknüpfungen', 'too many links');
  const strandIds = new Set<string>();
  for (const s of p.strands) {
    if (!s || typeof s.id !== 'string' || strandIds.has(s.id))
      throw bad('Kette ohne eindeutige Kennung', 'chain without a unique id');
    strandIds.add(s.id);
    if (!['peptide', 'dna', 'rna'].includes(s.kind)) throw bad('Kette unbekannter Art', 'chain of unknown kind');
    if (!Array.isArray(s.codes) || !Array.isArray(s.ids) || s.codes.length !== s.ids.length)
      throw bad(
        'Kette ' + s.name + ': Bausteine und Nummern passen nicht zusammen',
        'chain ' + s.name + ': residues and numbers do not match',
      );
    if (s.codes.length > MAX_RESIDUES)
      throw bad('Kette ' + s.name + ' ist zu lang', 'chain ' + s.name + ' is too long');
    const allowed = allowedCodes(s.kind);
    const seen = new Set<number>();
    s.codes.forEach((c, i) => {
      if (typeof c !== 'string' || c.length !== 1 || !allowed.includes(c))
        throw bad(`Kette ${s.name}, Position ${i + 1}: ${c}`, `chain ${s.name}, position ${i + 1}: ${c}`);
      const id = s.ids[i];
      if (!Number.isInteger(id) || id < 1 || seen.has(id))
        throw bad('Kette ' + s.name + ': doppelte Nummer', 'chain ' + s.name + ': duplicate number');
      seen.add(id);
    });
    s.next = Math.max(Number(s.next) || 1, ...s.ids.map(i => i + 1), 1);
    // A structure that does not fit the sequence cannot be placed: it is dropped, the sequence stays.
    if (
      s.structure !== undefined &&
      (typeof s.structure !== 'string' || s.structure.length !== s.codes.length || !('pairs' in pairTable(s.structure)))
    )
      delete s.structure;
    s.name = String(s.name || '').slice(0, 80) || 'Kette';
    // A ring has no ends (older documents could hold both); RNA is linear here.
    if (s.kind === 'rna') s.circular = false;
    if (s.circular) s.start = s.end = false;
  }
  const exists = (r: ResidueRef) => p.strands.find(s => s.id === r?.strand)?.ids.includes(r.residue);
  p.links = p.links.filter(l => l && exists(l.a) && exists(l.b) && ['disulfide', 'crosslink'].includes(l.type));
  p.features = p.features.filter(f => {
    const s = p.strands.find(x => x.id === f?.strand);
    return s && s.ids.includes(f.from) && s.ids.includes(f.to) && typeof f.name === 'string';
  });
  if (p.type === 'synthetic') {
    const sy = p.synthetic;
    if (sy && sy.custom !== undefined) {
      sy.custom = (Array.isArray(sy.custom) ? sy.custom : []).map(checkCustomUnit).filter(Boolean) as LibraryUnit[];
      registerUnits(sy.custom);
    }
    if (!sy || !Array.isArray(sy.units) || !sy.units.length) p.synthetic = newSynthetic();
    else {
      if (!['homo', 'alternating', 'block', 'statistical'].includes(sy.arrangement)) sy.arrangement = 'homo';
      for (const u of sy.units)
        if (!unitById(u.unit)) throw bad('unbekannte Wiederholungseinheit ' + u.unit, 'unknown repeat unit ' + u.unit);
      if (sy.n !== null && !(Number.isInteger(sy.n) && sy.n >= 1 && sy.n <= 1e7)) sy.n = null;
      if (sy.start !== 'unknown' && !endById(sy.start)) sy.start = 'unknown';
      if (sy.end !== 'unknown' && !endById(sy.end)) sy.end = 'unknown';
      if (!['unknown', 'atactic', 'isotactic', 'syndiotactic'].includes(sy.tacticity)) sy.tacticity = 'unknown';
    }
  }
  // 5.8 test builds had two 3D views (helix, model3d); both are now the one 3D view.
  if ((p.view as string) === 'helix' || (p.view as string) === 'model3d') p.view = '3d';
  if (p.view && !VIEWS.includes(p.view)) delete p.view;
  // One molecule per document (user's test 28.11.2026): a biopolymer always has its chain, even when it is empty.
  if (p.type !== 'synthetic' && !p.strands.length) p.strands = [newStrand(p.type as BioKind)];
  // 5.8 test builds kept one structure in `coordinates`.
  if (p.coordinates && !p.structures) p.structures = [p.coordinates];
  delete p.coordinates;
  if (p.structures !== undefined) {
    p.structures = (Array.isArray(p.structures) ? p.structures : [])
      .filter(c => c && typeof c.attachment === 'string' && Array.isArray(c.chains))
      .slice(0, 50)
      .map(c => ({
        ...c,
        key: typeof c.key === 'string' && c.key ? c.key : rid(),
        label: typeof c.label === 'string' ? c.label.slice(0, 60) : undefined,
        chains: c.chains.filter(x => x && p.strands.some(s => s.id === x.strand) && Array.isArray(x.numbers)),
      }));
    if (!p.structures.length) delete p.structures;
  }
  if (p.structure && !p.structures?.some(c => c.key === p.structure)) delete p.structure;
  return p;
}

// ——— Structures ———
export const structuresOf = (p: Polymer): Coordinates[] => p.structures || [];
/** The structure on the open tab (the chosen one, else the first). */
export const activeStructure = (p: Polymer): Coordinates | undefined =>
  structuresOf(p).find(c => c.key === p.structure) ?? structuresOf(p)[0];
/** The name of a structure's tab. */
export function structureLabel(c: Coordinates): string {
  if (c.label) return c.label;
  const model = c.model && c.model > 1 ? ' · ' + label('Modell ', 'model ') + c.model : '';
  if (c.source === 'rcsb') return 'PDB ' + (c.id && c.id.length <= 8 ? c.id : c.name.replace(/\.\w+$/, '')) + model;
  if (c.source === 'file') return c.name + model;
  if (c.source === 'alphafold') return 'AlphaFold';
  if (c.source === 'esmfold') return c.predictor === 'local' ? label('ESMFold (lokal)', 'ESMFold (local)') : 'ESMFold';
  return c.name;
}
/** Adds a structure and shows it. */
export function withStructure(p: Polymer, c: Coordinates): Polymer {
  return { ...p, structures: [...structuresOf(p), c], structure: c.key, view: '3d' };
}

// ——— Editing (pure: each returns a changed copy) ———
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export const strandOf = (p: Polymer, id: string) => {
  const s = p.strands.find(x => x.id === id);
  if (!s) throw Error(label('Die Kette ist nicht mehr vorhanden.', 'The chain no longer exists.'));
  return s;
};

/** Upper-case codes for a kind; T and U swapped to the kind's. Returns the codes or the first wrong character. */
export function readCodes(
  kind: BioKind,
  text: string,
): { codes: string[] } | { problem: { char: string; position: number } } {
  const allowed = allowedCodes(kind),
    out: string[] = [];
  let position = 0;
  for (const ch of text) {
    if (/[\s\d]/.test(ch)) continue;
    position++;
    let c = ch.toUpperCase();
    if (kind === 'dna' && c === 'U') c = 'T';
    if (kind === 'rna' && c === 'T') c = 'U';
    if (!allowed.includes(c)) return { problem: { char: ch, position } };
    out.push(c);
  }
  return { codes: out };
}

/** Inserts codes before index `at` (0 … length). */
export function insertCodes(p: Polymer, strandId: string, at: number, codes: string[]): Polymer {
  const next = copy(p),
    s = strandOf(next, strandId);
  if (s.codes.length + codes.length > MAX_RESIDUES)
    throw Error(label('Die Kette würde zu lang.', 'The chain would be too long.'));
  const k = Math.max(0, Math.min(at, s.codes.length));
  const ids = codes.map((_, i) => s.next + i);
  if (s.structure !== undefined) s.structure = structureInsert(s.structure, k, codes.length);
  s.codes.splice(k, 0, ...codes);
  s.ids.splice(k, 0, ...ids);
  s.next += codes.length;
  return next;
}

/** The links and features that touch residues from index `from` to `to` (inclusive). */
export function touched(p: Polymer, strandId: string, from: number, to: number) {
  const s = strandOf(p, strandId),
    gone = new Set(s.ids.slice(from, to + 1)),
    hit = (r: ResidueRef) => r.strand === strandId && gone.has(r.residue);
  return {
    links: p.links.filter(l => hit(l.a) || hit(l.b)),
    features: p.features.filter(f => f.strand === strandId && (gone.has(f.from) || gone.has(f.to))),
  };
}

/** Removes residues from index `from` to `to` (inclusive) and the links on them; features shrink to what is left. */
export function removeRange(p: Polymer, strandId: string, from: number, to: number): Polymer {
  const next = copy(p),
    s = strandOf(next, strandId),
    a = Math.max(0, Math.min(from, to)),
    b = Math.min(s.codes.length - 1, Math.max(from, to));
  if (b < a) return next;
  const gone = new Set(s.ids.slice(a, b + 1)),
    hit = (r: ResidueRef) => r.strand === strandId && gone.has(r.residue);
  next.links = next.links.filter(l => !hit(l.a) && !hit(l.b));
  const old = [...s.ids];
  if (s.structure !== undefined) s.structure = structureRemove(s.structure, a, b);
  s.codes.splice(a, b - a + 1);
  s.ids.splice(a, b - a + 1);
  // A feature whose first or last residue goes keeps the residues of its stretch that stay; none left: it goes.
  next.features = next.features.flatMap(f => {
    if (f.strand !== strandId || (!gone.has(f.from) && !gone.has(f.to))) return [f];
    const rest = old.slice(old.indexOf(f.from), old.indexOf(f.to) + 1).filter(id => !gone.has(id));
    return rest.length ? [{ ...f, from: rest[0], to: rest[rest.length - 1] }] : [];
  });
  return next;
}

/** Replaces the residues from `from` to `to` (inclusive) with codes, keeping links on residues that stay. */
export function replaceRange(p: Polymer, strandId: string, from: number, to: number, codes: string[]): Polymer {
  return insertCodes(removeRange(p, strandId, from, to), strandId, Math.min(from, to), codes);
}

export function addLink(p: Polymer, type: PolymerLink['type'], a: ResidueRef, b: ResidueRef): Polymer {
  const next = copy(p);
  const code = (r: ResidueRef) => {
    const s = strandOf(next, r.strand),
      i = s.ids.indexOf(r.residue);
    if (i < 0) throw Error(label('Der Baustein ist nicht mehr vorhanden.', 'The residue no longer exists.'));
    return s.codes[i];
  };
  if (a.strand === b.strand && a.residue === b.residue)
    throw Error(
      label('Ein Baustein kann nicht mit sich selbst verknüpft werden.', 'A residue cannot be linked to itself.'),
    );
  if (type === 'disulfide' && (code(a) !== 'C' || code(b) !== 'C'))
    throw Error(
      label('Eine Disulfidbrücke verbindet zwei Cysteine (C).', 'A disulfide bridge joins two cysteines (C).'),
    );
  const busy = (r: ResidueRef) =>
    next.links.some(
      l => l.type === 'disulfide' && [l.a, l.b].some(x => x.strand === r.strand && x.residue === r.residue),
    );
  if (type === 'disulfide' && (busy(a) || busy(b)))
    throw Error(
      label('Dieses Cystein ist schon in einer Disulfidbrücke.', 'This cysteine is already in a disulfide bridge.'),
    );
  next.links.push({ id: rid(), type, a, b });
  return next;
}

/** The index of a residue in its strand, or −1. */
export const indexOf = (p: Polymer, r: ResidueRef) =>
  p.strands.find(s => s.id === r.strand)?.ids.indexOf(r.residue) ?? -1;
