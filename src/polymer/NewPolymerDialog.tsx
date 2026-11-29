// “New polymer”: the kind (synthetic polymer, peptide/protein, DNA, RNA) and how it starts – empty, with an example,
// from pasted text (FASTA, HELM, letters), from a file (structure or sequence) or from an online search. The kind is
// chosen here, so FASTA letters that could be a peptide as well as DNA are read as what the user picked. One molecule
// per document (user's test 28.11.2026): several records become several documents, said beforehand.
import { useMemo, useState } from 'react';
import { CompactDialog } from '../CompactDialog';
import { label as t } from '../app-language';
import { store } from '../store';
import { newPolymer, type BioKind, type PolymerType } from './model';
import { readSequenceText, strandsFrom } from './formats';
import { fromFile, type Loaded } from './load';
import { OnlineSearch } from './OnlineSearch';

const KINDS: { id: PolymerType; title: () => string; text: () => string; example: () => string }[] = [
  {
    id: 'synthetic',
    title: () => t('Kunststoff (synthetisches Polymer)', 'Plastic (synthetic polymer)'),
    text: () =>
      t('Wiederholungseinheit, Endgruppen, n, Mn/Mw, 3D-Kettenstück', 'Repeat unit, end groups, n, Mn/Mw, 3D stretch'),
    example: () => t('Polyethylen', 'Polyethylene'),
  },
  {
    id: 'peptide',
    title: () => t('Peptid / Protein', 'Peptide / protein'),
    text: () => t('Sequenz, Brücken, pI, Analysen, 3D-Struktur', 'Sequence, bridges, pI, analyses, 3D structure'),
    example: () => t('Angiotensin II', 'Angiotensin II'),
  },
  {
    id: 'dna',
    title: () => 'DNA',
    text: () => t('Doppelstrang, GC, Tm, Leseraster, 3D-Helix', 'Double strand, GC, Tm, reading frames, 3D helix'),
    example: () => t('Kurzes Gen-Stück', 'Short gene fragment'),
  },
  {
    id: 'rna',
    title: () => 'RNA',
    text: () => t('Sekundärstruktur, GC, Übersetzung, 3D', 'Secondary structure, GC, translation, 3D'),
    example: () => t('Haarnadel', 'Hairpin'),
  },
];

