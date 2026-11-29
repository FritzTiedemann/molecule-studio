// A 3D structure for a protein the user typed or loaded without one (user's test 28.11.2026: “also for own proteins
// the 3D shape should be computable”). Three ways, measured before predicted:
// 1. the structure databases: the RCSB sequence search finds measured PDB entries and AlphaFold DB models of the same
//    or a similar sequence (identity and coverage shown; measured ones listed first);
// 2. ESMFold online at the ESM Atlas (Meta), up to 400 amino acids;
// 3. ESMFold on this computer, once its model is downloaded (Settings → AI), any length the memory allows.
// Each says what it sends where before anything is sent. When none is possible the reason is named.
import React, { useEffect, useState } from 'react';
import { Cpu, Database, FileUp, Globe } from 'lucide-react';
import { label as t } from '../app-language';
import { structureForStrand } from './online';
import { niceTitle } from './coordinates';
import type { Polymer, Strand } from './model';

type Hit = {
  source: 'pdb' | 'alphafold';
  id: string;
  entity?: string;
  title: string;
  organism?: string;
  method?: string;
  resolution?: number;
  identity: number;
  coverage: number;
  measured: boolean;
};
type LocalStatus = { installed: boolean; size?: number; problem?: string; busy?: boolean };
const pct = (x: number) => Math.round(x * 100) + ' %';

