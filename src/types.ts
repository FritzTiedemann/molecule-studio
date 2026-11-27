import type { StudioApi, StudioEvents } from './studio-api';
export type Atom = {
  id: string;
  element: string;
  x: number;
  y: number;
  charge?: number;
  isotope?: number;
  radicals?: number;
  explicitHs?: number;
  noImplicit?: boolean;
  displayHs?: number;
  chiral?: string;
  cip?: string;
  atomMap?: number;
  highlightColor?: string;
  highlightSource?: string;
  [key: string]: any;
};
export type Bond = {
  id: string;
  a: string;
  b: string;
  order: number;
  kind?: 'covalent' | 'coordinate' | 'ionic' | 'hydrogen';
  coordinateStyle?: 'line' | 'arrow';
  style?: string;
  stereo?: string;
  stereoAtoms?: string[];
  highlightColor?: string;
  highlightSource?: string;
  [key: string]: any;
};
export type Measurement = { id: string; data: Record<string, any>; links?: Record<string, string[]> };
export type Graph = {
  atoms: Atom[];
  bonds: Bond[];
  graphics?: SceneObject[];
  spectra?: Measurement[];
  depiction?: string;
  presentation?: any;
  [key: string]: any;
};
export type Molecule = { id: string; name: string; graph: Graph; [key: string]: any };
export type SceneObject = {
  id: string;
  kind: string;
  type?: string;
  graph?: Graph;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  [key: string]: any;
};
export type Reaction = {
  id: string;
  name: string;
  objects: SceneObject[];
  spectra?: Measurement[];
  joints?: any[];
  [key: string]: any;
};
export type DrawingFolder = { id: string; name: string };
export type Project = {
  id: string;
  name: string;
  molecules: Molecule[];
  reactions: Reaction[];
  folders?: DrawingFolder[];
  [key: string]: any;
};
export type Document = {
  formatVersion: number;
  appVersion: string;
  projects: Project[];
  templates: any[];
  database: any[];
  settings: any;
  [key: string]: any;
};
export type Selection = { atoms: string[]; bonds: string[]; objects: string[] };
export type EditorState = {
  document: Document;
  projectId: string;
  kind: 'molecule' | 'schema';
  documentId: string;
  editObjectId?: string;
  selection: Selection;
  tool: string;
  element: string;
  order: number;
  bondStyle: string;
  bondEdit?: string;
  bondKind?: 'covalent' | 'coordinate' | 'ionic' | 'hydrogen';
  length: number;
  docking: boolean;
  dirty: boolean;
  revision: number;
  saveState: string;
  path?: string;
  token?: string;
  readonly?: boolean;
  undoLabel?: string;
};
declare global {
  interface Window {
    studio: StudioApi;
    studioEvents: StudioEvents;
    ChemDraw: any;
    StudioGeometry: any;
    StudioPresentation: any;
    StudioJoints: any;
    StudioFlow: any;
    ProjectionDrawing: any;
    ElectronView: any;
    StudioObjects: any;
    chem: any;
    __studioTest?: any;
  }
}
