// Polymers from online data (desktop/online-data.cjs fetches it): a UniProt protein with its regions and disulfide
// bridges, a PDB entry or an AlphaFold model with its coordinates, an ENA nucleotide sequence, an RNAcentral RNA.
// Each keeps where it came from – source, id, version, licence and the day it was fetched – and a predicted model is
// marked as predicted. Pure functions: the window calls them with what the main process returned.
import { label } from '../app-language';
import { documentName, niceTitle, readCoordinates } from './coordinates';
import {
  newId,
  newPolymer,
  newStrand,
  readCodes,
  withStructure,
  type Coordinates,
  type Polymer,
  type Strand,
} from './model';
import { align, identity } from './align';
import { modelsOf } from './structure3d';

const today = () => new Date().toISOString().slice(0, 10);
export async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export type Attachable = {
  polymer: Polymer;
  attachment?: { hash: string; file: { name: string; format: string; size: number; text: string } };
};

// UniProt features with a stretch worth marking in the sequence (types as UniProt names them).
const REGIONS = new Set([
  'Signal',
  'Transit peptide',
  'Propeptide',
  'Chain',
  'Peptide',
  'Domain',
  'Region',
  'Motif',
  'Zinc finger',
  'Transmembrane',
  'Intramembrane',
  'DNA binding',
  'Coiled coil',
  'Repeat',
]);
const FEATURE_DE: Record<string, string> = {
  Signal: 'Signalpeptid',
  'Transit peptide': 'Transitpeptid',
  Propeptide: 'Propeptid',
  Chain: 'Kette',
  Peptide: 'Peptid',
  Domain: 'Domäne',
  Region: 'Bereich',
  Motif: 'Motiv',
  'Zinc finger': 'Zinkfinger',
  Transmembrane: 'Transmembran',
  Intramembrane: 'Intramembran',
  'DNA binding': 'DNA-Bindung',
  'Coiled coil': 'Coiled coil',
  Repeat: 'Wiederholung',
};

export function fromUniprot(r: any): Polymer {
  const p = newPolymer('peptide', `${r.title || r.id} (${r.id})`.slice(0, 160));
  const s = newStrand('peptide', [...r.sequence], r.id);
  s.description = [r.title, r.organism].filter(Boolean).join(' – ');
  p.strands = [s];
  const id = (k: number) => s.ids[k - 1];
  p.features = (r.features as any[])
    .filter(f => REGIONS.has(f.type) && f.end >= f.start)
    .slice(0, 80)
    .map(f => ({
      id: newId(),
      name: (label(FEATURE_DE[f.type] || f.type, f.type) + (f.description ? ': ' + f.description : '')).slice(0, 60),
      strand: s.id,
      from: id(f.start),
      to: id(f.end),
    }));
  // Disulfide bonds: UniProt gives the two cysteines as the start and end of the feature.
  p.links = (r.features as any[])
    .filter(
      f =>
        f.type === 'Disulfide bond' &&
        f.start !== f.end &&
        r.sequence[f.start - 1] === 'C' &&
        r.sequence[f.end - 1] === 'C',
    )
    .slice(0, 200)
    .map(f => ({
      id: newId(),
      type: 'disulfide' as const,
      a: { strand: s.id, residue: id(f.start) },
      b: { strand: s.id, residue: id(f.end) },
    }));
  p.origin = {
    source: 'uniprot',
    id: r.id,
    title: r.title,
    organism: r.organism,
    version: r.version,
    url: r.url,
    license: r.license,
    retrieved: today(),
    note: r.reviewed
      ? label('geprüfter Eintrag (Swiss-Prot)', 'reviewed entry (Swiss-Prot)')
      : label('ungeprüfter Eintrag (TrEMBL)', 'unreviewed entry (TrEMBL)'),
  };
  p.locked = true;
  return p;
}

