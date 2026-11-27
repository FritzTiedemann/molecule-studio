import type { ComponentType } from 'react';
export type EditorPaneTarget = { target: HTMLElement; kind: 'settings' | 'spectra' | 'properties'; section?: string };
export type DrawingProblem = {
  type: string;
  message: string;
  atom?: number;
  bond?: number;
  caption?: number;
  shape?: number;
  fix?: { label: string; command: string };
};
export type DrawingView = { grid: boolean; snapGrid: boolean; implicitH: boolean; mode?: string };
export type AngleLock = { a: number; vertex: number; b: number; degrees: number };
export type AtomNoteKind = 'oxidation' | 'polarity' | 'formal';
export type AtomNoteLayout = {
  visible?: boolean;
  offset?: [number, number];
  scale?: number;
  angle?: number;
  free?: boolean;
};
export interface OctetActions {
  lookupStructure(name: string): Promise<any> | undefined;
  importSpectrum(file: { name: string; text: string; extension: string }): void;
  focusProblem(problem: DrawingProblem, repair?: boolean): void;
  replace(mol: any, restore?: boolean): void;
  place(mol: any, item: any): void;
  select(atoms: number[]): void;
  run(command: string): void;
  element(symbol: string): void;
  picture(selected?: boolean, frame?: OctetExportFrame): string | undefined;
  format(format: string): string | undefined;
}
export interface OctetHost {
  initial: any;
  initialHistory?: any;
  name: string;
  enabled: boolean;
  elementsOpen: boolean;
  schema: boolean;
  selectedComponents: number;
  language: 'de' | 'en';
  targetAtoms: number[];
  angleLocks: AngleLock[];
  lengthLocks: import('./bond-angles').LengthLock[];
  showLockedAngles: boolean;
  onAngleLock(angle: AngleLock, locked: boolean): void;
  onPlace(item: any, point: [number, number]): void;
  onView(view: DrawingView): void;
  pane?: EditorPaneTarget | null;
  onPanel(panel: string, data?: any): void;
  onProblems(problems: DrawingProblem[]): void;
  writable: boolean;
  docking: boolean;
  showMaps: boolean;
  compactAtomLabels: boolean;
  notes: ({
    index: number;
    text: string;
    type: AtomNoteKind | 'mapping';
    revealCarbon?: boolean;
    force?: boolean;
  } & AtomNoteLayout)[];
  atomNotes: { index: number; type: AtomNoteKind; visible: boolean; scale: number }[];
  onAtomNote(index: number, type: AtomNoteKind, patch: AtomNoteLayout | 'delete'): void;
  onChange(mol: any, history: any): void;
  onSelection(atoms: Set<number>): void;
  onActions(actions: OctetActions | null): void;
  onFile(command: string): void;
}
declare const Editor: ComponentType<{ studio: OctetHost }>;
export type OctetExportFrame = Pick<OctetHost, 'notes' | 'atomNotes' | 'showMaps'> & { mol: any };
export default Editor;
export function serialize(mol: any): string;
export function readOct(text: string, oct?: boolean): { mol: any; lost: Record<string, number> };
/** A crystal structure, or a macromolecule's ligands (CIF, mmCIF), as a drawing (octet/src/cif.ts). */
export function readCif(text: string): any;
export const StructureThumb: ComponentType<{ id: string; mol: any; px?: number; documentStyle?: boolean }>;
/** Adds (or replaces) a set of the host's templates in the side palette's library (octet/src/library.ts). */
export function addLibrarySet(name: string, items: { name: string; mol: any }[]): void;
