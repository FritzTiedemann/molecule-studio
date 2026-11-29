// The 3D view of every polymer:
// - DNA and RNA: an idealised model (schematic) and every atom of the idealised helix (a circular DNA bent into a
//   ring), and measured or loaded structures;
// - proteins: their structures – measured, predicted or from files – as tabs (since the user's test of 28.11.2026):
//   renamed by a double click, closed with ×, a new one with +; without a structure, the ways to make one
//   (StructureFinder); a structure search by shape; two tabs compared side by side or superposed; a structure saved
//   as a file;
// - synthetic polymers: one possible conformation of a stretch of chain (worker: ETKDGv3 + MMFF94).
// Residues are selected by clicking: a click adds a residue or takes it away again, “Clear selection” clears all –
// as atoms are selected in molecules. Every view can be saved or copied as a picture with a small mark naming where
// the structure comes from and “Molecule Studio”.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  GitCompare,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanSearch,
  X,
} from 'lucide-react';
import { label as t } from '../app-language';
import { store } from '../store';
import { chem } from '../core';
import { Viewer3D } from './Viewer3D';
import { savePicture } from './snapshot';
import { nucleicModel, MAX_ATOM_PAIRS, MIN_RING_PAIRS, type NucleicModel } from './nucleic-atoms';
import { SYMBOL_FILL } from './svg';
import {
  PLDDT_BANDS,
  plddtColour,
  plddtShares,
  plddtToPercent,
  refreshedStructure,
  structureForStrand,
} from './online';
import { chainParts } from './atoms';
import { chainPdb, compare, oneModel, residuesByModel, residuesOf, type Residue } from './structure3d';
import { niceTitle, readCoordinates, type CoordChain } from './coordinates';
import { CompareView } from './CompareView';
import {
  newId,
  structureLabel,
  structuresOf,
  unitById,
  withStructure,
  type BioKind,
  type Coordinates,
  type Polymer,
  type Strand,
} from './model';
import { StructureFinder } from './StructureFinder';
import type { Xyz } from './nucleic-template';

type Mode = 'model' | 'atoms' | 'file' | 'chain';
type Rep = 'cartoon' | 'cartoonSide' | 'trace' | 'sticks' | 'ballstick' | 'spheres' | 'surface';
type Colour = 'chain' | 'ss' | 'rainbow' | 'hydro' | 'element' | 'plddt' | 'base' | 'unit';
type Selection = { strand: string; from: number; to: number } | null;
type Commit = (next: Polymer, what: string, attachment?: { hash: string; file: any }) => void;

const BACKBONE = '#3fa7b8',
  HIGHLIGHT = '#f08c00';
