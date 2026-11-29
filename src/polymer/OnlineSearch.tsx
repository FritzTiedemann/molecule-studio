// “Online suchen” for polymers, laid out like the substance search (user's test 28.11.2026): one large field for a
// name or an id (PDB, UniProt, ENA, RNAcentral), a filter, and the hits as cards. Measured structures come first,
// then sequences, then predictions; each card says what it is (badge), its source, organism and method. The program
// says what it sends and to whom before anything is sent. Used by “New polymer” and by “Load” inside the editor.
import { useState } from 'react';
import { Search } from 'lucide-react';
import { label as t } from '../app-language';
import { Action } from '../App';
import { fromCoordinates, fromNucleic, fromUniprot, type Attachable } from './online';
import { niceTitle } from './coordinates';
import type { BioKind } from './model';

type Row = {
  source: 'uniprot' | 'pdb' | 'alphafold' | 'ena' | 'rnacentral';
  id: string;
  title: string;
  organism?: string;
  length?: number;
  method?: string;
  resolution?: number;
  reviewed?: boolean;
  rnaType?: string;
  released?: string;
};
type Filter = 'all' | 'measured' | 'sequence' | 'predicted';
const SOURCE: Record<Row['source'], string> = {
  uniprot: 'UniProt',
  pdb: 'PDB',
  alphafold: 'AlphaFold DB',
  ena: 'ENA',
  rnacentral: 'RNAcentral',
};
const EXAMPLES = ['Hämoglobin', 'Insulin', 'Lysozym', '4HHB', 'P69905', '1BNA', 'J01636'];
// Measured structures first, then curated sequences, then the rest.
const rank = (r: Row) => (r.source === 'pdb' ? 0 : r.source === 'uniprot' && r.reviewed !== false ? 1 : 2);