export function fromNucleic(r: any, kind: 'dna' | 'rna'): Polymer {
  const read = readCodes(kind, r.sequence);
  if ('problem' in read)
    throw Error(
      label(
        `Die Sequenz enthält „${read.problem.char}“ an Position ${read.problem.position}.`,
        `The sequence has “${read.problem.char}” at position ${read.problem.position}.`,
      ),
    );
  const p = newPolymer(kind, `${r.title || r.id} (${r.id})`.slice(0, 160));
  const s = newStrand(kind, read.codes, r.id);
  s.description = r.title;
  p.strands = [s];
  p.view = 'sequence';
  p.origin = {
    source: r.source,
    id: r.id,
    title: r.title,
    url: r.url,
    license: r.license,
    retrieved: today(),
    ...(r.rnaType ? { note: r.rnaType } : {}),
  };
  p.locked = true;
  return p;
}

/** A PDB entry or an AlphaFold model: chains from the coordinates, the file kept once in the project. */
export async function fromCoordinates(r: any): Promise<Attachable> {
  const read = readCoordinates(r.text, r.id + '.cif');
  if ('problem' in read) throw Error(read.problem);
  const predicted = r.source === 'alphafold';
  const first = read.chains[0];
  const p = newPolymer(first.kind, documentName(r.id, r.title || read.title, r.id));
  p.strands = read.chains.map(c => newStrand(c.kind, c.codes, c.chain));
  p.view = '3d';
  const hash = await sha256(r.text);
  const coordinates: Coordinates = {
    key: newId(),
    attachment: hash,
    name: r.id + '.cif',
    format: 'cif',
    source: predicted ? 'alphafold' : 'rcsb',
    id: r.id,
    title: niceTitle(r.title || read.title || ''),
    method: predicted ? label('Vorhersage (AlphaFold)', 'Prediction (AlphaFold)') : r.method || read.method,
    resolution: predicted ? undefined : (r.resolution ?? read.resolution),
    ligands: read.ligands,
    url: r.url,
    license: r.license,
    retrieved: today(),
    ...(r.version ? { version: r.version } : {}),
    chains: read.chains.map((c, i) => ({
      strand: p.strands[i].id,
      chain: c.chain,
      numbers: c.numbers,
      codes: c.codes.join(''),
      gaps: c.gaps,
    })),
  };
  p.structures = [coordinates];
  p.structure = coordinates.key;
  p.locked = true;
  // A prediction belongs to a UniProt sequence: the model must have exactly that sequence.
  if (predicted && r.sequence && first.codes.join('') !== r.sequence)
    p.notes = label(
      'Die Sequenz des Modells weicht von der UniProt-Sequenz ab (z. B. ein Ausschnitt eines langen Proteins).',
      'The sequence of the model differs from the UniProt sequence (for example a part of a long protein).',
    );
  return {
    polymer: p,
    attachment: { hash, file: { name: coordinates.name, format: 'cif', size: r.text.length, text: r.text } },
  };
}

// ——— Confidence of a prediction (pLDDT in the B-factor column of AlphaFold files) ———
export const PLDDT_BANDS = [
  { min: 90, colour: '#0053d6', de: 'sehr hoch (> 90)', en: 'very high (> 90)' },
  { min: 70, colour: '#65cbf3', de: 'gut (70–90)', en: 'confident (70–90)' },
  { min: 50, colour: '#ffdb13', de: 'unsicher (50–70)', en: 'low (50–70)' },
  { min: 0, colour: '#ff7d45', de: 'sehr unsicher (< 50), oft ungeordnet', en: 'very low (< 50), often disordered' },
];
export const plddtColour = (b: number) => (PLDDT_BANDS.find(x => b > x.min) ?? PLDDT_BANDS[3]).colour;