const AMINO3: Record<string, string> = {
  ALA: 'A',
  ARG: 'R',
  ASN: 'N',
  ASP: 'D',
  CYS: 'C',
  GLN: 'Q',
  GLU: 'E',
  GLY: 'G',
  HIS: 'H',
  ILE: 'I',
  LEU: 'L',
  LYS: 'K',
  MET: 'M',
  PHE: 'F',
  PRO: 'P',
  SER: 'S',
  THR: 'T',
  TRP: 'W',
  TYR: 'Y',
  VAL: 'V',
};
// Kyte–Doolittle hydropathy: hydrophilic blue, hydrophobic orange.
const KD: Record<string, number> = {
  I: 4.5,
  V: 4.2,
  L: 3.8,
  F: 2.8,
  C: 2.5,
  M: 1.9,
  A: 1.8,
  G: -0.4,
  T: -0.7,
  S: -0.8,
  W: -0.9,
  Y: -1.3,
  P: -1.6,
  H: -3.2,
  E: -3.5,
  Q: -3.5,
  D: -3.5,
  N: -3.5,
  K: -3.9,
  R: -4.5,
};
const mix = (a: number[], b: number[], f: number) =>
  '#' +
  a
    .map((x, i) =>
      Math.round(x + (b[i] - x) * f)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export const hydroColour = (code: string) => {
  const v = KD[code];
  if (v === undefined) return '#c8cdd2';
  return v < 0 ? mix([230, 236, 242], [31, 120, 180], -v / 4.5) : mix([230, 236, 242], [230, 120, 20], v / 4.5);
};
const UNIT_COLOURS = ['#2f6db5', '#e0892a', '#3f9c5a', '#9b59b6'];
const PAIR: Record<string, string> = { A: 'T', T: 'A', G: 'C', C: 'G', U: 'A' };
const vec = (p: Xyz) => ({ x: p[0], y: p[1], z: p[2] });
const num = (x: number, d: number) =>
  x.toLocaleString(t('de-DE', 'en-US'), { minimumFractionDigits: d, maximumFractionDigits: d });

type ModelRow = { model: number; rmsd?: number; coverage?: number };
/** The chain of a downloaded file to use: the one named (if the file names it so), else the first of the kind. The
 * structure search names chains by their label, the file by the author's name; mostly both are the same. */
function chainOf(text: string, chain: string, kind: BioKind): string | undefined {
  const r = readCoordinates(text);
  if ('problem' in r) return undefined;
  return (r.chains.find(x => x.chain === chain && x.kind === kind) ?? r.chains.find(x => x.kind === kind))?.chain;
}

/** The models of an ensemble with their match to the model shown; some chosen and opened as tabs. */
function ModelPicker(p: {
  rows: ModelRow[];
  current?: number;
  readonly?: boolean;
  onOpen: (models: number[]) => Promise<void>;
}) {
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const flip = (m: number) => {
    const next = new Set(chosen);
    if (next.has(m)) next.delete(m);
    else next.add(m);
    setChosen(next);
  };
  return (
    <div className="poly-models">
      <div className="poly-models-head">
        <button onClick={() => setChosen(new Set(p.rows.map(r => r.model).filter(m => m !== p.current)))}>
          {t('Alle wählen', 'Select all')}
        </button>
        <button disabled={!chosen.size} onClick={() => setChosen(new Set())}>
          {t('Keine', 'None')}
        </button>
        <button
          className="primary"
          disabled={!chosen.size || busy || p.readonly}
          onClick={() => {
            setBusy(true);
            p.onOpen([...chosen].sort((a, b) => a - b))
              .then(() => setChosen(new Set()))
              .finally(() => setBusy(false));
          }}
        >
          {busy
            ? t('Öffnet …', 'Opening…')
            : chosen.size === 1
              ? t('Als neuen Tab öffnen', 'Open as a new tab')
              : chosen.size
                ? t(`${chosen.size} als neue Tabs öffnen`, `Open ${chosen.size} as new tabs`)
                : t('Als neue Tabs öffnen', 'Open as new tabs')}
        </button>
      </div>
      <ul>
        {p.rows.map(r => (
          <li key={r.model} className={r.model === p.current ? 'current' : ''}>
            <label className="check">
              <input type="checkbox" checked={chosen.has(r.model)} onChange={() => flip(r.model)} />
              {t('Modell', 'Model')} {r.model}
            </label>
            <span
              className="poly-badge measured"
              title={t('Abweichung (Cα) nach bester Überlagerung', 'Deviation (Cα) after the best superposition')}
            >
              RMSD {r.rmsd !== undefined ? num(r.rmsd, 2) + ' Å' : '–'}
            </span>
            <small>
              {r.coverage !== undefined
                ? t(
                    `${Math.round(Math.min(1, r.coverage) * 100)} % zugeordnet`,
                    `${Math.round(Math.min(1, r.coverage) * 100)} % paired`,
                  )
                : ''}
              {r.model === p.current ? ' · ' + t('in diesem Tab', 'on this tab') : ''}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Polymer3D(props: {
  polymer: Polymer;
  strand?: Strand;
  selection: Selection;
  readonly?: boolean;
  onPick: (strand: string, index: number) => void;
  /** No residue selected any more (the last one clicked away, or “Clear selection”). */
  onClear: () => void;
  onError: (e: unknown) => void;
  onNotice: (text: string) => void;
  onSettings: () => void;
  commit: Commit;
  /** The structure tab shown (a structure's key, or 'new'). */
  tab: string;
  onTab: (key: string) => void;
}) {
  const p = props.polymer,
    s = props.strand || p.strands[0],
    structures = structuresOf(p);
  const nucleic = p.type === 'dna' || p.type === 'rna';
  const modes: { id: Mode; label: string }[] = nucleic
    ? [
        { id: 'model', label: t('Modell', 'Model') },
        { id: 'atoms', label: t('Alle Atome', 'All atoms') },
        { id: 'file', label: t('Strukturen', 'Structures') + (structures.length ? ` (${structures.length})` : '') },
      ]
    : p.type === 'peptide'
      ? [{ id: 'file', label: '' }]
      : [{ id: 'chain', label: '' }];
  const [modeState, setMode] = useState<Mode>(
    nucleic && !structures.length ? 'model' : modes[0].id === 'model' ? 'file' : modes[0].id,
  );
  const mode = modes.some(m => m.id === modeState) ? modeState : modes[0].id;

  // ——— Structure tabs ———
  // The open tab is kept by the editor, so that the panel on the right names the structure shown.
  const tabState = props.tab;
  const setTab = (k: string) => {
    props.onTab(k);
    setPanel(null);
  };
  // A structure just added (finder, search, import) is shown at once.
  const lastStructure = useRef(p.structure);
  useEffect(() => {
    if (p.structure && p.structure !== lastStructure.current) setTab(p.structure);
    lastStructure.current = p.structure;
  }, [p.structure]);
  const c: Coordinates | undefined =
    structures.find(x => x.key === tabState) ?? (tabState === 'new' ? undefined : structures[0]);
  const tab = c ? c.key : 'new';
  const [panel, setPanel] = useState<null | 'search' | 'compare' | 'parts'>(null);
  const [compareWith, setCompareWith] = useState('');
  const [layout, setLayout] = useState<'side' | 'overlay'>('overlay');
  const [comparing, setComparing] = useState(false);
  const [renaming, setRenaming] = useState('');
  const [closing, setClosing] = useState<Coordinates | null>(null);

  const [rep, setRep] = useState<Rep>('cartoon');
  const [colour, setColour] = useState<Colour>('ss');
  const [spin, setSpin] = useState(false);
  const [wholeEntry, setWholeEntry] = useState(!!c?.whole);
  // A prediction is shown by its confidence, a measured structure by its secondary structure; a tab opened as
  // “whole file” shows every chain.
  useEffect(() => {
    if (c) setColour(c.source === 'alphafold' || c.source === 'esmfold' ? 'plddt' : 'ss');
    setWholeEntry(!!c?.whole);
  }, [c?.key]);
  const viewer = useRef<any>(null);

  // ——— Selection by clicking: residues as “strand:index” ———
  const fromRange = (sel: Selection) => {
    const out = new Set<string>();
    if (sel) for (let i = sel.from; i <= sel.to; i++) out.add(sel.strand + ':' + i);
    return out;
  };
  const [picked, setPicked] = useState<Set<string>>(() => fromRange(props.selection));
  useEffect(
    () => setPicked(fromRange(props.selection)),
    [props.selection?.strand, props.selection?.from, props.selection?.to],
  );
  const toggle = useRef<(strand: string, index: number) => void>(() => {});
  toggle.current = (strand, index) => {
    const next = new Set(picked),
      k = strand + ':' + index;
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setPicked(next);
    // One residue: the editor selects it too; none: the editor's selection goes.
    if (next.size === 1) {
      const [only] = [...next];
      const [st, i] = only.split(':');
      props.onPick(st, Number(i));
    } else if (!next.size) props.onClear();
  };
  const clearSelection = () => {
    setPicked(new Set());
    props.onClear();
  };
  const pickedIndices = (strand: string) =>
    [...picked].filter(k => k.startsWith(strand + ':')).map(k => Number(k.split(':')[1]));

  // ——— Synthetic polymers: a stretch computed in the worker ———
  const [count, setCount] = useState(12);
  const [chain, setChain] = useState<{
    key: string;
    molblock: string;
    units: number[];
    method: string;
    note?: string;
  } | null>(null);
  const [chainBusy, setChainBusy] = useState(false);
  const [chainProblem, setChainProblem] = useState('');
  const pieces = useMemo(() => (p.type === 'synthetic' ? chainParts(p, count) : null), [p, count]);
  const chainKey = pieces ? pieces.parts.join('.') : '';
  useEffect(() => {
    if (!pieces || chain?.key === chainKey) return;
    let alive = true;
    setChainBusy(true);
    setChainProblem('');
    chem('polymerChain3D', { parts: pieces.parts })
      .then((r: any) => {
        if (!alive) return;
        if (r.problem) setChainProblem(r.problem);
        else setChain({ key: chainKey, molblock: r.molblock, units: r.units, method: r.method, note: pieces.note });
      })
      .catch((e: unknown) => alive && setChainProblem(String((e as any)?.message || e)))
      .finally(() => alive && setChainBusy(false));
    return () => {
      alive = false;
    };
  }, [chainKey]);

  // ——— Nucleic acids: the idealised helix ———
  const model = useMemo<NucleicModel | null>(
    () => (nucleic && s && s.codes.length && (mode === 'model' || mode === 'atoms') ? nucleicModel(s) : null),
    [nucleic, s?.codes.join(''), s?.start, s?.end, s?.circular, mode],
  );
  const file = c ? store.state.document.attachments?.[c.attachment] : undefined;
  // One model of the file only (an NMR entry holds an ensemble of 10–40; drawn together they lie on top of each other).
  const shown3d = useMemo(() => (file && c ? oneModel(file.text, c.model) : null), [file?.text, c?.model]);
  const text = shown3d?.text || '';
  const models = shown3d?.models || [1];
  const matching = c ? c.chains.filter(x => p.strands.find(y => y.id === x.strand)?.codes.join('') === x.codes) : [];
  // The sequence was edited since the structure was laid onto it: the structure no longer fits.
  const outdated = !!c && matching.length < c.chains.length;
  const ownChains = c?.chains.map(x => x.chain) || [];
  const predicted = !!c && (c.source === 'alphafold' || c.source === 'esmfold');
  // The chains in the file: those of this polymer and the others (subunits, partners, DNA …).
  const fileChains = useMemo<CoordChain[]>(() => {
    if (!text || !c) return [];
    const r = readCoordinates(text, c.name);
    return 'problem' in r ? [] : r.chains;
  }, [text]);
  const otherChains = fileChains.filter(x => !ownChains.includes(x.chain));
  const onlyOwn = mode === 'file' && !!c && otherChains.length > 0 && !wholeEntry;
  // The chain this tab belongs to (for searching, comparing models, opening more tabs).
  const tabStrand = (c && p.strands.find(x => x.id === c.chains[0]?.strand)) || s;

  // Representations and colourings that make sense for what is shown.
  const reps: [Rep, string][] =
    mode === 'file'
      ? [
          ['cartoon', t('Band (Cartoon)', 'Cartoon')],
          ['cartoonSide', t('Band mit Seitenketten', 'Cartoon with side chains')],
          ['trace', t('Rückgrat-Spur', 'Backbone trace')],
          ['sticks', t('Stäbchen', 'Sticks')],
          ['ballstick', t('Kugel-Stab', 'Ball and stick')],
          ['spheres', t('Kalotten', 'Space filling')],
          ['surface', t('Oberfläche', 'Surface')],
        ]
      : mode === 'atoms'
        ? [
            ['sticks', t('Stäbchen', 'Sticks')],
            ['ballstick', t('Kugel-Stab', 'Ball and stick')],
            ['spheres', t('Kalotten', 'Space filling')],
            ['cartoon', t('Band (Cartoon)', 'Cartoon')],
          ]
        : mode === 'chain'
          ? [
              ['ballstick', t('Kugel-Stab', 'Ball and stick')],
              ['sticks', t('Stäbchen', 'Sticks')],
              ['spheres', t('Kalotten', 'Space filling')],
            ]
          : [];
  const colours: [Colour, string][] =
    mode === 'file'
      ? [
          ['ss', t('Sekundärstruktur', 'Secondary structure')],
          ['chain', t('Kette', 'Chain')],
          ['rainbow', t('Regenbogen (Anfang → Ende)', 'Rainbow (start → end)')],
          ...(p.type === 'peptide' ? ([['hydro', t('Hydrophobie', 'Hydrophobicity')]] as [Colour, string][]) : []),
          ['element', t('Element', 'Element')],
          ...(predicted ? ([['plddt', t('Vertrauen (pLDDT)', 'Confidence (pLDDT)')]] as [Colour, string][]) : []),
        ]
      : mode === 'atoms'
        ? [
            ['base', t('Basen', 'Bases')],
            ['element', t('Element', 'Element')],
            ['chain', t('Strang', 'Strand')],
          ]
        : mode === 'chain'
          ? [
              ['unit', t('Wiederholungseinheiten', 'Repeat units')],
              ['element', t('Element', 'Element')],
            ]
          : [];
  const repNow: Rep = reps.some(r => r[0] === rep) ? rep : reps[0]?.[0] || 'cartoon';
  const colourNow: Colour = colours.some(r => r[0] === colour) ? colour : colours[0]?.[0] || 'element';

  // ——— Building the scene ———
  const scene = (v: any) => {
    if (mode === 'model' && model) {
      const both = model.paired;
      const ring = (points: Xyz[]) => (model.ring ? [...points, points[0]] : points);
      // The first strand with its ends as set: a 5′ phosphate (else the chain starts at the sugar) and a 3′ phosphate
      // after the last nucleotide.
      const own = model.end3 ? [...model.p1, model.end3] : model.p1;
      for (const [points, col, first] of both
        ? ([
            [own, BACKBONE, model.start5],
            [model.p2, '#2b7f8e', true],
          ] as const)
        : ([[own, BACKBONE, model.start5]] as const)) {
        if (points.length > 1)
          v.addCurve({
            points: ring(points).map(vec),
            radius: 1.0,
            color: col,
            smooth: 8,
            fromArrow: false,
            toArrow: false,
          });
        points.forEach((q, i) => (i > 0 || first) && v.addSphere({ center: vec(q), radius: 1.25, color: '#f2a03d' }));
      }
      const partner = both ? model.c2 : [];
      const chosen = new Set(pickedIndices(s.id));
      model.c1.forEach((a, k) => {
        const code = s.codes[k];
        const click = () => toggle.current(s.id, k);
        const on = chosen.has(k);
        if (both) {
          const b = partner[k],
            m: Xyz = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          const pc = PAIR[code] || 'N';
          v.addCylinder({
            start: vec(a),
            end: vec(m),
            radius: on ? 1.35 : 1.05,
            color: on ? HIGHLIGHT : SYMBOL_FILL[code] || '#b8c0c8',
            fromCap: 1,
            clickable: true,
            callback: click,
          });
          v.addCylinder({
            start: vec(m),
            end: vec(b),
            radius: on ? 1.35 : 1.05,
            color: on ? HIGHLIGHT : SYMBOL_FILL[pc] || '#b8c0c8',
            toCap: 1,
            clickable: true,
            callback: click,
          });
          v.addCylinder({ start: vec(b), end: vec(model.p2[k]), radius: 0.5, color: '#2b7f8e' });
        } else {
          const e = model.centre[k];
          const end: Xyz = [a[0] + (e[0] - a[0]) * 0.8, a[1] + (e[1] - a[1]) * 0.8, a[2] + (e[2] - a[2]) * 0.8];
          v.addCylinder({
            start: vec(a),
            end: vec(end),
            radius: on ? 1.35 : 1.05,
            color: on ? HIGHLIGHT : SYMBOL_FILL[code] || '#b8c0c8',
            fromCap: 1,
            toCap: 1,
            clickable: true,
            callback: click,
          });
        }
        v.addCylinder({ start: vec(a), end: vec(model.p1[k]), radius: 0.5, color: BACKBONE });
      });
      if (!model.ring) {
        const label = (text: string, at: Xyz) =>
          v.addLabel(text, {
            position: vec(at),
            fontSize: 13,
            fontColor: '#1d2b3a',
            backgroundColor: 'white',
            backgroundOpacity: 0.8,
          });
        label(model.start5 ? '5′-P' : '5′-OH', model.p1[0]);
        label(model.end3 ? '3′-P' : '3′-OH', model.end3 ?? model.p1[model.p1.length - 1]);
      }
    } else if (mode === 'atoms' && model) {
      v.addModel(model.pdb, 'pdb');
      v.setClickable({}, true, (atom: any) => toggle.current(s.id, atom.resi - 1));
    } else if (mode === 'file' && file && c) {
      v.addModel(text, c.format === 'cif' ? 'mmcif' : 'pdb');
      v.setClickable({}, true, (atom: any) => {
        const m = matching.find(x => x.chain === atom.chain);
        if (!m) return;
        const index = m.numbers.findIndex(n => n === String(atom.resi) + (atom.inscode || '').trim());
        if (index >= 0) toggle.current(m.strand, index);
      });
    } else if (mode === 'chain' && chain) {
      v.addModel(chain.molblock, 'sdf');
    }
  };
  const colourSpec = (forCartoon: boolean): any => {
    switch (colourNow) {
      case 'chain':
        return { colorscheme: 'chain' };
      case 'ss':
        return { colorscheme: 'ssJmol' };
      case 'rainbow':
        if (forCartoon) return { color: 'spectrum' };
        return { colorfunc: (a: any) => rainbow(a.resi) };
      case 'hydro':
        return { colorfunc: (a: any) => hydroColour(AMINO3[a.resn] || '') };
      case 'plddt':
        return { colorfunc: (a: any) => plddtColour(a.b) };
      case 'base':
        return {
          colorfunc: (a: any) =>
            /['P]|^OP/.test(a.atom) ? BACKBONE : SYMBOL_FILL[String(a.resn).replace(/^D/, '')] || '#b8c0c8',
        };
      case 'unit':
        return {
          colorfunc: (a: any) => {
            const u = chain?.units[a.index] ?? -1;
            if (u < 0) return '#8d99a6';
            const id = pieces?.units[u];
            const kinds = [...new Set(pieces?.units || [])];
            return kinds.length > 1 ? UNIT_COLOURS[kinds.indexOf(id!) % 4] : UNIT_COLOURS[u % 2];
          },
        };
      default:
        return { colorscheme: 'Jmol' };
    }
  };
  // Residue numbers of the structure, for the rainbow outside the cartoon.
  const resiRange = useRef<[number, number]>([1, 1]);
  const rainbow = (resi: number) => {
    const [a, b] = resiRange.current,
      f = b > a ? (resi - a) / (b - a) : 0;
    return `hsl(${240 - 240 * Math.max(0, Math.min(1, f))}, 75%, 50%)`;
  };
  const shown = onlyOwn ? { chain: ownChains } : {};
  const restyle = (v: any, lib: any) => {
    if (mode === 'model') return;
    v.removeAllSurfaces();
    v.setStyle({}, {});
    const atoms = v.selectedAtoms({});
    if (atoms.length) {
      let lo = Infinity,
        hi = -Infinity;
      for (const a of atoms) {
        lo = Math.min(lo, a.resi);
        hi = Math.max(hi, a.resi);
      }
      resiRange.current = [lo, hi];
    }
    // Only structure files mark ligands (HETATM); every atom of a computed chain counts as hetero in 3Dmol.
    const structure = mode === 'file';
    const polymer = structure ? { ...shown, hetflag: false } : {};
    const C = colourSpec(false),
      CC = colourSpec(true);
    const styles: Record<Rep, any> = {
      cartoon: { cartoon: { ...CC, ...(mode === 'atoms' ? { ribbon: false } : {}) } },
      cartoonSide: { cartoon: CC },
      trace: { cartoon: { style: 'trace', thickness: 0.6, ...CC } },
      sticks: { stick: { radius: 0.17, ...C } },
      ballstick: { stick: { radius: 0.11, ...C }, sphere: { scale: 0.24, ...C } },
      spheres: { sphere: { ...C } },
      surface: { cartoon: CC },
    };
    v.setStyle(polymer, styles[repNow]);
    if (repNow === 'cartoonSide')
      v.addStyle({ ...polymer, not: { atom: ['N', 'C', 'O'] } }, { stick: { radius: 0.16, ...C } });
    if (mode === 'atoms' && repNow === 'cartoon') v.addStyle({}, { stick: { radius: 0.12, ...C } });
    if (repNow === 'surface')
      v.addSurface(
        lib.SurfaceType.MS,
        {
          opacity: 0.82,
          ...(C.colorscheme ? { colorscheme: C.colorscheme } : C.color ? { color: C.color } : { color: '#d7dde3' }),
        },
        polymer,
      );
    // Ligands as sticks, water hidden.
    if (structure)
      v.setStyle(
        { ...shown, hetflag: true, not: { resn: ['HOH', 'WAT', 'DOD'] } },
        { stick: { radius: 0.18, colorscheme: 'greenCarbon' } },
      );
    // The residues chosen by clicking (or in the sequence), highlighted.
    if (mode === 'atoms' && s) {
      const resi = pickedIndices(s.id).map(i => i + 1);
      if (resi.length) v.addStyle({ resi }, { stick: { radius: 0.24, color: HIGHLIGHT } });
    } else if (mode === 'file')
      for (const m of matching) {
        const resi = pickedIndices(m.strand)
          .map(i => m.numbers[i])
          .filter(Boolean)
          .map(n => Number.parseInt(n));
        if (resi.length) v.addStyle({ chain: m.chain, resi }, { stick: { radius: 0.24, color: HIGHLIGHT } });
      }
  };
  // A structure found for this chain is fitted to that chain, not to the whole PDB entry.
  // The view is fitted to the polymer chains (water around a crystal structure made the model look small).
  const focus =
    mode === 'file' && c ? (onlyOwn ? { chain: ownChains, hetflag: false } : { hetflag: false }) : undefined;
  const pickedKey = [...picked].sort().join(',');
  const sceneKey = [
    mode,
    model?.pdb.length,
    model?.pairs,
    model?.ring,
    s?.codes.join('').slice(0, 2000),
    c?.key,
    c?.attachment,
    shown3d?.model,
    chain?.key,
    file ? 1 : 0,
    wholeEntry,
    mode === 'model' ? pickedKey : '',
  ].join('|');
  const styleKey = [repNow, colourNow, wholeEntry, pickedKey, sceneKey].join('|');
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    if (spin) v.spin('y', 0.6);
    else v.spin(false);
  }, [spin, sceneKey]);

  // ——— What the picture says it is ———
  const sourceText = (): string => {
    if (mode === 'model')
      return p.type === 'dna'
        ? t(
            'Idealisiertes Modell (B-DNA), keine gemessene Struktur',
            'Idealised model (B-DNA), not a measured structure',
          )
        : t(
            'Idealisiertes Modell (A-Form-RNA), keine gemessene Struktur',
            'Idealised model (A-form RNA), not a measured structure',
          );
    if (mode === 'atoms')
      return p.type === 'dna'
        ? t('Idealisiertes Atommodell (B-DNA, Standardgeometrie)', 'Idealised atom model (B-DNA, standard geometry)')
        : t(
            'Idealisiertes Atommodell (A-Form-RNA, Standardgeometrie)',
            'Idealised atom model (A-form RNA, standard geometry)',
          );
    if (mode === 'chain' && chain)
      return t(
        `Eine mögliche Konformation (${chain.method}), ${count} Einheiten`,
        `One possible conformation (${chain.method}), ${count} units`,
      );
    if (c) {
      if (c.source === 'rcsb')
        return `RCSB PDB ${c.id ?? ''}${models.length > 1 ? t(' Modell ', ' model ') + shown3d?.model : ''} (CC0)`;
      if (c.source === 'alphafold')
        return `AlphaFold DB ${c.id ?? ''}${c.version ? ' v' + c.version : ''} (CC BY 4.0) – ${t('Vorhersage', 'prediction')}`;
      if (c.source === 'esmfold')
        return c.predictor === 'local'
          ? t('ESMFold-Vorhersage (lokal berechnet)', 'ESMFold prediction (computed locally)')
          : t('ESMFold-Vorhersage (ESM Atlas, Meta)', 'ESMFold prediction (ESM Atlas, Meta)');
      return t('Datei ', 'File ') + c.name;
    }
    return '';
  };
  const picture = (copy: boolean) => {
    if (!viewer.current) return;
    savePicture(viewer.current, sourceText(), p.name, copy)
      .then(text => text && props.onNotice(text))
      .catch(props.onError);
  };

  // ——— Structures: rename, close, export ———
  const setStructure = (key: string, patch: Partial<Coordinates>, what: string) =>
    props.commit({ ...p, structures: structures.map(x => (x.key === key ? { ...x, ...patch } : x)) }, what);
  const exportStructure = async (x: Coordinates): Promise<boolean> => {
    const f = store.state.document.attachments?.[x.attachment];
    if (!f) {
      props.onError(Error(t('Die Strukturdatei fehlt im Projekt.', 'The structure file is missing from the project.')));
      return false;
    }
    try {
      // The tab's model only (an NMR tab is one model of the ensemble).
      const path = await window.studio.writeChemical({
        extension: x.format === 'cif' ? 'cif' : 'pdb',
        text: oneModel(f.text, x.model).text,
        name: p.name + ' – ' + structureLabel(x),
      });
      if (!path) return false;
      setStructure(x.key, { exported: true }, 'Struktur exportiert');
      props.onNotice(t('Struktur gespeichert: ', 'Structure saved: ') + path);
      return true;
    } catch (e) {
      props.onError(e);
      return false;
    }
  };
  const remove = (x: Coordinates) => {
    const rest = structures.filter(y => y.key !== x.key);
    const i = structures.findIndex(y => y.key === x.key);
    const next = rest[Math.min(i, rest.length - 1)];
    props.commit({ ...p, structures: rest.length ? rest : undefined, structure: next?.key }, 'Struktur schließen');
    setTab(next?.key || 'new');
    setClosing(null);
    setComparing(false);
  };
  const close = (x: Coordinates) => (x.exported ? remove(x) : setClosing(x));

  // ——— Structure search by shape ———
  const [found, setFound] = useState<any[] | null>(null);
  const [searchBusy, setSearchBusy] = useState('');
  const [searchProblem, setSearchProblem] = useState('');
  const runSearch = async () => {
    if (!c || !file) return;
    setSearchBusy('search');
    setSearchProblem('');
    setFound(null);
    try {
      const own = c.chains[0]?.chain;
      let rows: any[] = [];
      if (c.source === 'rcsb' && c.id && own)
        rows = await window.studio.onlineData('structureSearch', { entry: c.id, chain: own }).catch(() => []);
      if (!rows.length) rows = await window.studio.onlineData('structureSearch', { pdb: chainPdb(text, own || 'A') });
      setFound(rows);
      setHitModels({});
    } catch (e) {
      setSearchProblem(String((e as any)?.message || e));
    } finally {
      setSearchBusy('');
    }
  };
  /** Several tabs from one file at once (models of an ensemble, or another chain): laid onto the tab's chain one
   * after the other, then committed as one step (the file is stored once – every model has the same text). */
  const openTabs = async (
    r: any,
    list: { chain?: string; model?: number; strand?: string; label?: string }[],
    what: string,
  ) => {
    let next = p,
      attachment: any;
    for (const x of list) {
      const made = await structureForStrand(next, x.strand ?? tabStrand.id, {
        ...r,
        chains: x.chain ? [x.chain] : r.chains,
        model: x.model,
        ...(x.label ? { label: x.label } : {}),
      });
      next = made.polymer;
      attachment = made.attachment;
    }
    props.commit(next, what, attachment);
    props.onNotice(
      list.length > 1
        ? t(`${list.length} neue Tabs geöffnet.`, `${list.length} new tabs opened.`)
        : t('Als neuer Tab geöffnet.', 'Opened as a new tab.'),
    );
  };
  const loadFound = async (row: any) => {
    setSearchBusy(row.id + row.chain);
    try {
      const r = await window.studio.onlineData('pdbChain', { id: row.id, chain: row.chain });
      await openTabs({ ...r, source: 'rcsb' }, [{}], 'Struktur aus der Struktursuche laden');
    } catch (e) {
      setSearchProblem(String((e as any)?.message || e));
    } finally {
      setSearchBusy('');
    }
  };
  // ——— Models of an ensemble: each compared with the model on this tab ———
  const reference = useMemo<Residue[]>(
    () => (text && (panel === 'search' || panel === 'parts') ? residuesOf(text, ownChains[0]) : []),
    [text, panel],
  );
  const modelRows = (fileText: string, chain: string | undefined): ModelRow[] =>
    [...residuesByModel(fileText, chain)].map(([model, res]) => {
      const m = reference.length && res.length ? compare(reference, res) : null;
      return { model, rmsd: m?.rmsd, coverage: m?.coverage };
    });
  /** A search hit with several models: its file loaded once, every model listed with its match. */
  const [hitModels, setHitModels] = useState<
    Record<string, { busy?: boolean; problem?: string; r?: any; chain?: string; rows?: ModelRow[] }>
  >({});
  const toggleHit = async (h: any) => {
    const k = h.id + h.chain;
    if (hitModels[k]) {
      setHitModels(({ [k]: _, ...rest }) => rest);
      return;
    }
    setHitModels(x => ({ ...x, [k]: { busy: true } }));
    try {
      const r = await window.studio.onlineData('pdbChain', { id: h.id, chain: h.chain });
      const chain = chainOf(r.text, h.chain, tabStrand.kind);
      setHitModels(x => ({ ...x, [k]: { r: { ...r, source: 'rcsb' }, chain, rows: modelRows(r.text, chain) } }));
    } catch (e) {
      setHitModels(x => ({ ...x, [k]: { problem: String((e as any)?.message || e) } }));
    }
  };
  // The parts of this tab's own file (other models and chains, the whole file).
  const ownFile = () =>
    c && file
      ? {
          text: file.text,
          source: c.source,
          id: c.id,
          name: c.name,
          title: c.title,
          method: c.method,
          resolution: c.resolution,
          url: c.url,
          license: c.license,
          version: c.version,
          predictor: c.predictor,
          chains: ownChains,
          keepText: true,
        }
      : null;
  const ownModels = useMemo(
    () => (panel === 'parts' && file && models.length > 1 ? modelRows(file.text, ownChains[0]) : []),
    [panel, file?.text, reference],
  );
  /** The chain of this polymer a chain of the file belongs to: the one of the same sequence (a complex opened from
   * the PDB has each chain), else the tab's own chain when it is of the same kind (two subunits compared). */
  const target = (x: CoordChain): Strand | undefined =>
    p.strands.find(st => st.kind === x.kind && st.codes.join('') === x.codes.join('')) ??
    (x.kind === tabStrand.kind ? tabStrand : undefined);
  const openWhole = () => {
    if (!c) return;
    props.commit(
      withStructure(p, {
        ...c,
        key: newId(),
        whole: true,
        label: (structureLabel(c) + t(' (ganze Datei)', ' (whole file)')).slice(0, 60),
      }),
      'Ganze Datei als Tab öffnen',
    );
  };
  const run = (job: () => Promise<void>) => job().catch(props.onError);

  // ——— Bringing a structure up to date: computed again (prediction), loaded again (database) or mapped again (file) ———
  const [refreshing, setRefreshing] = useState(false);
  const [askSend, setAskSend] = useState(false);
  const refreshLabel = !c
    ? ''
    : c.source === 'esmfold'
      ? t('Neu berechnen', 'Compute again')
      : c.source === 'file'
        ? t('Neu zuordnen', 'Map again')
        : t('Neu laden', 'Load again');
  const refreshTitle = !c
    ? ''
    : c.source === 'esmfold'
      ? c.predictor === 'local'
        ? t(
            'Die Struktur für die jetzige Sequenz neu vorhersagen (ESMFold, lokal)',
            'Predict the structure again for the present sequence (ESMFold, local)',
          )
        : t(
            'Die Struktur für die jetzige Sequenz neu vorhersagen (ESMFold beim ESM Atlas)',
            'Predict the structure again for the present sequence (ESMFold at the ESM Atlas)',
          )
      : c.source === 'file'
        ? t('Die Datei der jetzigen Sequenz neu zuordnen', 'Map the file onto the present sequence again')
        : t(
            'Die Struktur neu aus der Datenbank laden und der jetzigen Sequenz zuordnen',
            'Load the structure from the database again and map it onto the present sequence',
          );
  const refresh = async (confirmed = false) => {
    if (!c) return;
    if (c.source === 'esmfold' && c.predictor !== 'local' && !confirmed) {
      setAskSend(true);
      return;
    }
    setAskSend(false);
    setRefreshing(true);
    try {
      const sequence = tabStrand.codes.join('');
      let fresh: string,
        extra: Partial<Coordinates> = {};
      if (c.source === 'esmfold') {
        const r =
          c.predictor === 'local'
            ? await window.studio.proteinModel('predict', { sequence })
            : await window.studio.onlineData('esmfold', { sequence });
        fresh = plddtToPercent(r.text);
      } else if (c.source === 'rcsb') {
        if (!c.id) throw Error(t('Die PDB-Kennung der Struktur fehlt.', 'The PDB id of the structure is missing.'));
        fresh = (await window.studio.onlineData('pdb', { id: c.id })).text;
      } else if (c.source === 'alphafold') {
        const r = await window.studio.onlineData('alphafold', { id: (c.id || '').replace(/^AF-|-F\d+$/g, '') });
        fresh = r.text;
        if (r.version) extra = { version: r.version };
      } else {
        if (!file)
          throw Error(t('Die Strukturdatei fehlt im Projekt.', 'The structure file is missing from the project.'));
        fresh = file.text;
      }
      const made = await refreshedStructure(p, c, fresh, extra);
      props.commit(
        { ...p, structures: structures.map(x => (x.key === c.key ? made.structure : x)) },
        'Struktur aktualisieren',
        made.attachment,
      );
      props.onNotice(
        c.source === 'esmfold'
          ? t('Struktur für die jetzige Sequenz neu berechnet.', 'Structure computed again for the present sequence.')
          : made.structure.identity !== undefined && made.structure.identity < 0.999
            ? t(
                `Struktur neu zugeordnet; sie gehört zu einer anderen Sequenz (${Math.round(made.structure.identity * 100)} % gleich).`,
                `Structure mapped again; it belongs to another sequence (${Math.round(made.structure.identity * 100)} % identical).`,
              )
            : t('Struktur neu zugeordnet.', 'Structure mapped again.'),
      );
    } catch (e) {
      props.onError(e);
    } finally {
      setRefreshing(false);
    }
  };
  const refreshButton = c && (
    <button disabled={refreshing || props.readonly} onClick={() => refresh()} title={refreshTitle}>
      <RefreshCw size={14} /> {refreshing ? t('Läuft …', 'Working…') : refreshLabel}
    </button>
  );
  const sendBar = askSend && c && (
    <div className="poly-confirm" role="alertdialog">
      <span>
        {t(
          `Die Sequenz (${tabStrand.codes.length} Aminosäuren) wird an den ESM Atlas von Meta gesendet (api.esmatlas.com) und dort neu vorhergesagt.`,
          `The sequence (${tabStrand.codes.length} amino acids) is sent to Meta's ESM Atlas (api.esmatlas.com) and predicted there again.`,
        )}
      </span>
      <button className="primary" onClick={() => refresh(true)}>
        {t('Senden und berechnen', 'Send and compute')}
      </button>
      <button onClick={() => setAskSend(false)}>{t('Abbrechen', 'Cancel')}</button>
    </div>
  );

  // ——— What is shown ———
  const tabs = mode === 'file' && structures.length > 0 && (
    <div className="poly-tabbar" role="tablist" aria-label={t('Strukturen', 'Structures')}>
      {structures.map(x => (
        <div
          key={x.key}
          role="tab"
          aria-selected={tab === x.key}
          className={'poly-tab' + (tab === x.key ? ' active' : '')}
          title={t('Doppelklick: umbenennen', 'Double-click: rename')}
          onClick={() => setTab(x.key)}
          onDoubleClick={() => !props.readonly && setRenaming(x.key)}
        >
          {renaming === x.key ? (
            <input
              autoFocus
              defaultValue={structureLabel(x)}
              maxLength={60}
              aria-label={t('Name der Struktur', 'Name of the structure')}
              onClick={e => e.stopPropagation()}
              onBlur={e => {
                const v = e.target.value.trim();
                if (v && v !== structureLabel(x)) setStructure(x.key, { label: v }, 'Struktur umbenennen');
                setRenaming('');
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming('');
              }}
            />
          ) : (
            <span>{structureLabel(x)}</span>
          )}
          {!props.readonly && (
            <button
              className="poly-tab-close"
              aria-label={t('Struktur schließen', 'Close structure') + ': ' + structureLabel(x)}
              title={t(
                'Schließen (löscht die Struktur aus dem Projekt)',
                'Close (removes the structure from the project)',
              )}
              onClick={e => {
                e.stopPropagation();
                close(x);
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      {tab === 'new' && structures.length > 0 && (
        <div role="tab" aria-selected className="poly-tab active">
          <span>{t('Neue Struktur', 'New structure')}</span>
        </div>
      )}
      {!props.readonly && (
        <button
          className="poly-tab-add"
          aria-label={t('Neue Struktur', 'New structure')}
          title={t('Neue Struktur', 'New structure')}
          onClick={() => setTab('new')}
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  );
  const closeBar = closing && (
    <div className="poly-confirm" role="alertdialog">
      <span>
        {t(
          `„${structureLabel(closing)}“ schließen? Die Struktur wird aus dem Projekt gelöscht und wurde noch nicht exportiert. (Rückgängig bleibt möglich.)`,
          `Close “${structureLabel(closing)}”? The structure is removed from the project and has not been exported. (Undo stays possible.)`,
        )}
      </span>
      <button onClick={async () => (await exportStructure(closing)) && remove({ ...closing, exported: true })}>
        {t('Exportieren und schließen', 'Export and close')}
      </button>
      <button className="danger-button" onClick={() => remove(closing)}>
        {t('Schließen', 'Close')}
      </button>
      <button onClick={() => setClosing(null)}>{t('Abbrechen', 'Cancel')}</button>
    </div>
  );
  const modeTabs = modes.length > 1 && (
    <div className="poly-tabs" role="tablist" aria-label={t('Art der 3D-Ansicht', 'Kind of 3D view')}>
      {modes.map(m => (
        <button
          key={m.id}
          role="tab"
          aria-selected={mode === m.id}
          className={mode === m.id ? 'active' : ''}
          onClick={() => setMode(m.id)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  // No structure yet (or the + tab): the ways to one, where the 3D view would be.
  if (mode === 'file' && (!c || tab === 'new'))
    return (
      <div className="poly-3d-frame">
        {modeTabs && <div className="poly-3d-bar">{modeTabs}</div>}
        {tabs}
        <StructureFinder
          polymer={p}
          strand={s}
          readonly={props.readonly}
          importOnly={p.type !== 'peptide'}
          commit={props.commit}
          onCancel={structures.length ? () => setTab(structures[0].key) : undefined}
          onError={props.onError}
          onNotice={props.onNotice}
          onSettings={props.onSettings}
        />
      </div>
    );
  if (mode === 'file' && c && !file)
    return (
      <div className="poly-3d-frame">
        {tabs}
        <p className="warning poly-note poly-3d-message">
          {t(
            `Die Strukturdatei „${c.name}“ fehlt in diesem Projekt. Die Sequenz bleibt erhalten; den Tab schließen und die Struktur neu laden.`,
            `The structure file “${c.name}” is missing from this project. The sequence is kept; close the tab and load the structure again.`,
          )}
        </p>
        {c.source !== 'file' && <div className="poly-3d-message">{refreshButton}</div>}
      </div>
    );
  if (mode === 'file' && c && file && comparing) {
    const other = structures.find(x => x.key === compareWith);
    const otherFile = other && store.state.document.attachments?.[other.attachment];
    if (other && otherFile)
      return (
        <div className="poly-3d-frame">
          {tabs}
          <CompareView
            a={c}
            b={other}
            textA={text}
            textB={oneModel(otherFile.text, other.model).text}
            layout={layout}
            onClose={() => setComparing(false)}
          />
        </div>
      );
  }
  if (nucleic && !s?.codes.length && mode !== 'file')
    return (
      <div className="poly-3d-frame">
        {modeTabs && <div className="poly-3d-bar">{modeTabs}</div>}
        <p className="hint poly-3d-message">
          {t('Für die 3D-Ansicht zuerst eine Sequenz eingeben.', 'Enter a sequence first for the 3D view.')}
        </p>
      </div>
    );
  const shares = predicted && text && colourNow === 'plddt' ? plddtShares(text) : undefined;
  const kindText =
    mode === 'file' && c
      ? c.source === 'alphafold'
        ? t('Vorhergesagt (AlphaFold DB)', 'Predicted (AlphaFold DB)') + (c.version ? ' v' + c.version : '')
        : c.source === 'esmfold'
          ? t('Vorhergesagt (ESMFold)', 'Predicted (ESMFold)')
          : /x-ray|röntgen|diffraction/i.test(c.method || '')
            ? t('Röntgenstruktur', 'X-ray structure')
            : /nmr/i.test(c.method || '')
              ? t('NMR-Struktur', 'NMR structure')
              : /electron/i.test(c.method || '')
                ? t('Kryo-EM-Struktur', 'Cryo-EM structure')
                : t('Koordinaten aus Datei', 'Coordinates from a file')
      : '';
  const others = structures.filter(x => x.key !== c?.key);
  return (
    <div className="poly-helix poly-3d">
      {tabs}
      {closeBar}
      <div className="poly-3d-bar">
        {modeTabs}
        {kindText && (
          <b className="poly-3d-kind">
            {kindText}
            {c?.id && c.source !== 'file' ? ' ' + c.id : ''}
            {mode === 'file' && models.length > 1
              ? t(` · Modell ${shown3d?.model} von ${models.length}`, ` · model ${shown3d?.model} of ${models.length}`)
              : ''}
          </b>
        )}
        {reps.length > 0 && (
          <label className="poly-3d-field">
            <span>{t('Darstellung', 'Style')}</span>
            <select value={repNow} onChange={e => setRep(e.target.value as Rep)}>
              {reps.map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        )}
        {colours.length > 0 && (
          <label className="poly-3d-field">
            <span>{t('Färbung', 'Colour')}</span>
            <select value={colourNow} onChange={e => setColour(e.target.value as Colour)}>
              {colours.map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === 'chain' && (
          <label className="poly-3d-field">
            <span>{t('Einheiten', 'Units')}</span>
            <select value={count} onChange={e => setCount(Number(e.target.value))}>
              {[5, 8, 12, 20, 30].map(n => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === 'file' && c && otherChains.length > 0 && (
          <label
            className="check poly-3d-check"
            title={t(
              `Aus: nur die Kette, die zu dieser Sequenz gehört (${ownChains.join(', ')}). An: auch die übrigen ` +
                `${otherChains.length} Ketten der Datei (${otherChains.map(x => x.chain).join(', ')}) – weitere ` +
                'Untereinheiten, Partner oder DNA/RNA – mit ihren Liganden. Unter „Ketten und Modelle“ lassen sie sich ' +
                'auch als eigene Tabs öffnen.',
              `Off: only the chain belonging to this sequence (${ownChains.join(', ')}). On: also the other ` +
                `${otherChains.length} chains of the file (${otherChains.map(x => x.chain).join(', ')}) – further ` +
                'subunits, partners or DNA/RNA – with their ligands. Under “Chains and models” they can also be ' +
                'opened as tabs of their own.',
            )}
          >
            <input type="checkbox" checked={wholeEntry} onChange={e => setWholeEntry(e.target.checked)} />
            {t(`Übrige Ketten mitzeigen (${otherChains.length})`, `Show the other chains too (${otherChains.length})`)}
          </label>
        )}
        <span className="poly-3d-actions">
          {picked.size > 0 && (
            <button onClick={clearSelection} title={t('Keine Reste mehr ausgewählt', 'No residues selected any more')}>
              <X size={14} /> {t(`Auswahl aufheben (${picked.size})`, `Clear selection (${picked.size})`)}
            </button>
          )}
          {mode === 'file' && c && (
            <>
              <button
                className={panel === 'search' ? 'active' : ''}
                onClick={() => setPanel(panel === 'search' ? null : 'search')}
                title={t('Strukturen gleicher Form in der PDB suchen', 'Find structures of the same shape in the PDB')}
              >
                <ScanSearch size={14} /> {t('Struktursuche', 'Structure search')}
              </button>
              <button
                className={panel === 'compare' ? 'active' : ''}
                disabled={!others.length}
                onClick={() => {
                  setCompareWith(others[0]?.key || '');
                  setPanel(panel === 'compare' ? null : 'compare');
                }}
                title={
                  others.length
                    ? t('Mit einem anderen Tab vergleichen', 'Compare with another tab')
                    : t(
                        'Für einen Vergleich zuerst eine zweite Struktur anlegen (+).',
                        'Add a second structure first (+) to compare.',
                      )
                }
              >
                <GitCompare size={14} /> {t('Vergleichen', 'Compare')}
              </button>
              <button
                onClick={() => exportStructure(c)}
                title={t(
                  'Struktur als Datei speichern (PDB bzw. mmCIF)',
                  'Save the structure as a file (PDB or mmCIF)',
                )}
              >
                <Download size={14} /> {t('Exportieren', 'Export')}
              </button>
              {(otherChains.length > 0 || models.length > 1) && (
                <button
                  className={panel === 'parts' ? 'active' : ''}
                  onClick={() => setPanel(panel === 'parts' ? null : 'parts')}
                  title={t(
                    'Die Ketten und Modelle dieser Datei; einzelne als eigene Tabs öffnen',
                    'The chains and models of this file; open some as tabs of their own',
                  )}
                >
                  <Layers size={14} />{' '}
                  {models.length > 1 && otherChains.length
                    ? t('Ketten und Modelle', 'Chains and models')
                    : models.length > 1
                      ? t(`Modelle (${models.length})`, `Models (${models.length})`)
                      : t('Ketten', 'Chains')}
                </button>
              )}
              {refreshButton}
            </>
          )}
          <button
            aria-pressed={spin}
            className={spin ? 'active' : ''}
            onClick={() => setSpin(x => !x)}
            title={t('Langsam drehen', 'Spin slowly')}
          >
            <RotateCw size={14} />
          </button>
          <button
            onClick={() => {
              viewer.current?.zoomTo(focus || {});
              viewer.current?.render();
            }}
            title={t('Ansicht zurücksetzen', 'Reset view')}
          >
            <RotateCcw size={14} />
          </button>
          <button
            onClick={() => picture(false)}
            title={t('Bild speichern (PNG, mit Herkunft)', 'Save picture (PNG, with origin)')}
          >
            <Camera size={14} /> {t('Bild', 'Picture')}
          </button>
          <button
            onClick={() => picture(true)}
            title={t('Bild kopieren', 'Copy picture')}
            aria-label={t('Bild kopieren', 'Copy picture')}
          >
            <Copy size={14} />
          </button>
        </span>
      </div>
      {sendBar}
      {mode === 'file' && c && outdated && (
        <div className="poly-confirm poly-stale" role="status">
          <span>
            {t(
              'Die Sequenz wurde geändert, seit diese Struktur geladen wurde: Die Struktur passt nicht mehr zur Sequenz. ',
              'The sequence was edited since this structure was loaded: the structure no longer fits the sequence. ',
            )}
            {c.source === 'esmfold'
              ? t(
                  '„Neu berechnen“ sagt die Struktur der jetzigen Sequenz vorher.',
                  '“Compute again” predicts the structure of the present sequence.',
                )
              : t(
                  `„${refreshLabel}“ ordnet die Struktur der jetzigen Sequenz neu zu – sie bleibt die Struktur des ` +
                    'ursprünglichen Proteins. Eine Struktur der geänderten Sequenz gibt eine Vorhersage („+“).',
                  `“${refreshLabel}” maps the structure onto the present sequence again – it stays the structure of the ` +
                    'original protein. A structure of the edited sequence comes from a prediction (“+”).',
                )}
          </span>
          {refreshButton}
        </div>
      )}
      {panel === 'parts' && c && file && (
        <div className="poly-3d-panel poly-3d-search">
          <div className="poly-finder-head">
            <b>
              {t('Inhalt der Datei', 'Contents of the file')} {c.name}
            </b>
            <button onClick={() => setPanel(null)}>{t('Zurück zur Struktur', 'Back to the structure')}</button>
          </div>
          {models.length > 1 && (
            <section>
              <h4>{t(`${models.length} Modelle`, `${models.length} models`)}</h4>
              <p className="hint">
                {t(
                  `Eine NMR-Messung ergibt nicht eine Struktur, sondern mehrere, die gleich gut zu den Messdaten passen ` +
                    `(ein Ensemble); wo sie auseinandergehen, ist das Protein beweglich. Jeder Tab zeigt ein Modell, ` +
                    `dieser Modell ${shown3d?.model}. RMSD: Abweichung der Cα-Atome von diesem Modell nach bester Überlagerung.`,
                  `An NMR measurement gives not one structure but several that fit the data equally well (an ` +
                    `ensemble); where they differ, the protein is flexible. Each tab shows one model, this one model ` +
                    `${shown3d?.model}. RMSD: deviation of the Cα atoms from this model after the best superposition.`,
                )}
              </p>
              <ModelPicker
                rows={ownModels}
                current={shown3d?.model}
                readonly={props.readonly}
                onOpen={ms =>
                  openTabs(
                    ownFile(),
                    ms.map(model => ({ model })),
                    'Modelle als Tabs öffnen',
                  ).catch(props.onError)
                }
              />
            </section>
          )}
          {fileChains.length > 1 && (
            <section>
              <h4>{t(`${fileChains.length} Ketten`, `${fileChains.length} chains`)}</h4>
              <p className="hint">
                {t(
                  'Dieser Tab zeigt nur die Kette, die zu dieser Sequenz gehört; „Übrige Ketten mitzeigen“ blendet die ' +
                    'anderen dazu. Eine andere Kette lässt sich als eigener Tab öffnen: zugeordnet der Kette ' +
                    'gleicher Sequenz in diesem Polymer, sonst (gleiche Art) dieser Sequenz – etwa um zwei Untereinheiten zu vergleichen.',
                  'This tab shows only the chain belonging to this sequence; “Show the other chains too” adds the others. ' +
                    'Another chain can be opened as a tab of its own: mapped onto the chain of the same sequence in ' +
                    'this polymer, else (same kind) onto this sequence – for example to compare two subunits.',
                )}
              </p>
              <ul className="poly-finder-hits">
                {fileChains.map(x => {
                  const own = ownChains.includes(x.chain);
                  return (
                    <li key={x.chain + x.kind}>
                      <span className="poly-badge">{x.chain}</span>
                      <div>
                        <b>
                          {t('Kette', 'Chain')} {x.chain}
                        </b>{' '}
                        {x.kind === 'peptide' ? t('Protein', 'protein') : x.kind === 'dna' ? 'DNA' : 'RNA'} ·{' '}
                        {x.codes.length}{' '}
                        {x.kind === 'peptide' ? t('Aminosäuren', 'amino acids') : t('Nukleotide', 'nucleotides')}
                        {own ? (
                          <small>{t('in diesem Tab (diese Sequenz)', 'on this tab (this sequence)')}</small>
                        ) : null}
                      </div>
                      {!own && target(x) && (
                        <button
                          disabled={props.readonly}
                          title={t(
                            `Als Struktur der Kette „${target(x)!.name}“ dieses Polymers`,
                            `As the structure of this polymer's chain “${target(x)!.name}”`,
                          )}
                          onClick={() =>
                            run(() =>
                              openTabs(
                                ownFile(),
                                [
                                  {
                                    chain: x.chain,
                                    model: c.model,
                                    strand: target(x)!.id,
                                    label:
                                      structureLabel({ ...c, label: undefined }) +
                                      t(' · Kette ', ' · chain ') +
                                      x.chain,
                                  },
                                ],
                                'Kette als Tab öffnen',
                              ),
                            )
                          }
                        >
                          {t('Als neuer Tab', 'As a new tab')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!c.whole && (
                <button disabled={props.readonly} onClick={openWhole}>
                  {t('Ganze Datei als neuer Tab (alle Ketten)', 'Whole file as a new tab (all chains)')}
                </button>
              )}
            </section>
          )}
        </div>
      )}
      {panel === 'compare' && c && (
        <div className="poly-3d-panel">
          <label className="poly-3d-field">
            <span>{t('Vergleichen mit', 'Compare with')}</span>
            <select value={compareWith} onChange={e => setCompareWith(e.target.value)}>
              {others.map(x => (
                <option key={x.key} value={x.key}>
                  {structureLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <div className="poly-tabs" role="radiogroup" aria-label={t('Anordnung', 'Layout')}>
            {(
              [
                ['overlay', t('Übereinander (überlagert)', 'On top (superposed)')],
                ['side', t('Nebeneinander', 'Side by side')],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                role="radio"
                aria-checked={layout === id}
                className={layout === id ? 'active' : ''}
                onClick={() => setLayout(id)}
              >
                {text}
              </button>
            ))}
          </div>
          <button className="primary" disabled={!compareWith} onClick={() => setComparing(true)}>
            {t('Vergleich zeigen', 'Show comparison')}
          </button>
        </div>
      )}
      {panel === 'search' && c && (
        <div className="poly-3d-panel poly-3d-search">
          <div className="poly-finder-head">
            <b>{t('Struktursuche: Ketten gleicher Form', 'Structure search: chains of the same shape')}</b>
            <button onClick={() => setPanel(null)}>{t('Zurück zur Struktur', 'Back to the structure')}</button>
          </div>
          <p className="hint">
            {c.source === 'rcsb' && c.id
              ? t(
                  `Sucht in der PDB Ketten gleicher Form wie ${c.id}, Kette ${c.chains[0]?.chain ?? ''} (TM-Score, unabhängig von der Sequenz). Gesendet wird nur die Kennung.`,
                  `Finds chains of the same shape as ${c.id}, chain ${c.chains[0]?.chain ?? ''}, in the PDB (TM-score, independent of the sequence). Only the id is sent.`,
                )
              : t(
                  'Sucht in der PDB Ketten gleicher Form (TM-Score, unabhängig von der Sequenz). Dafür werden die Koordinaten ' +
                    'dieser einen Kette an RCSB PDB hochgeladen (user-upload.rcsb.org) – erst mit dem Klick auf „Suchen“.',
                  'Finds chains of the same shape in the PDB (TM-score, independent of the sequence). For this the coordinates ' +
                    'of this one chain are uploaded to RCSB PDB (user-upload.rcsb.org) – only when you click “Search”.',
                )}
          </p>
          <button className="primary" disabled={!!searchBusy || props.readonly} onClick={runSearch}>
            {searchBusy === 'search' ? t('Sucht …', 'Searching…') : t('Suchen', 'Search')}
          </button>
          {searchProblem && <p className="warning poly-note">{searchProblem}</p>}
          {found && !found.length && (
            <p className="hint">{t('Keine ähnliche Struktur gefunden.', 'No similar structure found.')}</p>
          )}
          {found && found.length > 0 && (
            <ul className="poly-finder-hits">
              {found.map(h => {
                const k = h.id + h.chain,
                  open = hitModels[k];
                return (
                  <li key={k} className={h.self ? 'self' : ''}>
                    <span className="poly-badge measured">TM {h.tm !== undefined ? num(h.tm, 3) : '?'}</span>
                    <div>
                      <b>
                        PDB {h.id} · {t('Kette', 'chain')} {h.chain}
                      </b>{' '}
                      {h.self && <span className="poly-badge">{t('diese Struktur', 'this structure')}</span>}{' '}
                      {niceTitle(h.title || '')}
                      <small>
                        {[
                          h.method,
                          h.resolution ? h.resolution.toLocaleString(t('de-DE', 'en-US')) + ' Å' : '',
                          h.models > 1 ? t(`${h.models} Modelle`, `${h.models} models`) : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                    {h.models > 1 ? (
                      <button aria-expanded={!!open} onClick={() => toggleHit(h)} disabled={open?.busy}>
                        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{' '}
                        {open?.busy ? t('Lädt …', 'Loading…') : t(`${h.models} Modelle`, `${h.models} models`)}
                      </button>
                    ) : (
                      <button disabled={!!searchBusy || props.readonly} onClick={() => loadFound(h)}>
                        {searchBusy === k ? t('Lädt …', 'Loading…') : t('Als neuer Tab', 'As a new tab')}
                      </button>
                    )}
                    {open && !open.busy && (
                      <div className="poly-hit-models">
                        {open.problem ? (
                          <p className="warning poly-note">{open.problem}</p>
                        ) : (
                          <>
                            <small className="hint">
                              {t(
                                `Ein Ensemble aus ${h.models} Modellen (NMR). RMSD: Abweichung jedes Modells von der Struktur in diesem Tab.`,
                                `An ensemble of ${h.models} models (NMR). RMSD: deviation of each model from the structure on this tab.`,
                              )}
                            </small>
                            <ModelPicker
                              rows={open.rows || []}
                              current={h.self ? shown3d?.model : undefined}
                              readonly={props.readonly}
                              onOpen={ms =>
                                openTabs(
                                  open.r,
                                  ms.map(model => ({ chain: open.chain, model })),
                                  'Modelle aus der Struktursuche laden',
                                ).catch(e => setSearchProblem(String((e as any)?.message || e)))
                              }
                            />
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <small className="hint">
            {t(
              'TM-Score über 0,5: meist dieselbe Faltung; über 0,9: nahezu gleiche Struktur.',
              'TM-score above 0.5: usually the same fold; above 0.9: nearly the same structure.',
            )}
          </small>
        </div>
      )}
      {colourNow === 'plddt' && mode === 'file' && (
        <div className="poly-legend">
          {PLDDT_BANDS.map((b, i) => (
            <span key={b.min}>
              <i style={{ background: b.colour }} />
              {t(b.de, b.en)}
              {shares ? ` · ${Math.round(shares[i] * 100)} %` : ''}
            </span>
          ))}
        </div>
      )}
      {p.type === 'rna' && (mode === 'model' || mode === 'atoms') && (
        // User's test of 29.11.2026: the helix must not be mistaken for the RNA's fold.
        <p className="warning poly-note poly-3d-disclaimer" role="note">
          {t(
            'Vereinfachung: Die ganze Kette ist als eine einzige A-Form-Helix gezeichnet. Das entspricht nicht der ' +
              'Sekundärstruktur – Haarnadeln, Schleifen und Basenpaare (Ansicht „Sekundärstruktur“) sind hier nicht ' +
              'berücksichtigt. Die echte Faltung zeigt nur eine gemessene Struktur (Tab „Strukturen“).',
            'Simplified: the whole chain is drawn as one single A-form helix. This does not match the secondary ' +
              'structure – hairpins, loops and base pairs (view “Secondary structure”) are not taken into account ' +
              'here. Only a measured structure shows the real fold (tab “Structures”).',
          )}
        </p>
      )}
      {colourNow === 'ss' && mode === 'file' && (
        // The colours 3Dmol uses for its “ssJmol” scheme (helix, sheet, coil).
        <div className="poly-legend">
          <span>
            <i style={{ background: '#ff0080' }} />
            {t('Helix (α-, 3₁₀-, π-Helix)', 'Helix (α, 3₁₀, π)')}
          </span>
          <span>
            <i style={{ background: '#ffc800' }} />
            {t('Faltblatt (β-Strang)', 'Sheet (β strand)')}
          </span>
          <span>
            <i style={{ background: '#ffffff', boxShadow: 'inset 0 0 0 1px #9aa5b1' }} />
            {t('Schleife, Kehre, ungeordnet', 'Loop, turn, disordered')}
          </span>
          <small>
            {t(
              'aus der Datei (HELIX/SHEET) oder, wenn sie keine Angabe hat, aus der Geometrie berechnet',
              'from the file (HELIX/SHEET) or, when it gives none, computed from the geometry',
            )}
          </small>
        </div>
      )}
      {colourNow === 'hydro' && mode === 'file' && (
        <div className="poly-legend">
          <span>
            <i style={{ background: hydroColour('R') }} />
            {t('wasserliebend', 'hydrophilic')}
          </span>
          <span>
            <i style={{ background: hydroColour('G') }} />
            {t('neutral', 'neutral')}
          </span>
          <span>
            <i style={{ background: hydroColour('I') }} />
            {t('wassermeidend', 'hydrophobic')}
          </span>
          <small>Kyte–Doolittle</small>
        </div>
      )}
      {(mode === 'model' || (mode === 'atoms' && colourNow === 'base')) && (
        <div className="poly-legend">
          {(p.type === 'dna' ? ['A', 'T', 'G', 'C'] : ['A', 'U', 'G', 'C']).map(x => (
            <span key={x}>
              <i style={{ background: SYMBOL_FILL[x] }} />
              {x}
            </span>
          ))}
          <span>
            <i style={{ background: BACKBONE }} />
            {t('Rückgrat (Zucker-Phosphat)', 'Backbone (sugar phosphate)')}
          </span>
        </div>
      )}
      {mode === 'chain' && colourNow === 'unit' && pieces && (
        <div className="poly-legend">
          {[...new Set(pieces.units)].length > 1 ? (
            [...new Set(pieces.units)].map((u, i) => (
              <span key={u}>
                <i style={{ background: UNIT_COLOURS[i % 4] }} />
                {unitById(u)?.abbr}
              </span>
            ))
          ) : (
            <span>
              <i style={{ background: UNIT_COLOURS[0] }} />
              <i style={{ background: UNIT_COLOURS[1] }} />
              {unitById(pieces.units[0])?.abbr} {t('(Einheiten abwechselnd gefärbt)', '(units in alternating colours)')}
            </span>
          )}
          <span>
            <i style={{ background: '#8d99a6' }} />
            {t('Endgruppen', 'End groups')}
          </span>
        </div>
      )}
      {mode === 'chain' && chainProblem ? (
        <p className="warning poly-note poly-3d-message">{chainProblem}</p>
      ) : mode === 'chain' && !chain ? (
        <p className="hint poly-3d-message">
          {chainBusy ? t('Die Konformation wird berechnet …', 'Computing the conformation…') : ''}
        </p>
      ) : panel === 'search' || panel === 'parts' ? null : (
        <Viewer3D
          viewerRef={viewer}
          sceneKey={sceneKey}
          scene={scene}
          styleKey={styleKey}
          restyle={restyle}
          focus={focus}
        />
      )}
      <small className="poly-3d-note">{infoText()}</small>
    </div>
  );

  function infoText(): React.ReactNode {
    if (mode === 'model' || mode === 'atoms') {
      const shownPairs = Math.min(s.codes.length, MAX_ATOM_PAIRS);
      const base =
        p.type === 'dna'
          ? model?.ring
            ? t(
                'Ringförmige B-DNA: die gerade Helix zum Ring gebogen (entspannt, ohne Überspiralisierung). Am Ringschluss ' +
                  'stimmt die Verdrillung nur, wenn die Länge ein Vielfaches von 10 Basenpaaren ist. Ein Lehrmodell.',
                'Circular B-DNA: the straight helix bent into a ring (relaxed, without supercoiling). At the ' +
                  'joint the twist only fits when the length is a multiple of 10 base pairs. A teaching model.',
              )
            : t(
                'Gerade B-Form-Doppelhelix (36° Verdrillung, 3,38 Å Anstieg je Basenpaar); der Gegenstrang ist berechnet. Ein Lehrmodell: echte DNA ist gebogen und beweglich.',
                'Straight B-form double helix (36° twist, 3.38 Å rise per base pair); the complementary strand is computed. A teaching model: real DNA bends and moves.',
              )
          : t(
              'RNA-Einzelstrang als A-Form-Helix (32,7° Verdrillung, 2,81 Å Anstieg). Wie sich die RNA wirklich faltet, zeigt nur eine gemessene Struktur.',
              'Single RNA strand as an A-form helix (32.7° twist, 2.81 Å rise). How the RNA really folds only a measured structure shows.',
            );
      return (
        <>
          {base}
          {p.type === 'dna' && s.circular && !model?.ring
            ? t(
                ` Ringförmig gezeigt erst ab ${MIN_RING_PAIRS} Basenpaaren (ein kleinerer Ring ist zu eng); hier gestreckt.`,
                ` Shown as a ring from ${MIN_RING_PAIRS} base pairs on (a smaller ring is too tight); straight here.`,
              )
            : ''}{' '}
          {t(
            'Ziehen dreht, Mausrad vergrößert. Klick wählt eine Base aus oder wieder ab, weitere Klicks wählen mit aus.',
            'Drag to turn, wheel to zoom. A click selects a base or deselects it, further clicks add to the selection.',
          )}
          {s.codes.length > shownPairs
            ? t(` Gezeigt: die ersten ${shownPairs} Basen.`, ` Shown: the first ${shownPairs} bases.`)
            : ''}
        </>
      );
    }
    if (mode === 'chain')
      return (
        <>
          {t(
            'Ein Kettenstück in einer möglichen Konformation (Knäuel), berechnet wie die 3D-Ansicht von Molekülen. Keine Kristall- oder Schmelzstruktur; die Taktizität ist hier zufällig.',
            'A stretch of chain in one possible conformation (coil), computed as for molecules. Not a crystal or melt structure; the tacticity here is random.',
          )}
          {chain?.note ? ' ' + chain.note : ''}
        </>
      );
    if (!c) return null;
    return (
      <>
        {predicted
          ? t(
              'Eine Vorhersage, keine gemessene Struktur. Bereiche mit niedrigem Vertrauen sind oft beweglich oder ungeordnet. ',
              'A prediction, not a measured structure. Regions of low confidence are often flexible or disordered. ',
            )
          : ''}
        {c.identity !== undefined && c.identity < 0.999
          ? t(
              `Die Struktur gehört zu einer anderen Sequenz (${Math.round(c.identity * 100)} % gleich); Reste ohne Gegenstück sind nicht zugeordnet. `,
              `The structure belongs to another sequence (${Math.round(c.identity * 100)} % identical); residues without a counterpart are not paired. `,
            )
          : ''}
        {c.title ? c.title + ' · ' : ''}
        {t('Quelle: ', 'Source: ')}
        {sourceText()}
        {c.license && c.source !== 'rcsb' && c.source !== 'alphafold' ? ` · ${c.license}` : ''}
        {c.retrieved ? ` · ${t('abgerufen', 'retrieved')} ${c.retrieved}` : ''}
        {matching.length < c.chains.length
          ? t(
              ' · Die Sequenz wurde seit dem Laden geändert: Das Modell zeigt den Stand der Struktur, die Auswahl wird dort nicht mehr angezeigt.',
              ' · The sequence was edited since loading: the model shows the structure as it was, the selection is no longer shown in it.',
            )
          : t(
              ' · Klick wählt einen Rest aus oder wieder ab; weitere Klicks wählen mit aus.',
              ' · A click selects a residue or deselects it; further clicks add to the selection.',
            )}
      </>
    );
  }
}