export function StructureFinder(p: {
  polymer: Polymer;
  strand: Strand;
  readonly?: boolean;
  commit: (next: Polymer, what: string, attachment?: { hash: string; file: any }) => void;
  onCancel?: () => void;
  /** DNA and RNA: only importing (search and prediction are for proteins). */
  importOnly?: boolean;
  onError: (e: unknown) => void;
  onNotice: (text: string) => void;
  onSettings: () => void;
}) {
  const s = p.strand,
    seq = s.codes.join(''),
    n = seq.length,
    unknown = s.codes.includes('X');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Record<string, string>>({});
  const [local, setLocal] = useState<LocalStatus | null>(null);
  useEffect(() => {
    window.studio
      .proteinModel('status')
      .then((r: LocalStatus) => setLocal(r))
      .catch(() => setLocal({ installed: false }));
  }, []);
  const fail = (key: string, e: unknown) => setProblem(x => ({ ...x, [key]: String((e as any)?.message || e) }));
  const adopt = async (r: any, what: string) => {
    const made = await structureForStrand(p.polymer, s.id, r);
    p.commit(made.polymer, what, made.attachment);
    p.onNotice(t('Struktur übernommen.', 'Structure adopted.'));
  };
  const [entry, setEntry] = useState('');
  const importFile = async () => {
    setBusy('file');
    setProblem(x => ({ ...x, import: '' }));
    try {
      const f = await window.studio.readMacromolecule();
      if (!f) return;
      if (!/^(ATOM |HETATM|HEADER|data_)/m.test(f.text.slice(0, 20000)))
        throw Error(t('Das ist keine Strukturdatei (PDB oder mmCIF).', 'This is not a structure file (PDB or mmCIF).'));
      await adopt(
        { text: f.text, source: 'file', id: f.name.replace(/\.\w+$/, ''), name: f.name },
        'Struktur importieren',
      );
    } catch (e) {
      fail('import', e);
    } finally {
      setBusy('');
    }
  };
  const importEntry = async () => {
    const id = entry.trim().toUpperCase();
    if (!id) return;
    setBusy('entry');
    setProblem(x => ({ ...x, import: '' }));
    try {
      if (/^[0-9][A-Z0-9]{3}$/.test(id)) {
        const r = await window.studio.onlineData('pdb', { id });
        await adopt({ ...r, source: 'rcsb' }, 'Struktur aus der PDB laden');
      } else {
        const r = await window.studio.onlineData('alphafold', { id: id.replace(/^AF-|-F\d+$/g, '') });
        await adopt({ ...r, source: 'alphafold' }, 'AlphaFold-Modell laden');
      }
      setEntry('');
    } catch (e) {
      fail('import', e);
    } finally {
      setBusy('');
    }
  };
  const search = async () => {
    setBusy('search');
    setProblem(x => ({ ...x, search: '' }));
    try {
      setHits(await window.studio.onlineData('sequenceSearch', { sequence: seq }));
    } catch (e) {
      fail('search', e);
    } finally {
      setBusy('');
    }
  };
  const take = async (h: Hit) => {
    setBusy(h.source + h.id);
    try {
      if (h.source === 'pdb') {
        const r = await window.studio.onlineData('pdbEntity', { id: h.id, entity: h.entity });
        await adopt({ ...r, source: 'rcsb' }, 'Struktur aus der PDB übernehmen');
      } else {
        const r = await window.studio.onlineData('alphafold', { id: h.id });
        await adopt({ ...r, source: 'alphafold', id: r.id }, 'AlphaFold-Modell übernehmen');
      }
    } catch (e) {
      fail('search', e);
    } finally {
      setBusy('');
    }
  };
  const predictOnline = async () => {
    setBusy('online');
    setProblem(x => ({ ...x, online: '' }));
    try {
      const r = await window.studio.onlineData('esmfold', { sequence: seq });
      await adopt({ ...r, source: 'esmfold', predictor: 'online' }, 'Struktur vorhersagen (ESMFold)');
    } catch (e) {
      fail('online', e);
    } finally {
      setBusy('');
    }
  };
  const predictLocal = async () => {
    setBusy('local');
    setProblem(x => ({ ...x, local: '' }));
    try {
      const r = await window.studio.proteinModel('predict', { sequence: seq });
      await adopt(
        { text: r.text, source: 'esmfold', predictor: 'local', license: 'ESMFold (Meta, MIT-Lizenz), lokal berechnet' },
        'Struktur vorhersagen (ESMFold, lokal)',
      );
    } catch (e) {
      fail('local', e);
    } finally {
      setBusy('');
    }
  };
  const searchable = n >= 20 && !unknown,
    onlineOk = n <= 400 && !unknown;
  const nothing = !searchable && !onlineOk && !local?.installed;
  return (
    <div className="poly-finder">
      <div className="poly-finder-head">
        <h3>{t('Neue Struktur erstellen', 'Create a new structure')}</h3>
        {p.onCancel && <button onClick={p.onCancel}>{t('Zurück zur Struktur', 'Back to the structure')}</button>}
      </div>
      <p className="hint">
        {t(
          'Eine 3D-Struktur stammt aus einer Messung (Röntgen, NMR, Kryo-EM) oder aus einer Vorhersage. Gemessene Strukturen werden bevorzugt; Vorhersagen sind als solche gekennzeichnet.',
          'A 3D structure comes from a measurement (X-ray, NMR, cryo-EM) or from a prediction. Measured structures are preferred; predictions are marked as such.',
        )}
      </p>
      {!n && (
        <p className="hint">
          {t(
            'Noch keine Sequenz: Eine importierte Struktur bringt ihre Sequenz mit. Für Suche und Vorhersage zuerst die Aminosäuresequenz eingeben.',
            'No sequence yet: an imported structure brings its sequence. For search and prediction enter the amino acid sequence first.',
          )}
        </p>
      )}
      <section className="poly-finder-card">
        <h4>
          <FileUp size={16} /> {t('1. Struktur importieren', '1. Import a structure')}
        </h4>
        <p>
          {t(
            'Eine Messung oder ein Modell aus einer Datei (PDB, mmCIF) oder aus der PDB bzw. AlphaFold-Datenbank über ' +
              'die Kennung. Eine Struktur mit anderer Sequenz ist erlaubt (zum Vergleichen); das steht dann rechts.',
            'A measurement or a model from a file (PDB, mmCIF) or from the PDB or the AlphaFold database by its ' +
              'id. A structure with another sequence is allowed (for comparisons); the panel on the right says so.',
          )}
        </p>
        <div className="poly-inline">
          <button disabled={!!busy || p.readonly} onClick={importFile}>
            {busy === 'file' ? t('Lädt …', 'Loading…') : t('Aus Datei …', 'From file…')}
          </button>
          <input
            aria-label={t('PDB-Kennung oder UniProt-Nummer', 'PDB id or UniProt accession')}
            placeholder={t(
              'PDB-Kennung (z. B. 1UBQ) oder UniProt-Nummer für AlphaFold',
              'PDB id (e.g. 1UBQ) or UniProt accession for AlphaFold',
            )}
            value={entry}
            onChange={e => setEntry(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && importEntry()}
          />
          <button disabled={!!busy || p.readonly || !entry.trim()} onClick={importEntry}>
            {busy === 'entry' ? t('Lädt …', 'Loading…') : t('Laden', 'Load')}
          </button>
        </div>
        {problem.import && <p className="warning poly-note">{problem.import}</p>}
      </section>
      {!p.importOnly && (
        <>
          {nothing && n > 0 && (
            <p className="warning poly-note">
              {unknown
                ? t(
                    'Die Sequenz enthält X (unbekannte Aminosäure): dafür lässt sich weder suchen noch vorhersagen. Erst X durch die richtige Aminosäure ersetzen.',
                    'The sequence holds X (unknown amino acid): it can be neither searched nor predicted. Replace X with the right amino acid first.',
                  )
                : t(
                    `Für diese Sequenz ist gerade kein Weg zu einer Struktur verfügbar: Die Datenbanksuche braucht ` +
                      `mindestens 20 Aminosäuren (hier ${n}), und das lokale Vorhersagemodell ist nicht installiert.`,
                    `No way to a structure is available for this sequence right now: the database search needs at least 20 amino acids (here ${n}), and the local prediction model is not installed.`,
                  )}
            </p>
          )}
          <section className="poly-finder-card">
            <h4>
              <Database size={16} />{' '}
              {t('2. Sequenz in den Strukturdatenbanken suchen', '2. Search the sequence in the structure databases')}
            </h4>
            <p>
              {t(
                'Sucht Strukturen derselben oder einer ähnlichen Sequenz: gemessen in der PDB, vorhergesagt in der AlphaFold-Datenbank. Gesendet wird die Sequenz an RCSB PDB (search.rcsb.org).',
                'Finds structures of the same or a similar sequence: measured in the PDB, predicted in the AlphaFold database. The sequence is sent to RCSB PDB (search.rcsb.org).',
              )}
            </p>
            <button className="primary" disabled={!!busy || !searchable || p.readonly} onClick={search}>
              {busy === 'search' ? t('Sucht …', 'Searching…') : t('Datenbanken durchsuchen', 'Search databases')}
            </button>
            {!searchable && (
              <small className="hint">
                {unknown
                  ? t('Nicht mit X in der Sequenz.', 'Not with X in the sequence.')
                  : t('Braucht mindestens 20 Aminosäuren.', 'Needs at least 20 amino acids.')}
              </small>
            )}
            {problem.search && <p className="warning poly-note">{problem.search}</p>}
            {hits && !hits.length && (
              <p className="hint">
                {t(
                  'Keine Struktur mit mindestens 50 % gleicher Sequenz gefunden. Eine Vorhersage (unten) ist dann der Weg.',
                  'No structure with at least 50 % identical sequence found. A prediction (below) is the way then.',
                )}
              </p>
            )}
            {hits && hits.length > 0 && (
              <ul className="poly-finder-hits">
                {hits.map(h => (
                  <li key={h.source + h.id}>
                    <span className={'poly-badge ' + (h.measured ? 'measured' : 'predicted')}>
                      {h.measured ? t('gemessen', 'measured') : t('Vorhersage', 'prediction')}
                    </span>
                    <div>
                      <b>{h.source === 'pdb' ? 'PDB ' + h.id : 'AlphaFold DB ' + h.id}</b> {niceTitle(h.title || '')}
                      <small>
                        {[
                          t('Identität ', 'identity ') + pct(h.identity),
                          t('Abdeckung ', 'coverage ') + pct(Math.min(1, h.coverage)),
                          h.method,
                          h.resolution ? h.resolution.toLocaleString(t('de-DE', 'en-US')) + ' Å' : '',
                          h.organism,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                    <button disabled={!!busy || p.readonly} onClick={() => take(h)}>
                      {busy === h.source + h.id ? t('Lädt …', 'Loading…') : t('Übernehmen', 'Adopt')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="poly-finder-card">
            <h4>
              <Globe size={16} /> {t('3. Online vorhersagen (ESMFold)', '3. Predict online (ESMFold)')}
            </h4>
            <p>
              {t(
                'Berechnet eine Struktur allein aus der Sequenz, bis 400 Aminosäuren, meist in unter einer Minute. Gesendet wird die ' +
                  'Sequenz an die ESM-Atlas-Schnittstelle von Meta (api.esmatlas.com). Der Dienst ist kostenlos und kann ausfallen.',
                'Computes a structure from the sequence alone, up to 400 amino acids, usually in under a minute. The ' +
                  'sequence is sent to Meta’s ESM Atlas interface (api.esmatlas.com). The service is free and may be down.',
              )}
            </p>
            <button disabled={!!busy || !onlineOk || p.readonly} onClick={predictOnline}>
              {busy === 'online' ? t('Wird berechnet …', 'Computing…') : t('Online vorhersagen', 'Predict online')}
            </button>
            {!onlineOk && (
              <small className="hint">
                {unknown
                  ? t('Nicht mit X in der Sequenz.', 'Not with X in the sequence.')
                  : t(`Zu lang für den Online-Dienst (${n} > 400).`, `Too long for the online service (${n} > 400).`)}
              </small>
            )}
            {problem.online && <p className="warning poly-note">{problem.online}</p>}
          </section>
          <section className="poly-finder-card">
            <h4>
              <Cpu size={16} />{' '}
              {t('4. Auf diesem Rechner vorhersagen (ESMFold)', '4. Predict on this computer (ESMFold)')}
            </h4>
            {local?.installed ? (
              <>
                <p>
                  {t(
                    'Rechnet ohne Internet; nichts verlässt den Rechner. Braucht je nach Länge einige Minuten und viel Arbeitsspeicher (etwa 16 GB für 400 Aminosäuren).',
                    'Runs without the internet; nothing leaves the computer. Takes a few minutes depending on the length and a lot of memory (about 16 GB for 400 amino acids).',
                  )}
                </p>
                <button disabled={!!busy || unknown || p.readonly} onClick={predictLocal}>
                  {busy === 'local'
                    ? t('Wird berechnet … (das dauert)', 'Computing… (this takes a while)')
                    : t('Lokal vorhersagen', 'Predict locally')}
                </button>
              </>
            ) : (
              <>
                <p>
                  {t(
                    'Das lokale Vorhersagemodell ist nicht installiert. Es wird wie die anderen KI-Modelle ' +
                      'getrennt heruntergeladen (Einstellungen → KI, etwa 8 GB) und braucht viel Arbeitsspeicher.',
                    'The local prediction model is not installed. Like the other AI models it is downloaded separately (Settings → AI, about 8 GB) and needs a lot of memory.',
                  )}
                </p>
                <button onClick={p.onSettings}>{t('Zu den KI-Einstellungen', 'To the AI settings')}</button>
              </>
            )}
            {problem.local && <p className="warning poly-note">{problem.local}</p>}
          </section>
          <p className="hint">
            {t(
              'Der AlphaFold Server von Google DeepMind hat keine öffentliche Schnittstelle für Programme; die fertigen AlphaFold-Modelle bekannter Proteine findet die Datenbanksuche (2.).',
              'Google DeepMind’s AlphaFold Server has no public interface for programs; the finished AlphaFold models of known proteins are found by the database search (2).',
            )}
          </p>
        </>
      )}
    </div>
  );
}