/** The share of residues in each confidence band, from the CA atoms of an mmCIF (B_iso_or_equiv column). */
export function plddtShares(text: string): number[] | undefined {
  const lines = text.split(/\r?\n/);
  const band = (v: number) => {
    const i = PLDDT_BANDS.findIndex(x => v > x.min);
    return i < 0 ? 3 : i;
  };
  // PDB files (ESMFold): the B-factor columns of the Cα atoms.
  if (!/^data_/m.test(text.slice(0, 400))) {
    const counts = [0, 0, 0, 0];
    for (const l of lines)
      if (l.startsWith('ATOM') && l.slice(12, 16).trim() === 'CA') counts[band(Number(l.slice(60, 66)))]++;
    const total = counts.reduce((a, c) => a + c, 0);
    return total ? counts.map(c => c / total) : undefined;
  }
  const start = lines.findIndex((l, i) => l.trim() === 'loop_' && lines[i + 1]?.startsWith('_atom_site.'));
  if (start < 0) return undefined;
  const cols: string[] = [];
  let k = start + 1;
  while (lines[k]?.startsWith('_atom_site.')) cols.push(lines[k++].trim().slice(11));
  const atom = cols.indexOf('label_atom_id'),
    b = cols.indexOf('B_iso_or_equiv');
  if (atom < 0 || b < 0) return undefined;
  const counts = [0, 0, 0, 0];
  for (; k < lines.length && lines[k] && !lines[k].startsWith('#'); k++) {
    const f = lines[k].split(/\s+/);
    if (f[atom] !== 'CA') continue;
    const v = Number(f[b]);
    counts[PLDDT_BANDS.findIndex(x => v > x.min) < 0 ? 3 : PLDDT_BANDS.findIndex(x => v > x.min)]++;
  }
  const total = counts.reduce((a, c) => a + c, 0);
  return total ? counts.map(c => c / total) : undefined;
}

// ——— A structure for the user's own chain ———
/** ESMFold writes its confidence as 0–1; AlphaFold and the colours here use 0–100. */
export function plddtToPercent(pdb: string): string {
  return pdb.replace(/^((?:ATOM {2}|HETATM).{54})(.{6})/gm, (all, head, b) => {
    const v = Number(b);
    return Number.isFinite(v) && v <= 1.0001 ? head + (v * 100).toFixed(2).padStart(6) : all;
  });
}

/** Lays a structure (a file, a PDB entry, an AlphaFold model or an ESMFold prediction) onto a chain of the polymer
 * as a new structure tab: the best matching chain of the file, aligned residue by residue (a residue without a partner
 * in the structure gets no number). The polymer keeps its sequence – a structure of another sequence is allowed, for
 * comparisons, and its identity is kept; an empty chain takes the structure's sequence. The file is stored once in
 * the project. */
export async function structureForStrand(
  p: Polymer,
  strandId: string,
  r: {
    text: string;
    source: 'rcsb' | 'alphafold' | 'esmfold' | 'file';
    id?: string;
    name?: string;
    title?: string;
    method?: string;
    resolution?: number;
    url?: string;
    license?: string;
    version?: number;
    chains?: string[];
    predictor?: 'online' | 'local';
    /** A model of a file with several (NMR); absent: the first. */
    model?: number;
    /** All chains of the file shown on the tab. */
    whole?: boolean;
    label?: string;
    /** The text is a structure already in the project (another chain or model of it): stored as it is. */
    keepText?: boolean;
  },
): Promise<Attachable> {
  const s = p.strands.find(x => x.id === strandId);
  if (!s) throw Error(label('Die Kette ist nicht mehr vorhanden.', 'The chain no longer exists.'));
  const text = r.source === 'esmfold' && !r.keepText ? plddtToPercent(r.text) : r.text;
  const format = /^data_/m.test(text.slice(0, 400)) ? 'cif' : 'pdb';
  const name = r.name || (r.id || (r.source === 'esmfold' ? 'esmfold' : 'structure')) + '.' + format;
  const read = readCoordinates(text, name);
  if ('problem' in read) throw Error(read.problem);
  const candidates = read.chains.filter(c => c.kind === s.kind && (!r.chains?.length || r.chains.includes(c.chain)));
  if (!candidates.length)
    throw Error(
      label(
        'Die Struktur enthält keine Kette dieser Art (z. B. kein Protein).',
        'The structure holds no chain of this kind (e.g. no protein).',
      ),
    );
  // An empty chain takes the sequence of the structure's first chain of its kind.
  const strand: Strand = s.codes.length
    ? s
    : {
        ...s,
        codes: [...candidates[0].codes],
        ids: candidates[0].codes.map((_, i) => i + 1),
        next: candidates[0].codes.length + 1,
      };
  const own = strand.codes.join('');
  let best = { chain: candidates[0], map: [] as number[], identity: -1 };
  for (const c of candidates.slice(0, 12)) {
    const theirs = c.codes.join(''),
      map = align(own, theirs),
      id = identity(own, theirs, map);
    if (id > best.identity) best = { chain: c, map, identity: id };
  }
  const hash = await sha256(text);
  const predicted = r.source === 'alphafold' || r.source === 'esmfold';
  const models = modelsOf(text);
  const coordinates: Coordinates = {
    key: newId(),
    attachment: hash,
    name,
    format,
    source: r.source,
    ...(r.predictor ? { predictor: r.predictor } : {}),
    id: r.id || read.id || undefined,
    // ESMFold names every file “ESMFOLD V1 PREDICTION FOR INPUT”: no title worth showing.
    title: r.source === 'esmfold' ? undefined : niceTitle(r.title || read.title || ''),
    method: predicted
      ? r.source === 'alphafold'
        ? label('Vorhersage (AlphaFold)', 'Prediction (AlphaFold)')
        : label('Vorhersage (ESMFold)', 'Prediction (ESMFold)')
      : r.method || read.method,
    resolution: predicted ? undefined : (r.resolution ?? read.resolution),
    ligands: read.ligands,
    url: r.url,
    license: r.license,
    retrieved: today(),
    identity: Math.round(best.identity * 1000) / 1000,
    ...(r.version ? { version: r.version } : {}),
    ...(models.length > 1 ? { model: models.includes(r.model!) ? r.model : models[0] } : {}),
    ...(r.whole ? { whole: true } : {}),
    ...(r.label ? { label: r.label.slice(0, 60) } : {}),
    chains: [
      {
        strand: s.id,
        chain: best.chain.chain,
        numbers: best.map.map(j => (j >= 0 ? best.chain.numbers[j] : '')),
        codes: own,
        gaps: best.chain.gaps,
      },
    ],
  };
  const base = strand === s ? p : { ...p, strands: p.strands.map(x => (x.id === s.id ? strand : x)) };
  return {
    polymer: withStructure(base, coordinates),
    attachment: { hash, file: { name, format, size: text.length, text } },
  };
}