export function NewPolymerDialog({
  folderId,
  onClose,
  onError,
}: {
  folderId?: string;
  onClose: () => void;
  onError: (e: unknown) => void;
}) {
  const [type, setType] = useState<PolymerType>('peptide');
  const [start, setStart] = useState<'empty' | 'example' | 'text' | 'file' | 'online'>('example');
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; loaded: Loaded } | null>(null);
  const pickFile = async () => {
    try {
      const f = await window.studio.readMacromolecule();
      if (!f) return;
      setFile({ name: f.name, loaded: await fromFile(f, (type === 'synthetic' ? 'peptide' : type) as BioKind) });
    } catch (e) {
      onError(e);
    }
  };
  const read = useMemo(() => {
    if (start !== 'text' || !text.trim() || type === 'synthetic') return undefined;
    const r = readSequenceText(text);
    if (r.format === 'helm')
      return {
        strands: r.polymer?.strands || [],
        links: r.polymer?.links || [],
        diagnostics: r.diagnostics,
        other: r.polymer?.strands.filter(s => s.kind !== type).map(s => s.name) || [],
      };
    const records = 'records' in r ? r.records : [];
    const made = strandsFrom(records, type as BioKind);
    return {
      strands: made.strands,
      links: [],
      diagnostics: [...r.diagnostics, ...made.diagnostics],
      other: records
        .filter(x => x.kind && x.kind !== type && !x.ambiguous)
        .map((x, i) => x.description || t('Eintrag ', 'Record ') + (i + 1)),
    };
  }, [start, text, type]);
  const create = () => {
    try {
      if (start === 'file') {
        if (!file) throw Error(t('Zuerst eine Datei wählen.', 'Choose a file first.'));
        for (const m of file.loaded.made) store.addPolymer(m.polymer, folderId, m.attachment);
        onClose();
        return;
      }
      const kind = KINDS.find(k => k.id === type)!;
      if (start === 'text') {
        if (!read?.strands.length)
          throw Error(t('Im Text wurde keine Kette gefunden.', 'No chain was found in the text.'));
        if (read.other.length)
          throw Error(
            t('Diese Einträge sehen nach einer anderen Art aus: ', 'These records look like another kind: ') +
              read.other.join(', '),
          );
        // One document per chain; a bridge stays with the chain it lies in.
        read.strands.forEach((s, i) => {
          const doc = newPolymer(
            type,
            (s.description || t('Neues Polymer', 'New polymer') + (read.strands.length > 1 ? ' ' + (i + 1) : '')).slice(
              0,
              80,
            ),
          );
          doc.strands = [s];
          doc.links = read.links.filter(l => l.a.strand === s.id && l.b.strand === s.id);
          store.addPolymer(doc, folderId);
        });
        onClose();
        return;
      }
      const name = start === 'example' ? kind.example() : t('Neues Polymer', 'New polymer') + ' (' + kind.title() + ')';
      store.addPolymer(newPolymer(type, name, start === 'example'), folderId);
      onClose();
    } catch (e) {
      onError(e);
    }
  };
  const online = start === 'online' && type !== 'synthetic';
  return (
    <CompactDialog label={t('Neues Polymer', 'New polymer')} onClose={onClose} wide={online}>
      <form
        className="library-dialog poly-new"
        onSubmit={e => {
          e.preventDefault();
          create();
        }}
      >
        <h2>{t('Neues Polymer', 'New polymer')}</h2>
        {/* For a file or an online entry the kind comes from what is found: the kinds shrink to one line. */}
        <div
          className={'poly-kinds' + (start === 'online' || start === 'file' ? ' compact' : '')}
          role="radiogroup"
          aria-label={t('Art', 'Kind')}
        >
          {KINDS.map(k => (
            <label key={k.id} className={type === k.id ? 'active' : ''}>
              <input type="radio" name="poly-kind" checked={type === k.id} onChange={() => setType(k.id)} />
              <b>{k.title()}</b>
              <small>{k.text()}</small>
            </label>
          ))}
        </div>
        <div className="poly-start" role="radiogroup" aria-label={t('Beginnen mit', 'Start with')}>
          <label>
            <input type="radio" name="poly-start" checked={start === 'example'} onChange={() => setStart('example')} />
            {t('Beispiel: ', 'Example: ') + KINDS.find(k => k.id === type)!.example()}
          </label>
          <label>
            <input type="radio" name="poly-start" checked={start === 'empty'} onChange={() => setStart('empty')} />
            {t('Leer', 'Empty')}
          </label>
          {type !== 'synthetic' && (
            <>
              <label>
                <input type="radio" name="poly-start" checked={start === 'text'} onChange={() => setStart('text')} />
                {t('Aus Text: FASTA, HELM oder Buchstaben', 'From text: FASTA, HELM or letters')}
              </label>
              <label>
                <input type="radio" name="poly-start" checked={start === 'file'} onChange={() => setStart('file')} />
                {t(
                  'Aus einer Datei: Struktur (PDB, mmCIF – mit 3D) oder Sequenz (FASTA, HELM)',
                  'From a file: structure (PDB, mmCIF – with 3D) or sequence (FASTA, HELM)',
                )}
              </label>
              <label>
                <input
                  type="radio"
                  name="poly-start"
                  checked={start === 'online'}
                  onChange={() => setStart('online')}
                />
                {t(
                  'Online suchen (PDB, UniProt, AlphaFold, ENA, RNAcentral)',
                  'Search online (PDB, UniProt, AlphaFold, ENA, RNAcentral)',
                )}
              </label>
            </>
          )}
        </div>
        {start === 'text' && type !== 'synthetic' && (
          <>
            <textarea
              aria-label={t('Sequenztext', 'Sequence text')}
              rows={6}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder={'>sp|P01308|INS_HUMAN\nMALWMRLLPLLALLALWGPDPAAA…'}
            />
            {read && (
              <p className={read.diagnostics.length || read.other.length ? 'warning' : 'hint'}>
                {read.strands.length === 1
                  ? t('Eine Kette erkannt.', 'One chain found.')
                  : t(
                      `${read.strands.length} Ketten erkannt: daraus werden ${read.strands.length} Dokumente.`,
                      `${read.strands.length} chains found: they become ${read.strands.length} documents.`,
                    )}{' '}
                {read.diagnostics
                  .map(d => (d.record ? t('Eintrag ', 'Record ') + d.record + ': ' : '') + d.text)
                  .join(' ')}
                {read.other.length ? ' ' + t('Andere Art: ', 'Other kind: ') + read.other.join(', ') : ''}
              </p>
            )}
          </>
        )}
        {online && (
          <OnlineSearch
            onTake={made => {
              store.addPolymer(made.polymer, folderId, made.attachment);
              onClose();
            }}
            onError={onError}
          />
        )}
        {start === 'file' && type !== 'synthetic' && (
          <div className="poly-file">
            <button type="button" onClick={pickFile}>
              {t('Datei wählen …', 'Choose file…')}
            </button>
            {file ? (
              <p className="hint">
                <b>{file.name}</b>
                <br />
                {file.loaded.made.length === 1
                  ? file.loaded.made[0].polymer.strands
                      .map(c => {
                        const gaps =
                          file.loaded.made[0].polymer.structures?.[0]?.chains.find(x => x.strand === c.id)?.gaps
                            .length || 0;
                        return (
                          `${c.name}: ${c.codes.length} ${c.kind === 'peptide' ? t('Aminosäuren', 'amino acids') : t('Basen', 'bases')}` +
                          (gaps
                            ? t(` (${gaps} Lücke${gaps > 1 ? 'n' : ''})`, ` (${gaps} gap${gaps > 1 ? 's' : ''})`)
                            : '')
                        );
                      })
                      .join(' · ') +
                    (file.loaded.made[0].attachment ? ' · ' + t('mit 3D-Koordinaten', 'with 3D coordinates') : '')
                  : t(
                      `${file.loaded.made.length} Sequenzen: daraus werden ${file.loaded.made.length} Dokumente.`,
                      `${file.loaded.made.length} sequences: they become ${file.loaded.made.length} documents.`,
                    )}
                {file.loaded.notes.length ? ' · ' + file.loaded.notes.join(' ') : ''}
              </p>
            ) : (
              <p className="hint">
                {t(
                  'Aus einer Strukturdatei kommt die Sequenz aus den Koordinaten: nur Reste, die in der Struktur zu ' +
                    'sehen sind; Lücken werden genannt. Eine Sequenzdatei wird als die oben gewählte Art gelesen.',
                  'From a structure file the sequence comes from the coordinates: only residues seen in the structure; gaps are named. A sequence file is read as the kind chosen above.',
                )}
              </p>
            )}
          </div>
        )}
        <div className="button-row">
          <button type="button" onClick={onClose}>
            {t('Abbrechen', 'Cancel')}
          </button>
          {start !== 'online' && (
            <button type="submit" className="primary" disabled={start === 'file' && !file}>
              {t('Anlegen', 'Create')}
            </button>
          )}
        </div>
      </form>
    </CompactDialog>
  );
}
