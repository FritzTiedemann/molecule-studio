import './vendor/mechanism-highlights.js';
import './vendor/bonding.js';
import './vendor/geometry.js';
import './vendor/presentation.js';
import './vendor/octet-geometry.js';
import './vendor/aromatic-view.js';
import './vendor/engine.js';
import './vendor/insertion.js';
import './vendor/annotations.js';
import './vendor/atom-marks.js';
import './vendor/scene-joints.js';
import './vendor/scene-insertion.js';
import './vendor/flow-geometry.js';
import './vendor/projection-renderer.js';
import './vendor/electron-view.js';
import './vendor/colors.js';
import './vendor/mechanism-layout.js';
import './vendor/drawing-objects.js';
import labAssets from './vendor/octet-lab.json';
import { supportsArtwork, artworkSVG, artworkBounds } from './extended-graphics';
import type { Graph, Reaction } from './types';
// The program's older drawing modules (src/vendor/*.js, loaded above), under their window names (until 19.11.2026
// they were exported as D, G, P, J and F):
//  ChemDraw           structure graphs: bounds, components, formula labels, SVG of molecules and schemes
//  StudioGeometry     2D geometry of bonds and rings
//  StudioPresentation display settings stored with a drawing (atom labels, partial charges, colours)
//  StudioJoints       connections between objects of a scheme (arrows docked to structures)
//  StudioFlow         electron-flow arrows of mechanisms
export const ChemDraw = window.ChemDraw,
  StudioGeometry = window.StudioGeometry,
  StudioPresentation = window.StudioPresentation,
  StudioJoints = window.StudioJoints,
  StudioFlow = window.StudioFlow;
