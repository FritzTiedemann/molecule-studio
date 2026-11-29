// The polymer editor (since 5.8.0): the third kind of drawing besides molecules and schemes. Left the building blocks
// and the form of the chain, in the middle the views (sequence, chain of beads, double strand, base symbols, secondary
// structure, 3D, analysis), right what the polymer is: its key figures with how each was obtained, notes that lead to
// the position they concern, and the selection with what can be done with it. One molecule per document (user's test
// of 28.11.2026); a complex read from a structure keeps its chains as subunits. Every change goes through the store as
// one step of the project (undo, autosave, history).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Atom,
  ChevronDown,
  FileUp,
  Globe,
  Link2,
  Lock,
  LockOpen,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { label as t } from '../app-language';
import { store } from '../store';
import { CompactDialog } from '../CompactDialog';
import { SequenceView, selRange, type Caret } from './SequenceView';
import { viewSvg, zoomed } from './svg';
import {
  AMINO,
  addLink,
  allowedCodes,
  insertCodes,
  newStrand,
  newPolymer,
  readCodes,
  removeRange,
  residueName,
  structureLabel,
  touched,
  type BioKind,
  type Polymer,
  type PolymerView,
  type Strand,
  type Coordinates,
} from './model';
import {
  complementCodes,
  complexFacts,
  reverseComplement,
  strandFacts,
  translate,
  type Fact,
  type Note,
} from './chemistry';
import { readSequenceText, strandsFrom } from './formats';
import { strandPartSmiles } from './atoms';
import { SyntheticPanel, SyntheticPalette } from './SyntheticPanel';
import { NoteList } from './NoteList';
import { StructureInput } from './StructureInput';
import { Polymer3D } from './Polymer3D';
import { AnalysisView } from './AnalysisView';
import { OnlineSearch } from './OnlineSearch';
import { fromFile } from './load';
import type { Attachable } from './online';
import { CODES } from '../../octet/src/peptide';
import './polymer.css';

/** The view and the caret of each polymer, kept while the program runs (switching documents keeps them); the zoom
 * of each view and the coloured letters for all polymers. */
const remembered = new Map<string, { view?: PolymerView; caret?: Caret | null }>();
const zooms = new Map<string, number>();
let colouredLetters = true;
/** The open structure tab of each polymer's 3D view. */
const openStructure = new Map<string, string>();
/** Base pairs per section of the base-symbol ladder (user's test 28.11.2026: should be chosen). */
let symbolSection = 10;
export type PolymerActions = {
  copy: () => Promise<void>;
  cut: () => Promise<void>;
  paste: () => Promise<void>;
  selectAll: () => void;
  picture: () => string;
};
type Props = {
  polymer: Polymer;
  readonly?: boolean;
  onError: (e: unknown) => void;
  onNotice: (text: string) => void;
  /** Opens a part as an ordinary molecule (SMILES → layout in the chemistry worker). */
  onOpenMolecule: (name: string, smiles: string) => Promise<void>;
  /** Settings → AI (the local protein structure model). */
  onSettings: () => void;
  actions: React.MutableRefObject<PolymerActions | null>;
};

export const viewsFor = (p: Polymer): { id: PolymerView; label: string }[] =>
  p.type === 'synthetic'
    ? [
        { id: 'topology', label: t('Aufbau', 'Structure') },
        { id: '3d', label: '3D' },
      ]
    : [
        { id: 'sequence', label: t('Sequenz', 'Sequence') },
        ...(p.type === 'dna'
          ? [
              { id: 'symbols' as const, label: t('Basensymbole', 'Base symbols') },
              { id: 'ladder' as const, label: t('Doppelstrang', 'Double strand') },
            ]
          : []),
        ...(p.type === 'rna'
          ? [
              { id: 'structure' as const, label: t('Sekundärstruktur', 'Secondary structure') },
              { id: 'symbols' as const, label: t('Basensymbole', 'Base symbols') },
            ]
          : []),
        { id: 'topology', label: t('Perlenkette', 'Bead chain') },
        { id: '3d', label: '3D' },
        { id: 'analysis', label: t('Analyse', 'Analysis') },
      ];
const ZOOMABLE: PolymerView[] = ['sequence', 'topology', 'ladder', 'symbols', 'structure'];
const clampZoom = (z: number) => Math.round(Math.max(0.5, Math.min(3, z)) * 100) / 100;

