// Suche: substances by name or SMILES (local library, PubChem on request) and structure/substructure search.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { StudioSwitch } from '../StudioSwitch';
import { label } from '../app-language';
import { graphFrom } from '../octet-exchange';
import { getAnalysis, getAnalysisPreferences } from '../analysis-results';
import { sourceContext } from '../tasks';
import { useEffect, useRef, useState } from 'react';
import { store } from '../store';
import { chem, clone } from '../core';
import { Action } from '../App';
import { Search, Plus } from 'lucide-react';
import { useJob, Busy, StructureCard } from './shared';
import type { PanelProps } from './shared';

export function SearchPanel(p: PanelProps) {
  const saved = getAnalysis(sourceContext(), 'search'),
    request = getAnalysisPreferences(sourceContext(), 'search').request || {};
  const inSchema = store.state.kind === 'schema';
  const [tab, setTab] = useState(p.data?.tab || 'search'),
    [text, setText] = useState(request.text || ''),
    [online, setOnline] = useState(request.online !== false),
    [input, setInput] = useState('name'),
    [provider, setProvider] = useState('pubchem'),
    [all, setAll] = useState(false),
    [results, setResults] = useState<any[]>(() =>
      saved
        ? Array.isArray(saved)
          ? saved
          : saved.items || saved.results || (saved.graph ? [{ ...saved, name: request.text }] : [])
        : [],
    ),
    job = useJob(p.onError, false, undefined, 'search'),
    generation = useRef(0),
    textRef = useRef(text);
  textRef.current = text;
  const library = (all ? store.state.document.projects : [store.project])
    .flatMap(project => project.molecules.map(m => ({ ...m, source: project.name })))
    .filter(m => m.name.toLowerCase().includes(text.toLowerCase()));
  const search = async () => {
    const current = ++generation.current,
      query = text.trim();
    if (!query) return;
    setResults([]);
    const action = input === 'smiles' ? 'import' : online && provider === 'chembl' ? 'searchChEMBL' : 'resolveName';
    // An exact local dictionary hit is useful even when the main catalogue has never seen the term.
    const fallback = async () => {
      if (input !== 'name') return [];
      try {
        const drawing = await p.octet?.current?.lookupStructure(query);
        return drawing?.atoms?.length
          ? [{ graph: graphFrom(drawing), name: query, source: ui('Lokales Wörterbuch', 'Local dictionary') }]
          : [];
      } catch {
        return [];
      }
    };
    let items: any[] = [];
    if (input === 'name' && !online) items = await fallback();
    if (current !== generation.current) return;
    if (!items.length) {
      const value = await job.run(action, input === 'smiles' ? { text: query } : { text: query, online });
      if (current !== generation.current) return;
      items = value
        ? Array.isArray(value)
          ? value
          : value.items || value.results || (value.graph ? [{ ...value, name: query }] : [])
        : [];
      if (!items.length && online) items = await fallback();
    }
    if (current === generation.current) setResults(items);
  };
  useEffect(() => {
    let alive = true;
    const current = ++generation.current;
    if (tab === 'search' && !text && !saved)
      chem('catalog', { text: '' })
        .then((r: any) => {
          if (alive && current === generation.current && !textRef.current) setResults(r);
        })
        .catch(p.onError);
    return () => {
      alive = false;
    };
  }, [tab]);
  return (
    <>
      <div className="tabs">
        <button
          aria-pressed={tab === 'library'}
          className={tab === 'library' ? 'active' : ''}
          onClick={() => {
            setTab('library');
          }}
        >
          {label('Bibliothek', 'Library')}
        </button>
        <button
          aria-pressed={tab === 'search'}
          className={tab === 'search' ? 'active' : ''}
          onClick={() => setTab('search')}
        >
          {label('Stoffname / SMILES', 'Compound name / SMILES')}
        </button>
        <button
          aria-pressed={tab === 'structure'}
          className={tab === 'structure' ? 'active' : ''}
          onClick={() => setTab('structure')}
        >
          {label('Nach Zeichnung', 'By drawing')}
        </button>
        {inSchema && (
          <button aria-pressed={tab === 'new'} className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')}>
            {label('Neu zeichnen', 'Draw a molecule')}
          </button>
        )}
      </div>
      {tab === 'structure' ? (
        <StructureSearchPanel {...p} />
      ) : tab === 'new' ? (
        <div className="empty-state">
          <h2>{label('Ein Molekül im Editor zeichnen', 'Draw a molecule in the editor')}</h2>
          <p>
            {label(
              'Es wird erst nach deiner Übernahme als unabhängige Kopie in das Schema eingesetzt.',
              'Place an independent copy in the scheme when the drawing is ready.',
            )}
          </p>
          <Action icon={Plus} primary onClick={() => p.onNavigate('drawForSchema')}>
            {label('Zum Moleküleditor', 'Open molecule editor')}
          </Action>
        </div>
      ) : (
        <>
          <div className="search-form">
            <input
              autoFocus
              aria-label={
                tab === 'library'
                  ? ui('Bibliothek filtern', 'Filter library')
                  : ui('Stoffname oder SMILES', 'Compound name or SMILES')
              }
              placeholder={
                tab === 'library'
                  ? label('Bibliothek filtern …', 'Filter library…')
                  : label('Stoffname oder SMILES eingeben …', 'Enter a compound name or SMILES…')
              }
              value={text}
              onChange={e => {
                generation.current++;
                job.cancel();
                setText(e.target.value);
                if (tab === 'search') setResults([]);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && tab === 'search') search();
              }}
            />
            {tab === 'search' && (
              <>
                <select
                  aria-label={ui('Suchtyp', 'Search type')}
                  value={input}
                  onChange={e => {
                    generation.current++;
                    job.cancel();
                    setInput(e.target.value);
                    setResults([]);
                  }}
                >
                  <option value="name">Name</option>
                  <option value="smiles">SMILES</option>
                </select>
                <Action icon={Search} primary disabled={job.busy || !text.trim()} onClick={search}>
                  {label('Suchen', 'Search')}
                </Action>
              </>
            )}
          </div>
          {tab === 'library' ? (
            <label className="check">
              <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />
              {label('Alle geöffneten Projekte', 'All open projects')}
            </label>
          ) : (
            <div className="button-row">
              {input === 'name' && (
                <StudioSwitch
                  label={label('Online suchen', 'Search online')}
                  on={online}
                  onChange={setOnline}
                  showLabel
                />
              )}
              {online && input === 'name' && (
                <select
                  aria-label={label('Onlinequelle', 'Online source')}
                  value={provider}
                  onChange={e => setProvider(e.target.value)}
                >
                  <option value="pubchem">PubChem / NCI</option>
                  <option value="chembl">ChEMBL</option>
                </select>
              )}
              <span className="hint">
                {online && input === 'name'
                  ? label(
                      'Der Suchtext wird an die gewählte Quelle übertragen.',
                      'Your query will be sent to the selected source.',
                    )
                  : label(
                      'Lokal: Bibliothek, Stoffkatalog und OPSIN.',
                      'Local search uses the library, compound catalogue and OPSIN.',
                    )}
              </span>
            </div>
          )}
          <Busy job={job} label={label('Stoff wird gesucht …', 'Searching for compound…')} />
          <div className="structure-grid">
            {(tab === 'library' ? library : results).map((item: any, i: number) => (
              <StructureCard
                key={item.id || i}
                item={item}
                label={
                  inSchema
                    ? label('Als Kopie einsetzen', 'Place a copy')
                    : label('Struktur übernehmen', 'Place structure')
                }
                onClick={() => p.onInsert(item)}
              />
            ))}
          </div>
          {!(tab === 'library' ? library : results).length && !job.busy && (
            <p className="empty-hint">
              {label(
                'Keine Treffer. Suche nach einem anderen Namen oder wähle SMILES.',
                'No results. Try another name or search for a SMILES string.',
              )}
            </p>
          )}
        </>
      )}
    </>
  );
}