window.StudioObjects.setLab(labAssets);
window.StudioObjects.setArtwork({ supports: supportsArtwork, render: artworkSVG, bounds: artworkBounds });
const originalReactionSVG = ChemDraw.reactionSVG;
ChemDraw.reactionSVG = (r: any, o: any = {}) => {
  let view = (window as any).StudioMechanismHighlights.decorate(r);
  if (view.objects.some((q: any) => q.flow || q.anchor)) {
    view = JSON.parse(JSON.stringify(view));
    StudioFlow.sync(view, { ...o, preserveInvalid: true });
  }
  return originalReactionSVG(view, o);
};
(window as any).Workflows = {
  reactionView: (r: any) => ({
    atomMaps: !!r.showAtomMaps,
    atomMapNumbers: r.atomMapScope === 'reactive' ? r.mechanism?.reactiveMaps : null,
  }),
};
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
export const presets = [
  {
    id: 'acs',
    name: 'Publikation',
    description: 'Feine schwarze Linien, automatische Doppelbindungsposition und gerade Linienenden.',
    ringTrim: 0.16,
    hashSpacing: 4.8,
    font: 'Arial',
    size: 17.5,
    line: 1.35,
    gap: 5.1,
    ink: '#111111',
    doubleMode: 'inset',
    cap: 'butt',
    wedgeWidth: 4.5,
  },
  {
    id: 'legacy',
    name: 'Technisch',
    description: 'Mittlere Symbole, gerundete Enden und zentrierte freie Doppelbindungen.',
    hashSpacing: 5,
    font: 'Arial',
    size: 20.5,
    line: 1.667,
    gap: 6,
    doubleMode: 'inset',
    multiplePosition: 'centered',
    cap: 'round',
    wedgeWidth: 5,
  },
  {
    id: 'standard',
    name: 'Klassisch',
    description: 'Automatische Doppelbindungsposition und gerundete Linienenden.',
    hashSpacing: 5,
    font: 'Arial',
    size: 18.33,
    line: 1.667,
    gap: 7.2,
    doubleMode: 'inset',
    multiplePosition: 'offset',
    cap: 'round',
    wedgeWidth: 5,
  },
  {
    id: 'book',
    multiplePosition: 'centered',
    name: 'Lehrbuch',
    description: 'Doppelbindungen in Ketten zentriert, weiche Enden und breite Stereokeile.',
    ringTrim: 0.19,
    hashSpacing: 5.5,
    font: 'Arial',
    size: 18,
    line: 1.5,
    gap: 6,
    ink: '#111111',
    doubleMode: 'inset',
    cap: 'round',
    wedgeWidth: 5.5,
  },
  {
    id: 'bold',
    name: 'Präsentation',
    description: 'Kräftige Linien, deutliche Ringinnenstriche und großflächige Stereokeile.',
    ringTrim: 0.21,
    hashSpacing: 7,
    font: 'Arial',
    size: 20,
    line: 2.2,
    gap: 6.5,
    ink: '#111111',
    doubleMode: 'inset',
    cap: 'round',
    wedgeWidth: 6,
  },
];
for (const preset of presets) ChemDraw.styles[preset.id] = { ...preset };
export function opts(preset: any = 'acs') {
  const settings = preset && typeof preset === 'object' && 'style' in preset ? preset : null;
  const value = settings ? settings.customStyle || settings.style : preset,
    id = typeof value === 'string' ? value : value?.id || 'acs',
    base = presets.find(p => p.id === id) || presets[0];
  const style = { ...base, ...(typeof value === 'object' ? value : {}) };
  style.size *= Math.max(0.4, 1 + (settings?.labelScale || 0) / 100);
  return { style: id, stereoLabels: true, renderStyle: style };
}
export function chem(action: string, payload: any = {}): Promise<any> {
  return window.studio.chem({ action, requestId: uid(), ...payload });
}
window.chem = chem;
export function graphBounds(g: Graph) {
  return ChemDraw.bounds(g);
}
export function sceneBounds(r: Reaction) {
  const boxes = r.objects.map((o: any) => ChemDraw.objectBounds(o));
  if (!boxes.length) return { x: -150, y: -100, w: 300, h: 200 };
  const x = Math.min(...boxes.map((b: any) => b.x)) - 30,
    y = Math.min(...boxes.map((b: any) => b.y)) - 30;
  return {
    x,
    y,
    w: Math.max(...boxes.map((b: any) => b.x + b.w)) - x + 30,
    h: Math.max(...boxes.map((b: any) => b.y + b.h)) - y + 30,
  };
}
export function fullSVG(value: Graph | Reaction, preset: any = 'acs', width = 1200, height = 800) {
  const schema = 'objects' in value;
  const render = opts(preset);
  const b = schema ? sceneBounds(value as Reaction) : ChemDraw.bounds(value as Graph, render);
  return ChemDraw.svg(
    schema ? ChemDraw.reactionSVG(value, render) : ChemDraw.graphSVG(value, render),
    width,
    height,
    `${b.x} ${b.y} ${Math.max(b.w, 1)} ${Math.max(b.h, 1)}`,
  );
}
function stereochemicalGeometry(g: Graph) {
  const directed = g.bonds.filter(b => b.order === 1 && (b.style === 'wedge' || b.style === 'hash'));
  const double = g.inferDoubleStereo ? g.bonds.filter(b => b.order === 2 && !b.stereo && b.style !== 'crossed') : [];
  if (!directed.length && !double.length) return;
  const atoms = new Map(g.atoms.map(a => [a.id, a]));
  const neighbors = new Map<string, string[]>();
  for (const b of g.bonds) {
    if (b.kind && b.kind !== 'covalent') continue;
    if (!neighbors.has(b.a)) neighbors.set(b.a, []);
    if (!neighbors.has(b.b)) neighbors.set(b.b, []);
    neighbors.get(b.a)!.push(b.b);
    neighbors.get(b.b)!.push(b.a);
  }
  const side = (a: string, o: string, b: string) => {
    const p = atoms.get(a),
      center = atoms.get(o),
      q = atoms.get(b);
    if (!p || !center || !q) return 0;
    const x = p.x - center.x,
      y = p.y - center.y,
      dx = q.x - center.x,
      dy = q.y - center.y;
    const cross = x * dy - y * dx;
    return Math.abs(cross) <= 1e-6 * Math.hypot(x, y) * Math.hypot(dx, dy) ? 0 : Math.sign(cross);
  };
  const frameSide = (p: string, b: string, a: string) => {
    const start = atoms.get(p),
      center = atoms.get(b),
      end = atoms.get(a);
    if (!start || !center || !end) return 0;
    const x = center.x - start.x,
      y = center.y - start.y,
      dx = end.x - center.x,
      dy = end.y - center.y;
    const cross = x * dy - y * dx;
    return Math.abs(cross) <= 0.12 * Math.hypot(x, y) * Math.hypot(dx, dy) ? 0 : Math.sign(cross);
  };
  return [
    directed.map(b => {
      const near = neighbors.get(b.a) || [];
      const frame = near
        .filter(a => a !== b.b)
        .flatMap(a => (neighbors.get(a) || []).filter(p => p !== b.a && p !== b.b).map(p => frameSide(p, a, b.a)));
      return [near.flatMap((a, i) => near.slice(i + 1).map(other => side(a, b.a, other))), frame];
    }),
    double.map(b =>
      (neighbors.get(b.a) || [])
        .filter(i => i !== b.b)
        .flatMap(a =>
          (neighbors.get(b.b) || []).filter(i => i !== b.a).map(c => side(b.b, b.a, a) * side(b.a, b.b, c)),
        ),
    ),
  ];
}
export function chemicalStamp(g: Graph) {
  return JSON.stringify({
    ...(g.inferDoubleStereo ? { inferDoubleStereo: true } : {}),
    geometry: stereochemicalGeometry(g),
    a: g.atoms.map(({ x, y, displayHs, cip, atomMap, highlightColor, highlightSource, ...a }) => a),
    b: g.bonds.map(({ highlightColor, highlightSource, ...b }) => b),
  });
}
