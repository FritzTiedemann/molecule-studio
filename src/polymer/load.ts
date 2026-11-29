// A file chosen with “Datei …” (New polymer, or Load inside the editor): a structure (PDB, mmCIF – with 3D) or a
// sequence (FASTA, HELM, plain letters). One molecule per document (user's test 28.11.2026): a structure keeps all its
// chains (a complex is one molecule); a sequence file with several records gives one document per record.
import { label } from '../app-language';
import { documentName, niceTitle, readCoordinates } from './coordinates';
import { readSequenceText, strandsFrom } from './formats';
import { newId, newPolymer, newStrand, type BioKind, type Polymer } from './model';
import { sha256, type Attachable } from './online';

export type Loaded = { made: Attachable[]; notes: string[] };

/** kind: the kind letters are read as (FASTA letters can be a peptide or DNA). */
export async function fromFile(f: { name: string; text: string; size: number }, kind: BioKind): Promise<Loaded> {
  const looksLikeCoordinates =
    /^(ATOM |HETATM|HEADER|data_)/m.test(f.text.slice(0, 20000)) || /\.(pdb|ent|cif|mmcif)$/i.test(f.name);
  if (looksLikeCoordinates) {
    const r = readCoordinates(f.text, f.name);
    if ('problem' in r) throw Error(r.problem);
    const hash = await sha256(f.text);
    const doc = newPolymer(r.chains[0].kind, documentName(r.id, r.title, f.name));
    doc.strands = r.chains.map(c => newStrand(c.kind, c.codes, c.chain));
    doc.view = '3d';
    doc.structures = [
      {
        key: newId(),
        attachment: hash,
        name: f.name,
        format: r.format,
        source: 'file',
        id: r.id,
        title: r.title && niceTitle(r.title),
        method: r.method,
        resolution: r.resolution,
        ligands: r.ligands,
        chains: r.chains.map((c, i) => ({
          strand: doc.strands[i].id,
          chain: c.chain,
          numbers: c.numbers,
          codes: c.codes.join(''),
          gaps: c.gaps,
        })),
      },
    ];
    doc.structure = doc.structures[0].key;
    return {
      made: [
        { polymer: doc, attachment: { hash, file: { name: f.name, format: r.format, size: f.size, text: f.text } } },
      ],
      notes:
        r.models > 1
          ? [
              label(
                `${r.models} Modelle in der Datei, das erste wird gezeigt.`,
                `${r.models} models in the file, the first is shown.`,
              ),
            ]
          : [],
    };
  }
  const read = readSequenceText(f.text);
  const notes = read.diagnostics.map(
    d => ('record' in d && d.record ? label('Eintrag ', 'Record ') + d.record + ': ' : '') + d.text,
  );
  let docs: Polymer[] = [];
  if (read.format === 'helm') {
    if (!read.polymer) throw Error(notes.join(' ') || label('HELM nicht lesbar.', 'HELM cannot be read.'));
    docs = read.polymer.strands.map(s => ({
      ...newPolymer(s.kind, f.name.replace(/\.[^.]+$/, '') + (read.polymer!.strands.length > 1 ? ' ' + s.name : '')),
      strands: [s],
      links: read.polymer!.links.filter(l => l.a.strand === s.id && l.b.strand === s.id),
    }));
  } else {
    const made = strandsFrom(read.records, kind);
    notes.push(...made.diagnostics.map(d => (d.record ? label('Eintrag ', 'Record ') + d.record + ': ' : '') + d.text));
    docs = made.strands.map((s, i) => ({
      ...newPolymer(
        kind,
        (s.description || f.name.replace(/\.[^.]+$/, '') + (made.strands.length > 1 ? ' ' + (i + 1) : '')).slice(0, 80),
      ),
      strands: [s],
    }));
  }
  if (!docs.length)
    throw Error(label('In der Datei wurde keine Sequenz gefunden.', 'No sequence was found in the file.'));
  return { made: docs.map(polymer => ({ polymer })), notes };
}