/** A structure tab brought up to date after the sequence was edited (user's test of 29.11.2026): the same tab (key,
 * name, model) with new coordinates – reloaded from the database, predicted again, or the same file – each of its
 * chains aligned again to the chain's present sequence. */
export async function refreshedStructure(
  p: Polymer,
  c: Coordinates,
  text: string,
  extra: Partial<Coordinates> = {},
): Promise<{ structure: Coordinates; attachment: NonNullable<Attachable['attachment']> }> {
  const read = readCoordinates(text, c.name);
  if ('problem' in read) throw Error(read.problem);
  let identityAll = 1;
  const chains = c.chains.map(x => {
    const strand = p.strands.find(y => y.id === x.strand);
    // The chain of the same name, else the first of the strand's kind (a new prediction names its chain A).
    const chain =
      read.chains.find(y => y.chain === x.chain && (!strand || y.kind === strand.kind)) ??
      read.chains.find(y => !strand || y.kind === strand.kind);
    if (!strand || !chain)
      throw Error(
        label(
          'Die neue Struktur enthält keine passende Kette mehr.',
          'The new structure no longer holds a matching chain.',
        ),
      );
    const own = strand.codes.join(''),
      theirs = chain.codes.join(''),
      map = align(own, theirs);
    identityAll = Math.min(identityAll, identity(own, theirs, map));
    return {
      strand: x.strand,
      chain: chain.chain,
      numbers: map.map(j => (j >= 0 ? chain.numbers[j] : '')),
      codes: own,
      gaps: chain.gaps,
    };
  });
  const hash = await sha256(text);
  const models = modelsOf(text);
  const structure: Coordinates = {
    ...c,
    ...extra,
    attachment: hash,
    exported: hash === c.attachment ? c.exported : false,
    retrieved: today(),
    ligands: read.ligands,
    identity: Math.round(identityAll * 1000) / 1000,
    chains,
  };
  if (models.length > 1) structure.model = models.includes(c.model!) ? c.model : models[0];
  else delete structure.model;
  return { structure, attachment: { hash, file: { name: c.name, format: c.format, size: text.length, text } } };
}