export function PolymerEditor(props: Props) {
  const p = props.polymer,
    memory = remembered.get(p.id) || {},
    views = viewsFor(p);
  const [view, setViewState] = useState<PolymerView>(
    views.some(v => v.id === memory.view) ? memory.view! : views.some(v => v.id === p.view) ? p.view! : views[0].id,
  );
  const [caret, setCaretState] = useState<Caret | null>(
    memory.caret && p.strands.some(s => s.id === memory.caret!.strand)
      ? memory.caret
      : p.strands[0]
        ? { strand: p.strands[0].id, anchor: 0, focus: 0 }
        : null,
  );
  const [hint, setHint] = useState('');
  const [confirm, setConfirm] = useState<{ text: string; run: () => void; label?: string } | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const [query, setQuery] = useState('');
  const [zoom, setZoomState] = useState(zooms.get(view) ?? 1);
  const [coloured, setColoured] = useState(colouredLetters);
  const [structureTab, setStructureTab] = useState(
    openStructure.get(p.id) || p.structure || p.structures?.[0]?.key || 'new',
  );
  const chooseStructure = (key: string) => {
    openStructure.set(p.id, key);
    setStructureTab(key);
  };
  const shownStructure = (p.structures || []).find(x => x.key === structureTab);
  const [section, setSection] = useState(symbolSection);
  const [loadMenu, setLoadMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const setView = (v: PolymerView) => {
    setViewState(v);
    setZoomState(zooms.get(v) ?? 1);
    remembered.set(p.id, { ...remembered.get(p.id), view: v });
  };
  const setZoom = (z: number) => {
    const next = clampZoom(z);
    zooms.set(view, next);
    setZoomState(next);
  };
  const setCaret = (c: Caret | null) => {
    setCaretState(c);
    setHint('');
    remembered.set(p.id, { ...remembered.get(p.id), caret: c });
  };
  // A caret on a chain that no longer exists (undo, a subunit taken out) moves to the first chain.
  useEffect(() => {
    if (caret && p.strands.some(s => s.id === caret.strand)) {
      const n = p.strands.find(s => s.id === caret.strand)!.codes.length;
      if (caret.anchor > n || caret.focus > n)
        setCaret({ ...caret, anchor: Math.min(caret.anchor, n), focus: Math.min(caret.focus, n) });
    } else if (p.strands[0]) setCaret({ strand: p.strands[0].id, anchor: 0, focus: 0 });
    else if (caret) setCaret(null);
  }, [p]);
  const strand = caret ? p.strands.find(s => s.id === caret.strand) : p.strands[0];
  const range = selRange(caret);
  const commit = (next: Polymer, what: string, attachment?: { hash: string; file: any }) => {
    try {
      store.replacePolymer(next, what, attachment);
    } catch (e) {
      props.onError(e);
    }
  };
  /** Further documents next to this one (FASTA with several records, a subunit taken out, the complement). */
  const addDocuments = (docs: Polymer[], what: string) => {
    for (const d of docs) store.addPolymer(d, p.folderId);
    // addPolymer opens the new document; this one stays open.
    store.select('polymer', p.id);
    props.onNotice(what);
  };
  const typing = useRef<number | undefined>(undefined);
  /** Inserts codes at the caret (replacing a selection); typing in a row is one undo step. */
  // Opened from a database: the sequence stays as the entry has it until the user allows editing.
  const lockedHint = () =>
    setHint(
      t(
        'Die Sequenz ist schreibgeschützt (aus der Datenbank geöffnet). Zum Ändern oben „Bearbeitung erlauben“ wählen.',
        'The sequence is protected (opened from a database). To change it, choose “Allow editing” above.',
      ),
    );
  const insert = (codes: string[], what = 'Bausteine eingeben') => {
    if (!strand || !caret || props.readonly) return;
    if (p.locked) return lockedHint();
    let next = p,
      at = Math.min(caret.anchor, caret.focus);
    if (range) next = removeRange(next, strand.id, range.from, range.to);
    next = insertCodes(next, strand.id, at, codes);
    if (!store.historyGroup) store.beginHistoryGroup();
    clearTimeout(typing.current);
    typing.current = window.setTimeout(() => {
      store.endHistoryGroup();
      typing.current = undefined;
    }, 1200);
    commit(next, what);
    setCaret({ strand: strand.id, anchor: at + codes.length, focus: at + codes.length });
  };
  const removeSelected = (forward: boolean) => {
    if (!strand || !caret || props.readonly) return;
    if (p.locked) return lockedHint();
    const from = range ? range.from : forward ? caret.focus : caret.focus - 1,
      to = range ? range.to : from;
    if (from < 0 || to >= strand.codes.length) return;
    const hit = touched(p, strand.id, from, to);
    const run = () => {
      store.endHistoryGroup();
      commit(removeRange(p, strand.id, from, to), 'Bausteine entfernen');
      setCaret({ strand: strand.id, anchor: from, focus: from });
      setConfirm(null);
    };
    if (hit.links.length)
      setConfirm({
        text: t(
          `Damit wird auch ${hit.links.length === 1 ? 'eine Verknüpfung' : hit.links.length + ' Verknüpfungen'} (Disulfidbrücke) entfernt.`,
          `This also removes ${hit.links.length === 1 ? 'a link' : hit.links.length + ' links'} (disulfide bridge).`,
        ),
        run,
      });
    else run();
  };
  const typeText = (text: string) => {
    if (!strand) return;
    const r = readCodes(strand.kind, text);
    if ('problem' in r)
      setHint(
        t(
          `„${r.problem.char}“ ist kein Baustein dieser Kette. Erlaubt: `,
          `“${r.problem.char}” is not a code of this chain. Allowed: `,
        ) + allowedCodes(strand.kind).split('').join(' '),
      );
    else if (r.codes.length) insert(r.codes);
  };
  /** Pasted text: one sequence goes in at the caret; further FASTA records or HELM chains become documents. */
  const pasteText = (text: string) => {
    if (!text.trim() || p.type === 'synthetic') return;
    if (p.locked) return lockedHint();
    const read = readSequenceText(text);
    let chains: Strand[] = [];
    if (read.format === 'helm') {
      if (!read.polymer) {
        setHint(read.diagnostics.map(d => d.text).join(' '));
        return;
      }
      const wrong = read.polymer.strands.find(s => s.kind !== p.type);
      if (wrong) {
        setHint(
          t('Der HELM-Text enthält eine Kette anderer Art: ', 'The HELM text has a chain of another kind: ') +
            wrong.name,
        );
        return;
      }
      chains = read.polymer.strands;
    } else {
      const records = 'records' in read ? read.records : [];
      if (records.length <= 1) {
        typeText(records[0]?.codes ?? '');
        return;
      }
      const made = strandsFrom(records, p.type as BioKind);
      chains = made.strands;
      if (made.diagnostics.length)
        setHint(
          made.diagnostics.map(d => (d.record ? t('Eintrag ', 'Record ') + d.record + ': ' : '') + d.text).join(' '),
        );
    }
    if (!chains.length) return;
    insert(chains[0].codes, 'Sequenz einfügen');
    if (chains.length > 1)
      addDocuments(
        chains.slice(1).map((s, i) => ({
          ...newPolymer(p.type, (s.description || p.name + ' ' + (i + 2)).slice(0, 80)),
          strands: [s],
        })),
        t(
          `Der erste Eintrag ist eingefügt; die ${chains.length - 1} weiteren sind eigene Dokumente (ein Molekül je Dokument).`,
          `The first record is inserted; the ${chains.length - 1} others are documents of their own (one molecule per document).`,
        ),
      );
  };
  /** Content from a file or an online entry: replaces this document's content (asked first when it has some). */
  const replaceWith = (made: Attachable, what: string) => {
    const next = { ...made.polymer, id: p.id, folderId: p.folderId };
    if (next.type !== p.type) {
      store.addPolymer(made.polymer, p.folderId, made.attachment);
      props.onNotice(
        t(
          'Der Eintrag ist von anderer Art als dieses Dokument; er wurde als neues Dokument angelegt.',
          'The entry is of another kind than this document; it was created as a new document.',
        ),
      );
      return;
    }
    const run = () => {
      commit(next, what, made.attachment);
      setCaret(next.strands[0] ? { strand: next.strands[0].id, anchor: 0, focus: 0 } : null);
      setView(next.structures?.length ? '3d' : 'sequence');
      setConfirm(null);
    };
    const hasContent = p.strands.some(s => s.codes.length) || !!p.structures?.length;
    if (hasContent)
      setConfirm({
        text: t(
          `„${p.name}“ hat schon Inhalt. Durch „${made.polymer.name}“ ersetzen? (Rückgängig bleibt möglich.)`,
          `“${p.name}” already has content. Replace it with “${made.polymer.name}”? (Undo stays possible.)`,
        ),
        label: t('Ersetzen', 'Replace'),
        run,
      });
    else run();
  };
  const loadFile = async () => {
    setLoadMenu(false);
    try {
      const f = await window.studio.readMacromolecule();
      if (!f) return;
      const loaded = await fromFile(f, p.type as BioKind);
      replaceWith(loaded.made[0], 'Datei laden');
      if (loaded.made.length > 1)
        addDocuments(
          loaded.made.slice(1).map(m => m.polymer),
          t(
            `${loaded.made.length - 1} weitere Sequenzen der Datei sind eigene Dokumente.`,
            `${loaded.made.length - 1} more sequences of the file are documents of their own.`,
          ),
        );
      if (loaded.notes.length) setHint(loaded.notes.join(' '));
    } catch (e) {
      props.onError(e);
    }
  };
  const selectedText = () => (strand && range ? strand.codes.slice(range.from, range.to + 1).join('') : '');
  props.actions.current = {
    copy: async () => {
      const text = selectedText() || (strand ? strand.codes.join('') : '');
      if (text) await window.studio.clipboardWrite({ text });
    },
    cut: async () => {
      const text = selectedText();
      if (!text) return;
      await window.studio.clipboardWrite({ text });
      removeSelected(false);
    },
    paste: async () => {
      const { text } = await window.studio.clipboardRead();
      pasteText(text || '');
    },
    selectAll: () => strand && setCaret({ strand: strand.id, anchor: 0, focus: strand.codes.length }),
    picture: () => viewSvg(p, ZOOMABLE.includes(view) && view !== 'sequence' ? view : 'sequence', range),
  };
  const find = () => {
    const q = query.trim();
    if (!q || !strand) return;
    if (/^\d+$/.test(q)) {
      const i = Math.min(strand.codes.length, Math.max(1, Number(q))) - 1;
      setCaret({ strand: strand.id, anchor: i, focus: i + 1 });
      setRevealKey(k => k + 1);
      return;
    }
    const r = readCodes(strand.kind, q);
    if ('problem' in r) {
      setHint(
        t('Suche: nur Bausteine dieser Kette oder eine Position.', 'Search: only codes of this chain or a position.'),
      );
      return;
    }
    const motif = r.codes.join(''),
      seq = strand.codes.join('');
    const from = caret && caret.strand === strand.id ? Math.max(caret.anchor, caret.focus) : 0;
    let k = seq.indexOf(motif, from);
    if (k < 0) k = seq.indexOf(motif);
    if (k < 0) setHint(t(`„${motif}“ kommt nicht vor.`, `“${motif}” does not occur.`));
    else {
      setCaret({ strand: strand.id, anchor: k, focus: k + motif.length });
      setRevealKey(n => n + 1);
    }
  };
  const goTo = (n: Note) => {
    if (!n.position) return;
    setView('sequence');
    setCaret({ strand: n.position.strand, anchor: n.position.index, focus: n.position.index + 1 });
    setRevealKey(k => k + 1);
  };
  // The pictures (bead chain, double strand, symbols, secondary structure) break their rows at the width of the view.
  const pictureBox = useRef<HTMLDivElement>(null);
  const [pictureWidth, setPictureWidth] = useState(800);
  useLayoutEffect(() => {
    const el = pictureBox.current;
    if (!el) return;
    const measure = () => setPictureWidth(el.clientWidth - 4);
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((zooms.get(viewRef.current) ?? 1) * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      o.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, [view === 'sequence' || view === '3d' || view === 'analysis']);
  const viewRef = useRef(view);
  viewRef.current = view;
  const svg = useMemo(
    () =>
      view === 'sequence' || view === '3d' || view === 'analysis'
        ? ''
        : zoomed(viewSvg(p, view, range, Math.max(320, pictureWidth / zoom), section), zoom),
    [p, view, range?.from, range?.to, range?.strand, pictureWidth, zoom, section],
  );
  const zoomControl = ZOOMABLE.includes(view) && (
    <div className="poly-zoom" role="group" aria-label={t('Größe', 'Size')}>
      <button
        onClick={() => setZoom(zoom / 1.2)}
        title={t('Kleiner (Strg+Mausrad)', 'Smaller (Ctrl+wheel)')}
        aria-label={t('Kleiner', 'Smaller')}
      >
        <Minus size={14} />
      </button>
      <button
        className="poly-zoom-value"
        onClick={() => setZoom(1)}
        title={t('Auf 100 % zurücksetzen', 'Reset to 100 %')}
      >
        {Math.round(zoom * 100)} %
      </button>
      <button
        onClick={() => setZoom(zoom * 1.2)}
        title={t('Größer (Strg+Mausrad)', 'Larger (Ctrl+wheel)')}
        aria-label={t('Größer', 'Larger')}
      >
        <Plus size={14} />
      </button>
    </div>
  );
  // Structures that no longer fit the sequence (it was edited after they were laid onto it): a message outside the 3D
  // view (which says so itself, with the button to bring the structure up to date). Closed with ×, until another
  // structure goes out of date.
  const stale = (p.structures || []).filter(c =>
    c.chains.some(x => p.strands.find(y => y.id === x.strand)?.codes.join('') !== x.codes),
  );
  const staleKey = stale.map(c => c.key).join(',');
  const [staleClosed, setStaleClosed] = useState('');
  const staleBar = stale.length > 0 && staleKey !== staleClosed && view !== '3d' && (
    <div className="poly-confirm poly-stale" role="status">
      <span>
        {stale.length === 1
          ? t(
              `Die Sequenz passt nicht mehr zur 3D-Struktur „${structureLabel(stale[0])}“. In der 3D-Ansicht lässt sie sich neu berechnen bzw. neu laden.`,
              `The sequence no longer fits the 3D structure “${structureLabel(stale[0])}”. In the 3D view it can be computed or loaded again.`,
            )
          : t(
              `Die Sequenz passt nicht mehr zu ${stale.length} 3D-Strukturen. In der 3D-Ansicht lassen sie sich neu berechnen bzw. neu laden.`,
              `The sequence no longer fits ${stale.length} 3D structures. In the 3D view they can be computed or loaded again.`,
            )}
      </span>
      <button
        className="primary"
        onClick={() => {
          chooseStructure(stale[0].key);
          setView('3d');
        }}
      >
        {t('Zur 3D-Ansicht', 'To the 3D view')}
      </button>
      <button
        onClick={() => setStaleClosed(staleKey)}
        aria-label={t('Meldung schließen', 'Close the message')}
        title={t('Meldung schließen', 'Close the message')}
      >
        <X size={14} />
      </button>
    </div>
  );
  const lockBar = p.locked && view !== '3d' && view !== 'analysis' && (
    <div className="poly-lock" role="status">
      <Lock size={14} />
      <span>
        {t(
          'Aus der Datenbank geöffnet: Die Sequenz ist schreibgeschützt, damit der Eintrag nicht versehentlich verändert wird.',
          'Opened from a database: the sequence is protected so that the entry is not changed by accident.',
        )}
      </span>
      {!props.readonly && (
        <button onClick={() => commit({ ...p, locked: undefined }, 'Bearbeitung der Sequenz erlauben')}>
          <LockOpen size={14} /> {t('Bearbeitung erlauben', 'Allow editing')}
        </button>
      )}
    </div>
  );
  const confirmBar = confirm && (
    <div className="poly-confirm" role="alertdialog">
      <span>{confirm.text}</span>
      <button className="danger-button" onClick={confirm.run}>
        {confirm.label || t('Entfernen', 'Remove')}
      </button>
      <button onClick={() => setConfirm(null)}>{t('Abbrechen', 'Cancel')}</button>
    </div>
  );
  const tabs = (
    <div className="poly-tabs" role="tablist">
      {views.map(v => (
        <button
          key={v.id}
          role="tab"
          aria-selected={view === v.id}
          className={view === v.id ? 'active' : ''}
          onClick={() => setView(v.id)}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
  const three = (
    <Polymer3D
      polymer={p}
      strand={strand}
      selection={range}
      readonly={props.readonly}
      onPick={(s, i) => setCaret({ strand: s, anchor: i, focus: i + 1 })}
      onClear={() => caret && setCaret({ ...caret, anchor: caret.focus })}
      tab={structureTab}
      onTab={chooseStructure}
      onError={props.onError}
      onNotice={props.onNotice}
      onSettings={props.onSettings}
      commit={commit}
    />
  );

  if (p.type === 'synthetic')
    return (
      <div className="poly-editor">
        <aside className="poly-palette">
          <SyntheticPalette
            polymer={p}
            readonly={props.readonly}
            commit={commit}
            onError={props.onError}
            onNotice={props.onNotice}
          />
        </aside>
        <section className="poly-center">
          <div className="poly-toolbar">
            <span className="poly-kind">{t('Kunststoff', 'Plastic')}</span>
            {tabs}
          </div>
          {view === '3d' ? (
            three
          ) : (
            <div
              className="poly-picture"
              ref={pictureBox}
              dangerouslySetInnerHTML={{ __html: viewSvg(p, 'topology') }}
            />
          )}
        </section>
        <aside className="poly-properties">
          <SyntheticPanel
            polymer={p}
            readonly={props.readonly}
            commit={commit}
            onError={props.onError}
            onOpenMolecule={props.onOpenMolecule}
          />
        </aside>
      </div>
    );

  const kindText = { peptide: t('Peptid / Protein', 'Peptide / protein'), dna: 'DNA', rna: 'RNA' }[p.type as BioKind];
  return (
    <div className="poly-editor">
      <aside className="poly-palette">
        <BioPalette
          polymer={p}
          strand={strand}
          readonly={props.readonly || p.locked}
          onInsert={c => insert([c], 'Baustein einfügen')}
        />
        {strand && <FormSection polymer={p} strand={strand} readonly={props.readonly || p.locked} commit={commit} />}
        {p.strands.length > 1 && (
          <ChainList
            polymer={p}
            active={strand?.id}
            readonly={props.readonly}
            onPick={s => setCaret({ strand: s.id, anchor: 0, focus: 0 })}
            commit={commit}
            onExtract={s =>
              addDocuments(
                [
                  {
                    ...newPolymer(p.type, (p.name + ' – ' + s.name).slice(0, 80)),
                    strands: [{ ...s, ids: s.ids, next: s.next }],
                    links: p.links.filter(l => l.a.strand === s.id && l.b.strand === s.id),
                  },
                ],
                t(
                  `„${s.name}“ ist jetzt auch ein eigenes Dokument (ohne 3D-Struktur).`,
                  `“${s.name}” is now also a document of its own (without 3D structure).`,
                ),
              )
            }
          />
        )}
      </aside>
      <section className="poly-center">
        <div className="poly-toolbar">
          <span className="poly-kind">{kindText}</span>
          {tabs}
          {zoomControl}
          {view === 'symbols' && (
            <label
              className="poly-3d-field"
              title={t('Wie viele Basenpaare bis zum Umbruch', 'How many base pairs before the break')}
            >
              <span>
                {p.type === 'rna'
                  ? t('Basen je Abschnitt', 'Bases per section')
                  : t('Basenpaare je Abschnitt', 'Base pairs per section')}
              </span>
              <select
                value={section}
                onChange={e => {
                  symbolSection = Number(e.target.value);
                  setSection(symbolSection);
                }}
              >
                {[5, 8, 10, 12, 15, 20, 25, 30, 40, 50].map(n => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {view === 'sequence' && (
            <label
              className="check poly-colour-toggle"
              title={t('Buchstaben nach Art färben', 'Colour letters by kind')}
            >
              <input
                type="checkbox"
                checked={coloured}
                onChange={e => {
                  colouredLetters = e.target.checked;
                  setColoured(e.target.checked);
                }}
              />
              {t('Farbig', 'Colours')}
            </label>
          )}
          <span className="poly-toolbar-end">
            <span className="poly-menu">
              <button
                onClick={() => setLoadMenu(x => !x)}
                disabled={props.readonly}
                aria-haspopup="menu"
                aria-expanded={loadMenu}
              >
                <FileUp size={14} /> {t('Laden', 'Load')} <ChevronDown size={13} />
              </button>
              {loadMenu && (
                <span className="poly-menu-list" role="menu" onMouseLeave={() => setLoadMenu(false)}>
                  <button role="menuitem" onClick={loadFile}>
                    <FileUp size={14} /> {t('Datei … (PDB, mmCIF, FASTA, HELM)', 'File… (PDB, mmCIF, FASTA, HELM)')}
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setLoadMenu(false);
                      setSearching(true);
                    }}
                  >
                    <Globe size={14} /> {t('Online suchen …', 'Search online…')}
                  </button>
                </span>
              )}
            </span>
            <form
              className="poly-search"
              onSubmit={e => {
                e.preventDefault();
                find();
              }}
            >
              <input
                aria-label={t('Position oder Motiv suchen', 'Find a position or motif')}
                placeholder={t('Position oder Motiv …', 'Position or motif…')}
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              <button type="submit" title={t('Suchen', 'Find')} aria-label={t('Suchen', 'Find')}>
                <Search size={15} />
              </button>
            </form>
          </span>
        </div>
        {hint && (
          <div className="poly-hint" role="status">
            {hint}
          </div>
        )}
        {lockBar}
        {staleBar}
        {confirmBar}
        {view === '3d' ? (
          three
        ) : view === 'analysis' && strand ? (
          <AnalysisView
            strand={strand}
            onSelect={(from, to) => setCaret({ strand: strand.id, anchor: from, focus: to + 1 })}
            onTranslate={(protein, name) => {
              addDocuments(
                [
                  {
                    ...newPolymer('peptide', (p.name + ' – ' + name).slice(0, 80)),
                    strands: [newStrand('peptide', [...protein], 'A')],
                  },
                ],
                t(`„${name}“ als Protein angelegt.`, `Created “${name}” as a protein.`),
              );
            }}
          />
        ) : view === 'sequence' ? (
          <SequenceView
            polymer={p}
            caret={caret}
            readonly={props.readonly}
            revealKey={revealKey}
            zoom={zoom}
            coloured={coloured}
            onZoom={setZoom}
            onCaret={setCaret}
            onType={typeText}
            onDelete={removeSelected}
            onPaste={pasteText}
            onCopy={selectedText}
          />
        ) : (
          <div
            className="poly-picture"
            ref={pictureBox}
            onClick={e => {
              const hit = (e.target as Element).closest('[data-index]');
              if (!hit) return;
              const s = hit.getAttribute('data-strand')!,
                i = Number(hit.getAttribute('data-index'));
              setCaret(
                e.shiftKey && caret?.strand === s
                  ? { strand: s, anchor: Math.min(caret.anchor, i), focus: Math.max(caret.focus, i + 1) }
                  : { strand: s, anchor: i, focus: i + 1 },
              );
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        )}
      </section>
      <aside className="poly-properties">
        <BioProperties
          polymer={p}
          strand={strand}
          range={range}
          readonly={props.readonly}
          commit={commit}
          onGoTo={goTo}
          onSelect={(strandId, from, to) => {
            setCaret({ strand: strandId, anchor: from, focus: to + 1 });
            setRevealKey(k => k + 1);
          }}
          onError={props.onError}
          onNotice={props.onNotice}
          onOpenMolecule={props.onOpenMolecule}
          onNewDocument={(doc, text) => addDocuments([doc], text)}
          structure={shownStructure}
        />
      </aside>
      {searching && (
        <CompactDialog label={t('Online suchen', 'Search online')} onClose={() => setSearching(false)} wide>
          <div className="library-dialog poly-new">
            <h2>{t('Online suchen und in dieses Dokument laden', 'Search online and load into this document')}</h2>
            <OnlineSearch
              kind={p.type as BioKind}
              onTake={(made, what) => {
                setSearching(false);
                replaceWith(made, what);
              }}
              onError={props.onError}
            />
            <div className="button-row">
              <button type="button" onClick={() => setSearching(false)}>
                {t('Schließen', 'Close')}
              </button>
            </div>
          </div>
        </CompactDialog>
      )}
    </div>
  );
}

// ——— Left: building blocks, the form of the chain, subunits ———
function BioPalette(p: { polymer: Polymer; strand?: Strand; readonly?: boolean; onInsert: (code: string) => void }) {
  const kind = p.strand?.kind ?? (p.polymer.type as BioKind);
  const codes =
    kind === 'peptide' ? AMINO.split('') : kind === 'dna' ? ['A', 'C', 'G', 'T', 'N'] : ['A', 'C', 'G', 'U', 'N'];
  return (
    <section className="poly-block">
      <h3>{kind === 'peptide' ? t('Aminosäuren', 'Amino acids') : t('Nukleotide', 'Nucleotides')}</h3>
      <div className={'poly-codes ' + kind}>
        {codes.map(c => (
          <button
            key={c}
            disabled={p.readonly || !p.strand}
            title={residueName(kind, c) + ' – ' + t('an der Schreibmarke einfügen', 'insert at the caret')}
            onMouseDown={e => e.preventDefault()}
            onClick={() => p.onInsert(c)}
          >
            <b>{c}</b>
            {kind === 'peptide' && <small>{CODES[c]}</small>}
          </button>
        ))}
      </div>
      <p className="hint">{t('Oder direkt in der Sequenz tippen.', 'Or type straight into the sequence.')}</p>
    </section>
  );
}

/** One choice of two or three that exclude each other, as a row of buttons. */
function Choice<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string, string?][];
  disabled?: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div className="poly-choice" role="radiogroup" aria-label={p.label}>
      <span>{p.label}</span>
      <div>
        {p.options.map(([v, text, title]) => (
          <button
            key={v}
            role="radio"
            aria-checked={p.value === v}
            className={p.value === v ? 'active' : ''}
            disabled={p.disabled}
            title={title}
            onClick={() => p.value !== v && p.onChange(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The form of the chain and its ends (user's test 28.11.2026: separate check boxes were unclear and allowed
 * combinations that exclude each other). A ring has no ends: choosing it clears them; the ends are only offered for a
 * linear chain. One molecule per document: no adding of chains. */
function FormSection(p: {
  polymer: Polymer;
  strand: Strand;
  readonly?: boolean;
  commit: (next: Polymer, what: string) => void;
}) {
  const pol = p.polymer,
    s = p.strand;
  const set = (patch: Partial<Strand>, what: string) =>
    p.commit({ ...pol, strands: pol.strands.map(x => (x.id === s.id ? { ...x, ...patch } : x)) }, what);
  const peptide = pol.type === 'peptide';
  return (
    <section className="poly-block">
      <h3>{peptide ? t('Form und Enden', 'Form and ends') : t('Form, Enden und Stränge', 'Form, ends and strands')}</h3>
      <div className="poly-strand-settings">
        {pol.type !== 'rna' && (
          <Choice
            label={t('Form', 'Form')}
            value={s.circular ? 'ring' : 'linear'}
            disabled={p.readonly}
            options={[
              ['linear', t('Linear', 'Linear'), t('Kette mit zwei Enden', 'Chain with two ends')],
              [
                'ring',
                peptide ? t('Zyklisch', 'Cyclic') : t('Ringförmig', 'Circular'),
                peptide
                  ? t('Anfang und Ende durch eine Peptidbindung verbunden', 'Start and end joined by a peptide bond')
                  : t('Ring ohne Enden, z. B. ein Plasmid', 'Ring without ends, e.g. a plasmid'),
              ],
            ]}
            onChange={v =>
              v === 'ring'
                ? set({ circular: true, start: false, end: false }, 'Ringschluss ändern')
                : set({ circular: false }, 'Ringschluss ändern')
            }
          />
        )}
        {s.circular ? (
          <p className="hint">
            {peptide
              ? t(
                  'Im Ring ist das N-Ende mit dem C-Ende verbunden: Es gibt keine freien Enden, also auch keine Endladungen. Formel −H₂O gegenüber der offenen Kette.',
                  'In the ring the N-terminus is joined to the C-terminus: there are no free ends and so no terminal charges. Formula −H₂O compared with the open chain.',
                )
              : t(
                  'Im Ring ist das 3′-Ende mit dem 5′-Ende verbunden (eine Phosphodiesterbindung mehr). Die 3D-Ansicht biegt die Helix zum Ring.',
                  'In the ring the 3′ end is joined to the 5′ end (one more phosphodiester bond). The 3D view bends the helix into a ring.',
                )}
          </p>
        ) : (
          <>
            <Choice
              label={peptide ? t('N-Ende', 'N-terminus') : t('5′-Ende', '5′ end')}
              value={s.start ? 'mod' : 'free'}
              disabled={p.readonly}
              options={
                peptide
                  ? [
                      ['free', t('frei (H₂N–)', 'free (H₂N–)'), t('Freie Aminogruppe', 'Free amino group')],
                      [
                        'mod',
                        t('acetyliert (Ac–)', 'acetylated (Ac–)'),
                        t('N-Acetylgruppe, ungeladen', 'N-acetyl group, uncharged'),
                      ],
                    ]
                  : [
                      ['free', '5′-OH', t('Freie Hydroxygruppe', 'Free hydroxy group')],
                      ['mod', t('5′-Phosphat', '5′-phosphate'), t('Phosphat am 5′-Ende', 'Phosphate on the 5′ end')],
                    ]
              }
              onChange={v => set({ start: v === 'mod' }, 'Ende ändern')}
            />
            <Choice
              label={peptide ? t('C-Ende', 'C-terminus') : t('3′-Ende', '3′ end')}
              value={s.end ? 'mod' : 'free'}
              disabled={p.readonly}
              options={
                peptide
                  ? [
                      ['free', t('frei (–COOH)', 'free (–COOH)'), t('Freie Carboxygruppe', 'Free carboxy group')],
                      [
                        'mod',
                        t('Amid (–CONH₂)', 'amide (–CONH₂)'),
                        t('C-terminales Amid, ungeladen', 'C-terminal amide, uncharged'),
                      ],
                    ]
                  : [
                      ['free', '3′-OH', t('Freie Hydroxygruppe', 'Free hydroxy group')],
                      ['mod', t('3′-Phosphat', '3′-phosphate'), t('Phosphat am 3′-Ende', 'Phosphate on the 3′ end')],
                    ]
              }
              onChange={v => set({ end: v === 'mod' }, 'Ende ändern')}
            />
          </>
        )}
        {pol.type === 'dna' && (
          <Choice
            label={t('Kennzahlen für', 'Key figures for')}
            value={pol.double ? 'double' : 'single'}
            disabled={p.readonly}
            options={[
              [
                'single',
                t('Einzelstrang', 'Single strand'),
                t('Nur der eingegebene Strang', 'Only the strand entered'),
              ],
              [
                'double',
                t('Doppelstrang', 'Double strand'),
                t(
                  'Mit dem Gegenstrang: Masse, Formel und ε beider Stränge',
                  'With the complementary strand: mass, formula and ε of both',
                ),
              ],
            ]}
            onChange={v => p.commit({ ...pol, double: v === 'double' }, 'Doppelstrang ändern')}
          />
        )}
      </div>
    </section>
  );
}

/** The subunits of a complex read from a structure (or an older document with several chains). */
function ChainList(p: {
  polymer: Polymer;
  active?: string;
  readonly?: boolean;
  onPick: (s: Strand) => void;
  onExtract: (s: Strand) => void;
  commit: (next: Polymer, what: string) => void;
}) {
  const pol = p.polymer;
  return (
    <section className="poly-block">
      <h3>
        {pol.structures?.length
          ? t('Untereinheiten (aus der Struktur)', 'Subunits (from the structure)')
          : t('Ketten', 'Chains')}
      </h3>
      <div className="poly-strands">
        {pol.strands.map(x => (
          <div key={x.id} className={'poly-strand-row' + (x.id === p.active ? ' active' : '')}>
            <button className={x.id === p.active ? 'active' : ''} onClick={() => p.onPick(x)}>
              <span>{x.name}</span>
              <small>{x.codes.length}</small>
            </button>
            <button
              className="poly-icon-button"
              disabled={p.readonly}
              title={t('Als eigenes Dokument anlegen', 'Create as a document of its own')}
              aria-label={t('Als eigenes Dokument anlegen', 'Create as a document of its own')}
              onClick={() => p.onExtract(x)}
            >
              <ArrowRightLeft size={13} />
            </button>
          </div>
        ))}
      </div>
      <p className="hint">
        {pol.structures?.length
          ? t(
              'Ein Komplex aus der Struktur bleibt ein Molekül. Jede Untereinheit lässt sich als eigenes Dokument anlegen.',
              'A complex from the structure stays one molecule. Each subunit can be created as a document of its own.',
            )
          : t(
              'Ein Dokument beschreibt ein Molekül. Weitere Ketten als eigene Dokumente anlegen und hier entfernen.',
              'A document describes one molecule. Create further chains as documents of their own and remove them here.',
            )}
      </p>
      {!pol.structures?.length && p.active && (
        <button
          disabled={p.readonly}
          onClick={() =>
            p.commit(
              {
                ...pol,
                strands: pol.strands.filter(x => x.id !== p.active),
                links: pol.links.filter(l => l.a.strand !== p.active && l.b.strand !== p.active),
                features: pol.features.filter(f => f.strand !== p.active),
              },
              'Kette entfernen',
            )
          }
        >
          <Trash2 size={14} /> {t('Gewählte Kette entfernen', 'Remove the chosen chain')}
        </button>
      )}
    </section>
  );
}

// ——— Right: what the polymer is ———
function FactList({ facts }: { facts: Fact[] }) {
  return (
    <dl className="poly-facts">
      {facts.map(f => (
        <React.Fragment key={f.key}>
          <dt>{f.label}</dt>
          <dd>
            {f.value}
            {f.method && <small>{f.method}</small>}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function BioProperties(p: {
  polymer: Polymer;
  strand?: Strand;
  range: { strand: string; from: number; to: number } | null;
  readonly?: boolean;
  commit: (next: Polymer, what: string) => void;
  onGoTo: (n: Note) => void;
  /** Selects residues from index `from` to `to` of a chain (a region or a bridge clicked in the lists). */
  onSelect: (strand: string, from: number, to: number) => void;
  onError: (e: unknown) => void;
  onNotice: (text: string) => void;
  onOpenMolecule: (name: string, smiles: string) => Promise<void>;
  /** A new document next to this one (translation, complement). */
  onNewDocument: (doc: Polymer, notice: string) => void;
  /** The structure on the open 3D tab (its origin is shown). */
  structure?: Coordinates;
}) {
  const pol = p.polymer,
    s = p.strand;
  const complex = useMemo(() => complexFacts(pol), [pol]);
  const facts = useMemo(() => (s ? strandFacts(pol, s) : undefined), [pol, s]);
  const part = useMemo(() => {
    if (!s || !p.range) return undefined;
    const sub: Strand = {
      ...s,
      codes: s.codes.slice(p.range.from, p.range.to + 1),
      ids: s.ids.slice(p.range.from, p.range.to + 1),
      circular: false,
      start: p.range.from === 0 && s.start,
      end: p.range.to === s.codes.length - 1 && s.end,
    };
    return strandFacts({ ...pol, links: [], double: false }, sub);
  }, [pol, s, p.range?.from, p.range?.to]);
  const [busy, setBusy] = useState(false);
  const [featureName, setFeatureName] = useState('');
  const cysteines = pol.strands.flatMap(x => x.codes.flatMap((c, i) => (c === 'C' ? [{ strand: x, i }] : [])));
  const [bridge, setBridge] = useState<[string, string]>(['', '']);
  const openAtoms = async () => {
    if (!s) return;
    // Only a selection opens as a molecule (user's test 28.11.2026): a whole polymer is no drawing.
    const r = p.range;
    if (!r) return;
    const a = strandPartSmiles(s, r.from, r.to, pol.name);
    if ('problem' in a) {
      p.onError(Error(a.problem));
      return;
    }
    setBusy(true);
    try {
      await p.onOpenMolecule(a.name, a.smiles);
    } catch (e) {
      p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  const newDocument = (type: BioKind, name: string, codes: string[]) => {
    const doc = newPolymer(type, name.slice(0, 80));
    doc.strands = [newStrand(type, codes, type === 'peptide' ? 'A' : type.toUpperCase())];
    p.onNewDocument(
      doc,
      t(
        `„${name}“ als eigenes Dokument angelegt (in der Projektleiste).`,
        `Created “${name}” as a document of its own (in the project bar).`,
      ),
    );
  };
  return (
    <div className="poly-props">
      <h2>{t('Eigenschaften', 'Properties')}</h2>
      {complex && (
        <section>
          <h3>{t(`Alle ${pol.strands.length} Ketten zusammen`, `All ${pol.strands.length} chains together`)}</h3>
          <FactList facts={complex} />
        </section>
      )}
      {!s ? (
        <p className="hint">{t('Noch keine Kette.', 'No chain yet.')}</p>
      ) : (
        <>
          <section>
            <h3>
              {s.name} · {facts?.length} {s.kind === 'peptide' ? t('Aminosäuren', 'amino acids') : t('Basen', 'bases')}
            </h3>
            {facts && <FactList facts={facts.facts} />}
            {facts && <NoteList notes={facts.notes} onGoTo={p.onGoTo} />}
            {facts && facts.composition.length > 0 && (
              <details className="poly-composition">
                <summary>{t('Zusammensetzung', 'Composition')}</summary>
                <div>
                  {facts.composition.map(([c, n]) => (
                    <span key={c}>
                      <b>{c}</b> {n} (
                      {((n / facts.length) * 100).toLocaleString(t('de-DE', 'en-US'), { maximumFractionDigits: 1 })} %)
                    </span>
                  ))}
                </div>
              </details>
            )}
          </section>
          {p.structure && <Origin polymer={pol} strand={s} structure={p.structure} />}
          {pol.origin && <SequenceOrigin polymer={pol} />}
          {pol.notes && <p className="warning poly-note">{pol.notes}</p>}
          <section>
            <h3>{t('Auswahl', 'Selection')}</h3>
            {p.range && part ? (
              <>
                <p className="poly-range">
                  {p.range.from === p.range.to
                    ? `${residueShort(s, p.range.from)} ${p.range.from + 1}`
                    : t('Position ', 'Position ') +
                      `${p.range.from + 1}–${p.range.to + 1} · ${part.length} ` +
                      t('Bausteine', 'residues')}
                </p>
                <FactList facts={part.facts.filter(f => ['formula', 'average', 'mono'].includes(f.key))} />
              </>
            ) : (
              <p className="hint">
                {t(
                  'Bausteine anklicken oder mit Umschalt+Pfeil auswählen. Ohne Auswahl gilt die ganze Kette.',
                  'Click residues or select with Shift+arrow. Without a selection the whole chain counts.',
                )}
              </p>
            )}
            <div className="poly-actions">
              <button
                disabled={busy || !p.range}
                onClick={openAtoms}
                title={
                  p.range
                    ? t(
                        'Die Auswahl als normales Molekül anlegen; Änderungen daran ändern dieses Polymer nicht.',
                        'Creates the selection as an ordinary molecule; editing it does not change this polymer.',
                      )
                    : t('Zuerst Bausteine auswählen.', 'Select residues first.')
                }
              >
                <Atom size={15} />{' '}
                {busy
                  ? t('Wird gezeichnet …', 'Drawing…')
                  : t('Auswahl als Molekül öffnen (Kopie)', 'Open selection as molecule (copy)')}
              </button>
              {s.kind !== 'peptide' && (
                <>
                  <button
                    onClick={() => {
                      const codes = p.range
                        ? reverseComplement({ ...s, codes: s.codes.slice(p.range.from, p.range.to + 1) })
                        : reverseComplement(s);
                      newDocument(s.kind, pol.name + t(' – Gegenstrang', ' – complement'), codes);
                    }}
                    disabled={p.readonly}
                  >
                    <ArrowRightLeft size={15} />{' '}
                    {t('Gegenstrang als neues Dokument (5′→3′)', 'Complement as new document (5′→3′)')}
                  </button>
                  <button
                    onClick={() => {
                      const tr = translate(p.range ? { ...s, codes: s.codes.slice(p.range.from, p.range.to + 1) } : s);
                      if (!tr.protein) {
                        p.onError(
                          Error(
                            t(
                              'Kein Codon zum Übersetzen (oder das erste ist ein Stoppcodon).',
                              'No codon to translate (or the first is a stop codon).',
                            ),
                          ),
                        );
                        return;
                      }
                      newDocument('peptide', pol.name + t(' (übersetzt)', ' (translated)'), [...tr.protein]);
                    }}
                  >
                    {t('Übersetzen → neues Protein', 'Translate → new protein')}
                  </button>
                </>
              )}
            </div>
            {p.range && (
              <form
                className="poly-inline"
                onSubmit={e => {
                  e.preventDefault();
                  if (!featureName.trim()) return;
                  p.commit(
                    {
                      ...pol,
                      features: [
                        ...pol.features,
                        {
                          id: Math.random().toString(36).slice(2, 10),
                          name: featureName.trim().slice(0, 60),
                          strand: s.id,
                          from: s.ids[p.range!.from],
                          to: s.ids[p.range!.to],
                        },
                      ],
                    },
                    'Bereich markieren',
                  );
                  setFeatureName('');
                }}
              >
                <input
                  aria-label={t('Name des Bereichs', 'Region name')}
                  placeholder={t('Bereich benennen, z. B. His-Tag', 'Name the region, e.g. His tag')}
                  value={featureName}
                  onChange={e => setFeatureName(e.target.value)}
                  disabled={p.readonly}
                />
                <button type="submit" disabled={p.readonly || !featureName.trim()}>
                  {t('Markieren', 'Mark')}
                </button>
              </form>
            )}
          </section>
          {pol.features.length > 0 && (
            <section>
              <h3>{t('Markierte Bereiche', 'Marked regions')}</h3>
              <ul className="poly-list">
                {pol.features.map(f => {
                  const x = pol.strands.find(y => y.id === f.strand)!;
                  return (
                    <li key={f.id}>
                      <button
                        className="poly-list-pick"
                        title={t('In der Sequenz auswählen', 'Select in the sequence')}
                        onClick={() => p.onSelect(x.id, x.ids.indexOf(f.from), x.ids.indexOf(f.to))}
                      >
                        {f.name}: {x.ids.indexOf(f.from) + 1}–{x.ids.indexOf(f.to) + 1}
                      </button>
                      <button
                        aria-label={t('Bereich entfernen', 'Remove region')}
                        disabled={p.readonly}
                        onClick={() =>
                          p.commit({ ...pol, features: pol.features.filter(y => y.id !== f.id) }, 'Bereich entfernen')
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {pol.type === 'peptide' && (
            <section>
              <h3>
                <Link2 size={14} /> {t('Disulfidbrücken', 'Disulfide bridges')}
              </h3>
              <ul className="poly-list">
                {pol.links.map(l => {
                  const name = (r: { strand: string; residue: number }) => {
                    const x = pol.strands.find(y => y.id === r.strand)!;
                    return (pol.strands.length > 1 ? x.name + ':' : '') + 'C' + (x.ids.indexOf(r.residue) + 1);
                  };
                  return (
                    <li key={l.id}>
                      <button
                        className="poly-list-pick"
                        title={t('Die beiden Cysteine nacheinander zeigen', 'Show the two cysteines')}
                        onClick={() => {
                          // First click: the first cysteine; while it is selected: the second.
                          const a = pol.strands.find(y => y.id === l.a.strand)!,
                            b = pol.strands.find(y => y.id === l.b.strand)!;
                          const ia = a.ids.indexOf(l.a.residue),
                            ib = b.ids.indexOf(l.b.residue);
                          if (p.range?.strand === a.id && p.range.from === ia && p.range.to === ia)
                            p.onSelect(b.id, ib, ib);
                          else p.onSelect(a.id, ia, ia);
                        }}
                      >
                        {name(l.a)} – {name(l.b)}
                      </button>
                      <button
                        aria-label={t('Brücke entfernen', 'Remove bridge')}
                        disabled={p.readonly}
                        onClick={() =>
                          p.commit({ ...pol, links: pol.links.filter(y => y.id !== l.id) }, 'Disulfidbrücke entfernen')
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {cysteines.length >= 2 ? (
                <form
                  className="poly-inline"
                  onSubmit={e => {
                    e.preventDefault();
                    try {
                      const ref = (v: string) => {
                        const [sid, i] = v.split('/');
                        return { strand: sid, residue: pol.strands.find(x => x.id === sid)!.ids[Number(i)] };
                      };
                      p.commit(addLink(pol, 'disulfide', ref(bridge[0]), ref(bridge[1])), 'Disulfidbrücke anlegen');
                      setBridge(['', '']);
                    } catch (err) {
                      p.onError(err);
                    }
                  }}
                >
                  {[0, 1].map(k => (
                    <select
                      key={k}
                      aria-label={t('Cystein ', 'Cysteine ') + (k + 1)}
                      value={bridge[k]}
                      disabled={p.readonly}
                      onChange={e => setBridge(b => (k ? [b[0], e.target.value] : [e.target.value, b[1]]))}
                    >
                      <option value="">{t('Cystein …', 'Cysteine…')}</option>
                      {cysteines.map(c => (
                        <option key={c.strand.id + c.i} value={c.strand.id + '/' + c.i}>
                          {(pol.strands.length > 1 ? c.strand.name + ':' : '') + 'C' + (c.i + 1)}
                        </option>
                      ))}
                    </select>
                  ))}
                  <button type="submit" disabled={p.readonly || !bridge[0] || !bridge[1]}>
                    {t('Verbinden', 'Join')}
                  </button>
                </form>
              ) : (
                <p className="hint">
                  {t('Für eine Brücke braucht es zwei Cysteine (C).', 'A bridge needs two cysteines (C).')}
                </p>
              )}
            </section>
          )}
          {s.kind === 'rna' && s.codes.length > 0 && (
            <StructureInput
              polymer={pol}
              strand={s}
              readonly={p.readonly}
              commit={p.commit}
              onGoTo={index => p.onGoTo({ level: 'warning', text: '', position: { strand: s.id, index } })}
            />
          )}
          {s.kind !== 'peptide' && s.codes.length > 0 && (
            <section>
              <h3>{t('Gegenstrang', 'Complementary strand')}</h3>
              <p
                className="poly-mono"
                title={t('Paart Base für Base, gelesen 3′→5′', 'Pairs base by base, read 3′→5′')}
              >
                3′-{complementCodes(s).slice(0, 60).join('')}
                {s.codes.length > 60 ? '…' : ''}-5′
              </p>
              <p className="hint">
                {t('Revers-komplementär (5′→3′): ', 'Reverse complement (5′→3′): ')}
                <span className="poly-mono">
                  {reverseComplement(s).slice(0, 40).join('')}
                  {s.codes.length > 40 ? '…' : ''}
                </span>
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Where an imported polymer's coordinates come from, and the gaps of the chosen chain in the structure. */
function Origin({ strand, structure }: { polymer: Polymer; strand: Strand; structure: Coordinates }) {
  const c = structure,
    chain = c.chains.find(x => x.strand === strand.id);
  const edited = chain && chain.codes !== strand.codes.join('');
  return (
    <section>
      <h3>{t('Herkunft', 'Origin')}</h3>
      <dl className="poly-facts">
        <dt>{c.source === 'file' ? t('Datei', 'File') : t('Quelle', 'Source')}</dt>
        <dd>
          {c.source === 'file'
            ? c.name
            : c.source === 'rcsb'
              ? 'RCSB PDB'
              : c.source === 'alphafold'
                ? 'AlphaFold DB'
                : c.predictor === 'local'
                  ? t('ESMFold, auf diesem Rechner', 'ESMFold, on this computer')
                  : t('ESMFold (ESM Atlas, Meta)', 'ESMFold (ESM Atlas, Meta)')}
          {c.license && (
            <small>
              {c.license} · {t('abgerufen ', 'retrieved ')}
              {c.retrieved}
              {c.url ? ' · ' + c.url : ''}
            </small>
          )}
        </dd>
        {c.id && (
          <>
            <dt>{t('Eintrag', 'Entry')}</dt>
            <dd>{c.id}</dd>
          </>
        )}
        {c.identity !== undefined && c.source !== 'esmfold' && (
          <>
            <dt>{t('Gleiche Reste', 'Identical residues')}</dt>
            <dd>
              {Math.round(c.identity * 100)} %
              <small>
                {t('Abgleich mit der Sequenz dieses Polymers', 'Compared with the sequence of this polymer')}
              </small>
            </dd>
          </>
        )}
        {c.method && (
          <>
            <dt>{t('Methode', 'Method')}</dt>
            <dd>
              {c.method}
              {c.resolution ? ` · ${c.resolution.toLocaleString(t('de-DE', 'en-US'))} Å` : ''}
            </dd>
          </>
        )}
        {chain && (
          <>
            <dt>{t('Kette in der Datei', 'Chain in the file')}</dt>
            <dd>
              {chain.chain} · {t('Reste ', 'residues ')}
              {chain.numbers[0]}–{chain.numbers[chain.numbers.length - 1]}
            </dd>
          </>
        )}
      </dl>
      {c.identity !== undefined && c.identity < 0.95 && (
        <p className="warning poly-note">
          {t(
            `Andere Sequenz: Die Struktur gehört zu einem Molekül, das nur zu ${Math.round(c.identity * 100)} % mit diesem ` +
              `übereinstimmt. Für Vergleiche ist das so gewollt möglich; die Kennzahlen oben gelten für die eigene Sequenz.`,
            `Different sequence: the structure belongs to a molecule that matches this one by only ${Math.round(c.identity * 100)} ` +
              `%. That is allowed for comparisons; the key figures above are for this polymer's own sequence.`,
          )}
        </p>
      )}
      {chain && chain.gaps.length > 0 && (
        <p className="hint poly-note">
          {t('Lücken in der Struktur (nicht beobachtete Reste): ', 'Gaps in the structure (residues not observed): ')}
          {chain.gaps
            .map(([a, b]) => {
              // The residues between the last one seen and the next one seen.
              const from = Number.parseInt(a) + 1,
                to = Number.parseInt(b) - 1;
              return from === to ? String(from) : `${from}–${to}`;
            })
            .join(', ')}
          . {t('Die Sequenz enthält nur die beobachteten Reste.', 'The sequence holds the observed residues only.')}
        </p>
      )}
      {edited && (
        <p className="warning poly-note">
          {t(
            'Diese Kette wurde seit dem Import bearbeitet; die 3D-Struktur zeigt den Stand der Datei.',
            'This chain was edited since the import; the 3D structure shows the file as it was.',
          )}
        </p>
      )}
    </section>
  );
}

/** Where a sequence fetched online comes from: database, entry, version, licence and the day it was fetched. */
function SequenceOrigin({ polymer }: { polymer: Polymer }) {
  const o = polymer.origin!;
  const name = { uniprot: 'UniProt', ena: 'ENA', rnacentral: 'RNAcentral' }[o.source];
  return (
    <section>
      <h3>{t('Herkunft der Sequenz', 'Origin of the sequence')}</h3>
      <dl className="poly-facts">
        <dt>{t('Quelle', 'Source')}</dt>
        <dd>
          {name} {o.id}
          {o.version ? ` · ${t('Sequenzversion', 'sequence version')} ${o.version}` : ''}
          <small>
            {o.license} · {t('abgerufen ', 'retrieved ')}
            {o.retrieved} · {o.url}
          </small>
        </dd>
        {o.organism && (
          <>
            <dt>{t('Organismus', 'Organism')}</dt>
            <dd>{o.organism}</dd>
          </>
        )}
        {o.note && (
          <>
            <dt>{t('Hinweis', 'Note')}</dt>
            <dd>{o.note}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

/** “Glu” for a residue of a peptide, “A” (adenine …) for a base: what a single selected residue is. */
function residueShort(s: Strand, index: number): string {
  const c = s.codes[index];
  if (s.kind === 'peptide') return CODES[c] ?? c;
  return c;
}