export function StructureSearchPanel(p: PanelProps) {
  const [mode, setMode] = useState('substructure'),
    [stereo, setStereo] = useState(true),
    job = useJob(p.onError, false, undefined, 'structure-search');
  const selected = store.reaction?.objects.filter(o => o.graph && store.state.selection.objects.includes(o.id)) || [];
  const graph = store.graph || (selected.length === 1 ? selected[0].graph : undefined);
  return (
    <>
      <p>
        {label(
          'Die aktuelle Struktur ist die Suchanfrage. Gesucht wird lokal in allen geöffneten Projekten.',
          'Search all open projects for the drawn structure.',
        )}
      </p>
      <div className="button-row">
        <select value={mode} onChange={e => setMode(e.target.value)}>
          <option value="substructure">{label('Teilstruktur', 'Substructure')}</option>
          <option value="exact">{label('Exakte Struktur', 'Exact structure')}</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={stereo} onChange={e => setStereo(e.target.checked)} />
          {label('Stereochemie berücksichtigen', 'Match stereochemistry')}
        </label>
        <Action
          primary
          disabled={!graph?.atoms.length || job.busy}
          onClick={() =>
            job.run('structureSearch', {
              graph: clone(graph),
              mode,
              stereo,
              items: store.state.document.projects.flatMap(p => p.molecules),
            })
          }
        >
          {label('Suchen', 'Search')}
        </Action>
      </div>
      {!graph?.atoms.length && (
        <p className="hint">
          {label(
            'Zeichne ein Molekül oder wähle im Schema eine Struktur aus.',
            'Draw a molecule or select one structure in the scheme.',
          )}
        </p>
      )}
      <Busy job={job} />
      <div className="structure-grid">
        {(
          job.result?.hits ||
          job.result?.matches ||
          job.result?.items ||
          (Array.isArray(job.result) ? job.result : [])
        ).map((row: any, i: number) => {
          const m = store.state.document.projects.flatMap(p => p.molecules).find(m => m.id === row.id);
          return m ? (
            <StructureCard
              key={i}
              item={m}
              label={label('Öffnen', 'Open')}
              onClick={() => {
                const project = store.state.document.projects.find(p => p.molecules.some(x => x.id === m.id))!;
                store.select('molecule', m.id, project.id);
                p.onClose();
              }}
            />
          ) : null;
        })}
      </div>
    </>
  );
}