export function OnlineSearch({
  kind,
  onTake,
  onError,
}: {
  /** Only hits of this kind can be taken (loading into an existing document); undefined: any. */
  kind?: BioKind;
  onTake: (made: Attachable, what: string) => void;
  onError: (e: unknown) => void;
}) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const search = async (q = text) => {
    if (!q.trim()) return;
    setText(q);
    setBusy('search');
    setRows(null);
    try {
      // English names find more at UniProt and the PDB; a few common German ones are translated.
      const query = q
        .trim()
        .replace(/^hämoglobin$/i, 'hemoglobin')
        .replace(/^lysozym$/i, 'lysozyme')
        .replace(/^häm/i, 'hem');
      const found: Row[] = await window.studio.onlineData('search', { text: query });
      setRows([...found].sort((a, b) => rank(a) - rank(b)));
    } catch (e) {
      onError(e);
    } finally {
      setBusy('');
    }
  };
  const take = async (row: Row, what: 'sequence' | 'structure' | 'prediction') => {
    setBusy(row.source + row.id + what);
    try {
      if (what === 'sequence' && row.source === 'uniprot')
        onTake(
          { polymer: fromUniprot(await window.studio.onlineData('uniprot', { id: row.id })) },
          'UniProt-Sequenz laden',
        );
      else if (what === 'sequence' && (row.source === 'ena' || row.source === 'rnacentral'))
        onTake(
          {
            polymer: fromNucleic(
              await window.studio.onlineData(row.source, { id: row.id }),
              row.source === 'ena' ? 'dna' : 'rna',
            ),
          },
          'Sequenz laden',
        );
      else {
        const r = await window.studio.onlineData(what === 'prediction' ? 'alphafold' : 'pdb', { id: row.id });
        onTake(await fromCoordinates(r), what === 'prediction' ? 'AlphaFold-Modell laden' : 'PDB-Struktur laden');
      }
    } catch (e) {
      onError(e);
    } finally {
      setBusy('');
    }
  };
  const kindOf = (r: Row): BioKind | 'structure' =>
    r.source === 'pdb' ? 'structure' : r.source === 'ena' ? 'dna' : r.source === 'rnacentral' ? 'rna' : 'peptide';
  const shown = (rows || []).filter(r =>
    filter === 'measured'
      ? r.source === 'pdb'
      : filter === 'sequence'
        ? r.source !== 'pdb'
        : filter === 'predicted'
          ? r.source === 'uniprot' || r.source === 'alphafold'
          : true,
  );
  const fits = (r: Row) => !kind || kindOf(r) === kind || kindOf(r) === 'structure';
  return (
    <div className="poly-online">
      <div className="search-form">
        <input
          autoFocus
          aria-label={t('Name oder Kennung', 'Name or id')}
          placeholder={t(
            'Name (z. B. Hämoglobin) oder Kennung: PDB 4HHB, UniProt P69905, ENA J01636 …',
            'Name (e.g. haemoglobin) or id: PDB 4HHB, UniProt P69905, ENA J01636…',
          )}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              search();
            }
          }}
        />
        <select
          aria-label={t('Treffer zeigen', 'Show hits')}
          value={filter}
          onChange={e => setFilter(e.target.value as Filter)}
        >
          <option value="all">{t('Alle Treffer', 'All hits')}</option>
          <option value="measured">{t('Gemessene Strukturen (PDB)', 'Measured structures (PDB)')}</option>
          <option value="sequence">
            {t('Sequenzen (UniProt, ENA, RNAcentral)', 'Sequences (UniProt, ENA, RNAcentral)')}
          </option>
          <option value="predicted">{t('Vorhersagen (AlphaFold)', 'Predictions (AlphaFold)')}</option>
        </select>
        <Action icon={Search} primary disabled={!!busy || !text.trim()} onClick={() => search()}>
          {busy === 'search' ? t('Sucht …', 'Searching…') : t('Suchen', 'Search')}
        </Action>
      </div>
      <p className="hint">
        {t(
          'Gesendet wird nur der Suchtext – an UniProt, die PDB (RCSB), die AlphaFold-Datenbank, ENA oder RNAcentral. Keine Projektdaten. Gemessene Strukturen stehen vor Vorhersagen.',
          'Only the search text is sent – to UniProt, the PDB (RCSB), the AlphaFold database, ENA or RNAcentral. No project data. Measured structures come before predictions.',
        )}
      </p>
      <div className="poly-examples">
        {t('Zum Ausprobieren: ', 'To try: ')}
        {EXAMPLES.map(x => (
          <button key={x} type="button" className="link-button" disabled={!!busy} onClick={() => search(x)}>
            {x}
          </button>
        ))}
      </div>
      {busy === 'search' && <p className="hint">{t('Suche läuft …', 'Searching…')}</p>}
      {rows && !shown.length && (
        <p className="empty-hint">
          {rows.length
            ? t(
                'Keine Treffer dieser Art. Den Filter auf „Alle Treffer“ stellen.',
                'No hits of this kind. Set the filter to “All hits”.',
              )
            : t(
                'Nichts gefunden. Einen englischen Namen oder eine Kennung versuchen.',
                'Nothing found. Try an English name or an id.',
              )}
        </p>
      )}
      {shown.length > 0 && (
        <div className="structure-grid poly-result-grid" aria-label={t('Treffer', 'Results')}>
          {shown.map(r => {
            const measured = r.source === 'pdb';
            return (
              <article key={r.source + r.id} className={'structure-card poly-result' + (fits(r) ? '' : ' other-kind')}>
                <div className="poly-result-head">
                  <span className={'poly-badge ' + (measured ? 'measured' : 'sequence')}>
                    {measured ? t('gemessene Struktur', 'measured structure') : t('Sequenz', 'sequence')}
                  </span>
                  <span className="poly-result-source">
                    {SOURCE[r.source]} {r.id}
                  </span>
                </div>
                <b>{niceTitle(r.title || '') || r.id}</b>
                <small>
                  {[
                    r.organism,
                    r.length
                      ? r.length + (r.source === 'uniprot' ? t(' Aminosäuren', ' amino acids') : t(' Basen', ' bases'))
                      : '',
                    r.method,
                    r.resolution ? r.resolution.toLocaleString(t('de-DE', 'en-US')) + ' Å' : '',
                    r.reviewed === false
                      ? t('ungeprüfter Eintrag', 'unreviewed entry')
                      : r.source === 'uniprot'
                        ? t('geprüft (Swiss-Prot)', 'reviewed (Swiss-Prot)')
                        : '',
                    r.rnaType,
                    r.released ? t('veröffentlicht ', 'released ') + r.released : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <div className="poly-result-actions">
                  {measured ? (
                    <button className="primary" disabled={!!busy} onClick={() => take(r, 'structure')}>
                      {busy === r.source + r.id + 'structure'
                        ? t('Lädt …', 'Loading…')
                        : t('Struktur laden (3D)', 'Load structure (3D)')}
                    </button>
                  ) : (
                    <button className="primary" disabled={!!busy || !fits(r)} onClick={() => take(r, 'sequence')}>
                      {busy === r.source + r.id + 'sequence'
                        ? t('Lädt …', 'Loading…')
                        : t('Sequenz übernehmen', 'Take sequence')}
                    </button>
                  )}
                  {(r.source === 'uniprot' || r.source === 'alphafold') && (
                    <button
                      disabled={!!busy || !fits(r)}
                      onClick={() => take(r, 'prediction')}
                      title={t(
                        'Vorhergesagtes Modell, keine gemessene Struktur',
                        'Predicted model, not a measured structure',
                      )}
                    >
                      {busy === r.source + r.id + 'prediction'
                        ? t('Lädt …', 'Loading…')
                        : t('AlphaFold-Vorhersage (3D)', 'AlphaFold prediction (3D)')}
                    </button>
                  )}
                  {!fits(r) && (
                    <small className="hint">
                      {t('Andere Art als dieses Dokument', 'Another kind than this document')}
                    </small>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
