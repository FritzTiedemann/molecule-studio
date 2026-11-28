import * as octet from './vendor/octet-native.mjs';
import { ChemDraw, opts, uid } from './core';
import { artworkValue, importArtwork, supportsArtwork } from './extended-graphics';
import { label } from './app-language';
import type { Atom, Bond, Graph, Reaction, SceneObject, Measurement } from './types';

export type DrawingFormat = 'oct' | 'cdxml' | 'cdx';
export type DrawingFile = { name: string; text: string; extension: string };
type XY = [number, number];
type Box = [number, number, number, number];
type ImportResult = { graph: Graph; reaction?: Reaction; name: string; notes: string[] };
const stepTypes: Record<string, string> = {
  reaction: 'arrow',
  equilibrium: 'equilibrium',
  retro: 'retro',
  resonance: 'resonance',
};
const stepToOctet: Record<string, string> = {
  arrow: 'reaction',
  equilibrium: 'equilibrium',
  retro: 'retro',
  resonance: 'resonance',
};
const toPoint = (x: number, y: number): XY => [x / 40, -y / 40];
export function schemaComponentName(graph: Graph) {
  if (graph.atoms.length !== 1) return label('Unbenannte Struktur', 'Unnamed structure');
  const atom = graph.atoms[0],
    hydrogens = atom.explicitHs || 0,
    charge = atom.charge || 0;
  const sub = (n: number) => String(n).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
  const sign = charge
    ? (Math.abs(charge) > 1 ? String(Math.abs(charge)).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]) : '') +
      (charge > 0 ? '⁺' : '⁻')
    : '';
  return (
    (atom.formulaIndex > 1
      ? atom.element + sub(atom.formulaIndex) + (hydrogens ? 'H' + (hydrogens > 1 ? sub(hydrogens) : '') : '')
      : atom.element === 'H' && hydrogens
        ? 'H' + sub(hydrogens + 1)
        : atom.element + (hydrogens ? 'H' + (hydrogens > 1 ? sub(hydrogens) : '') : '')) + sign
  );
}
const elements = new Set(
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(
    ' ',
  ),
);
export const isDrawingFile = (extension: string) =>
  ['.oct', '.octet', '.cdx', '.cdxml'].includes(extension.toLowerCase());

function atomFrom(value: any): Atom {
  const [x, y] = value.location;
  const element = value.label === 'D' || value.label === 'T' ? 'H' : value.label;
  if (
    !elements.has(element) ||
    value.query ||
    value.centre ||
    value.radical > 2 ||
    value.chemical === false ||
    value.inner
  )
    throw Error(
      label(
        'Die Datei enthält eine Abfragestruktur, eine Kurzgruppe oder einen Spezialzustand. Diese bitte vor dem Import als konkrete Struktur ausschreiben.',
        'The file contains a query structure, an abbreviation or a special state. Please write it out as a concrete structure before importing.',
      ),
    );
  if (value.enhanced && value.enhanced !== 'abs')
    throw Error(
      label(
        'Die Datei enthält relative oder alternative Stereogruppen. Für die Analyse bitte zuerst ein konkretes Stereoisomer festlegen.',
        'The file contains relative or alternative stereo groups. For the analysis, please first fix a concrete stereoisomer.',
      ),
    );
  let h = value.implicitHCount;
  if (value.text && value.text !== element) {
    const escaped = element;
    const suffix = new RegExp('^' + escaped + 'H([0-9]?)$').exec(value.text);
    const prefix = new RegExp('^H([0-9]?)' + escaped + '$').exec(value.text);
    const match = suffix || prefix;
    if (!match)
      throw Error(
        label(
          'Die Atomgruppe „' + value.text + '“ bitte vor dem Import ausschreiben.',
          'Please write out the atom group “' + value.text + '” before importing.',
        ),
      );
    h = Number(match[1] || 1);
  }
  return {
    id: uid(),
    x: x * 40,
    y: -y * 40,
    element,
    charge: value.charge || 0,
    isotope: value.isotope || (value.label === 'D' ? 2 : value.label === 'T' ? 3 : 0),
    radicals: value.radical || 0,
    explicitHs: Number.isInteger(h) ? h : 0,
    noImplicit: Number.isInteger(h),
    formulaIndex: value.formulaIndex,
    studioHideH: value.studioHideH,
    studioTerminal: value.studioTerminal,
    studioCarbons: value.studioCarbons,
    ...(value.map ? { atomMap: value.map } : {}),
    ...(value.colour ? { highlightColor: value.colour } : {}),
  };
}

// Residue labels of the Sequence tool (Ala, rA, P) and other contracted labels keep their atoms (inner). For the
// analysis they are written out: each label's first atom takes the label's place, the others come after the drawing's
// atoms, so every drawn atom and bond keeps its index; a bond that names a label's atom (ports) goes to that atom. An
// "Ac" end without atoms is an acetyl. A written-out atom or bond gets the label's id with "~" and its number, so the
// analysis keeps them apart and patchDrawing never adds them to the drawing (23.11.2026: before, a sequence drawn
// as residue labels stopped the analysis, which went on showing the drawing before it).
const ACETYL = {
  atoms: [
    { label: 'C', location: [0, 0, 0] },
    { label: 'O', location: [0, 1, 0] },
    { label: 'C', location: [1, -0.5, 0] },
  ],
  bonds: [
    { type: 2, atoms: [0, 1] },
    { type: 1, atoms: [0, 2] },
  ],
};
export const innerAtomId = (id: string) => id.includes('~');
export function writtenOut(m: any, identity?: { atoms: string[]; bonds: string[] }) {
  const innerOf = (a: any) =>
    a.inner?.atoms?.length ? a.inner : a.label === 'C' && a.text === 'Ac' ? ACETYL : undefined;
  if (!m.atoms.some(innerOf)) return { mol: m, identity };
  const atoms = m.atoms.map((a: any) => ({ ...a })),
    bonds = m.bonds.map((b: any) => ({ ...b })),
    ids = identity && { atoms: [...identity.atoms], bonds: [...identity.bonds] },
    first = new Map<number, number>();
  m.atoms.forEach((a: any, i: number) => {
    const inner = innerOf(a);
    if (!inner) return;
    const here = a.location,
      o = inner.atoms[0].location,
      base = atoms.length,
      to = (k: number) => (k === 0 ? i : base + k - 1);
    first.set(i, base);
    const { text: _t, inner: _i, implicitHCount: _h, charge: _c, ...kept } = a;
    atoms[i] = { ...kept, ...inner.atoms[0], location: here };
    inner.atoms.slice(1).forEach((x: any, k: number) => {
      atoms.push({ ...x, location: [x.location[0] - o[0] + here[0], x.location[1] - o[1] + here[1], 0] });
      ids?.atoms.push(ids.atoms[i] + '~' + (k + 1));
    });
    inner.bonds.forEach((b: any, k: number) => {
      bonds.push({ ...b, atoms: [to(b.atoms[0]), to(b.atoms[1])] });
      ids?.bonds.push(ids.atoms[i] + '~b' + k);
    });
  });
  for (const b of bonds) {
    if (!b.ports) continue;
    b.atoms = b.atoms.map((k: number, e: number) => {
      const p = b.ports[e];
      return first.has(k) && p > 0 && p < (innerOf(m.atoms[k])?.atoms.length ?? 0) ? first.get(k)! + p - 1 : k;
    });
    delete b.ports;
  }
  return { mol: { ...m, atoms, bonds }, identity: ids };
}

// Metals that are square planar with four donor atoms (d8), as Octet reads them (octet/src/complexes.ts SQUARE).
const SQUARE_PLANAR = new Set(['Ni', 'Pd', 'Pt', 'Rh', 'Ir', 'Au']);
/** The cis/trans arrangement at a square planar metal, read from the drawing as Octet's names read it: four donor
 *  atoms drawn as a cross (each bond opposite one other and at a right angle to the other two, within 25°), no wedge
 *  or hash. The drawing is the only record of it in OCT, CDXML and CDX files and in the drawing editor, so without this
 *  cis- and trans-[PtCl₂(NH₃)₂] came back from them as the same structure (audit F02). RDKit's permutation counts the
 *  metal's bonds in their order: SP1 has the 1st and 3rd bond opposite, SP2 the 1st and 2nd, SP3 the 1st and 4th.
 *  Donor sets without stereoisomers ([Ma4], [Ma3b]) stay without configuration. */
function squarePlanar(atoms: Atom[], bonds: Bond[]) {
  const byId = new Map(atoms.map(a => [a.id, a]));
  for (const metal of atoms) {
    if (!SQUARE_PLANAR.has(metal.element) || metal.chiral) continue;
    const own = bonds.filter(b => b.a === metal.id || b.b === metal.id);
    if (own.length !== 4 || own.some(b => b.style === 'wedge' || b.style === 'hash')) continue;
    const donors = own.map(b => byId.get(b.a === metal.id ? b.b : b.a)!);
    const kinds = Object.values(
      donors.reduce(
        (n: Record<string, number>, d) => (
          (n[d.element + (d.charge || 0)] = (n[d.element + (d.charge || 0)] || 0) + 1),
          n
        ),
        {},
      ),
    );
    if (kinds.length < 2 || kinds.includes(3)) continue;
    const directions = donors.map(d => {
      const dx = d.x - metal.x,
        dy = d.y - metal.y,
        length = Math.hypot(dx, dy) || 1;
      return [dx / length, dy / length];
    });
    const angle = (i: number, j: number) =>
      (Math.acos(Math.max(-1, Math.min(1, directions[i][0] * directions[j][0] + directions[i][1] * directions[j][1]))) *
        180) /
      Math.PI;
    const opposite = [0, 1, 2, 3].map(i => [0, 1, 2, 3].filter(j => j !== i && angle(i, j) > 155));
    if (opposite.some(o => o.length !== 1)) continue;
    if (
      [0, 1, 2, 3].some(i => [0, 1, 2, 3].some(j => j !== i && j !== opposite[i][0] && Math.abs(angle(i, j) - 90) > 25))
    )
      continue;
    metal.chiral = 'CHI_SQUAREPLANAR';
    metal.chiralPermutation = { 2: 1, 1: 2, 3: 3 }[opposite[0][0]];
  }
}

export function graphFrom(m: any, identity?: { atoms: string[]; bonds: string[] }): Graph {
  ({ mol: m, identity } = writtenOut(m, identity));
  const atoms = m.atoms.map((value: any, index: number) => ({
      ...atomFrom(value),
      id: identity?.atoms[index] || uid(),
    })) as Atom[],
    positions: Record<string, string> = {},
    visible: Record<string, string> = {},
    electronAtoms: Record<string, string> = {},
    partial: Record<string, string> = {};
  const aromatic = m.bonds.filter((b: any) => b.type === 4),
    eligible = Array.from(new Set<number>(aromatic.flatMap((b: any) => b.atoms))).filter(i => {
      const a = atoms[i];
      return (
        (a.element === 'C' && a.charge === 0) ||
        (a.element === 'N' && ((a.charge || 0) > 0 || (!a.explicitHs && a.charge === 0)))
      );
    });
  const double = aromatic.length
    ? octet.kekulise(
        aromatic.map((b: any) => b.atoms),
        eligible,
      )
    : [];
  const aromOrders = new Map(aromatic.map((b: any, i: number) => [b, double[i] ? 2 : 1]));
  const bonds: Bond[] = m.bonds.map((value: any, index: number): Bond => {
    if (![1, 2, 3, 4, 9, 10].includes(value.type) || value.query || value.topology || value.ports)
      throw Error(
        label(
          'Diese Datei enthält eine Bindungsart mit Abfrage- oder Spezialnotation. Bitte die Struktur vor dem Import konkretisieren.',
          'This file contains a bond type with query or special notation. Please make the structure concrete before importing.',
        ),
      );
    const [a, b] = value.atoms;
    const id = identity?.bonds[index] || uid(),
      kind =
        value.type === 10 ? 'hydrogen' : value.type === 9 || value.display === 'dative' ? 'coordinate' : 'covalent';
    const order = kind === 'covalent' ? Number(aromOrders.get(value) ?? value.type) : 1;
    const style =
      value.stereo === 1
        ? 'wedge'
        : value.stereo === 6
          ? 'hash'
          : value.display === 'wavy'
            ? 'wavy'
            : value.display === 'either' && order === 2
              ? 'crossed'
              : 'plain';
    if (value.position)
      positions[id] = value.position === 'centre' ? 'centered' : value.position === 'left' ? 'right' : 'left';
    return {
      id,
      a: atoms[a].id,
      b: atoms[b].id,
      order,
      kind,
      style,
      ...(value.studioLength > 0 ? { lockedLength: value.studioLength * 40 } : {}),
      ...(kind === 'coordinate' ? { coordinateStyle: 'arrow' as const } : {}),
      ...(value.colour ? { highlightColor: value.colour } : {}),
    };
  });
  for (const b of bonds)
    if (
      b.order === 2 &&
      (b.style === 'crossed' ||
        bonds.some(
          edge => edge.order === 1 && edge.style === 'wavy' && [b.a, b.b].some(id => edge.a === id || edge.b === id),
        ))
    )
      b.stereo = 'STEREOANY';
  squarePlanar(atoms, bonds);
  m.atoms.forEach((value: any, i: number) => {
    if (value.shown === false) visible[atoms[i].id] = 'hide';
    else if (value.shown || value.text) visible[atoms[i].id] = 'show';
    if (value.pairs) electronAtoms[atoms[i].id] = 'show';
    if (value.partial) partial[atoms[i].id] = value.partial;
  });
  return {
    atoms,
    bonds,
    inferDoubleStereo: true,
    presentation: {
      multipleBonds: positions,
      atomLabels: visible,
      electronAtoms,
      ...(Object.keys(partial).length ? { partialCharges: { manual: partial, visible: true } } : {}),
      ...(m.atoms.some((a: any) => a.circle) ? { aromaticDisplay: 'circles' } : {}),
    },
  };
}

export function graphPart(graph: Graph, ids: string[]): Graph {
  const idSet = new Set(ids);
  // A part is one structure: the drawing's other elements (reaction plus signs, arrows, texts) stay with the scheme.
  // Before, every part got a copy of all of them, so a scheme without an arrow showed its plus signs in each
  // structure's picture (reaction roles, mechanism) and drew them again on top of each other.
  const { graphics: _others, ...whole } = structuredClone(graph);
  const part = {
    ...whole,
    atoms: graph.atoms.filter(a => idSet.has(a.id)),
    bonds: graph.bonds.filter(b => idSet.has(b.a) && idSet.has(b.b)),
  };
  window.StudioPresentation.prune(part);
  return part;
}

export function decodeDrawing(file: DrawingFile): ImportResult {
  const name = file.name.replace(/\.(octet|oct|cdxml|cdx)$/i, '');
  const parsed = octet.readOct(file.text, /\.oct$/i.test(file.extension));
  return projectOctet(parsed.mol, name, undefined, parsed.lost as Record<string, number>);
}

export function projectOctet(
  m: any,
  name: string,
  identity?: { atoms: string[]; bonds: string[] },
  lost: Record<string, number> = {},
  schema = false,
): ImportResult {
  if (m.atoms.length > 5000 || m.bonds.length > 15000)
    throw Error(label('Diese Zeichnung überschreitet 5.000 Atome.', 'This drawing exceeds 5,000 atoms.'));
  const graph = graphFrom(m, identity),
    notes: string[] = [],
    extras: SceneObject[] = [],
    ids = new Map<number, SceneObject>();
  if (Object.keys(lost).length) notes.push('Nicht lesbare Dateielemente: ' + octet.lostText(lost));
  if (m.grids?.length || m.annotations?.length || m.fills?.length || m.cycles?.length)
    notes.push(
      label(
        'Ausgelassen: Auswertungsraster, spezielle Markierungen oder bearbeitbare Octet-Zyklusdaten.',
        'Left out: analysis grids, special markings or editable cycle data.',
      ),
    );
  const spectra: Measurement[] = (m.spectra || []).map((value: any) => {
    const data = octet.writeMeasured(value),
      links: Record<string, string[]> = {};
    for (const group of data.groups)
      for (const [i, atom] of m.atoms.entries())
        if (atom.peaks?.includes(group.id)) {
          (links[group.id] ??= []).push(graph.atoms[i].id);
        }
    return { id: uid(), data, links };
  });
  if (JSON.stringify(spectra).length > 4 * 1024 * 1024)
    throw Error(
      label('Die Messdaten in der Zeichnung überschreiten 4 MB.', 'The measured data in the drawing exceed 4 MB.'),
    );
  const missing = new Set<string>();
  const add = (value: any, o: SceneObject) => {
    ids.set(value.id, o);
    extras.push(o);
  };
  const arrows = (m.arrows || []).filter((arrow: any) => Object.hasOwn(stepTypes, arrow.kind));
  for (const a of m.arrows || []) {
    if (Object.hasOwn(stepTypes, a.kind)) {
      const [x, y] = a.from,
        [x2, y2] = a.to;
      const o: SceneObject = {
        id: uid(),
        kind: 'symbol',
        type: stepTypes[a.kind],
        x: x * 40,
        y: -y * 40,
        x2: x2 * 40,
        y2: -y2 * 40,
        octetArrow: importArtwork('arrow', a, 'local').artwork,
      };
      add(a, o);
    } else
      try {
        add(a, importArtwork('arrow', a, uid()));
      } catch {
        missing.add('Pfeilsonderformen');
      }
  }
  for (const s of m.shapes || []) {
    if (s.kind === 'picture') {
      missing.add('eingebettete Bilder');
      continue;
    }
    try {
      add(s, importArtwork('shape', s, uid()));
    } catch {
      missing.add('Sondergrafiken');
    }
  }
  for (const t of m.captions || []) {
    if (t.studioCoefficient || t.studioName) continue;
    const arrow = t.on && ids.get(t.on.arrow);
    if (arrow && t.on && !t.runs?.length && !t.angle) {
      const prop = t.on.side === 'above' ? 'text' : 'below';
      arrow[prop] = [arrow[prop], t.text].filter(Boolean).join('\n');
      continue;
    }
    const sign = String(t.text).trim();
    if ((sign === '+' || sign === '−') && (schema || arrows.length) && !t.on && !t.runs?.length && !t.angle)
      add(t, {
        id: uid(),
        kind: 'symbol',
        type: sign === '+' ? 'plus' : 'minus',
        x: t.x * 40,
        y: -t.y * 40,
        text: sign,
      });
    else
      try {
        add(t, importArtwork('caption', t, uid()));
      } catch {
        missing.add('spezielle Texte');
      }
  }
  const partMap = new Map<string, SceneObject>(),
    components = ChemDraw.components(graph) as string[][];
  for (const group of m.groups || []) {
    const groupId = uid();
    for (const id of group.items || []) {
      const o = ids.get(id);
      if (o) o.groupId = groupId;
    }
    for (const i of group.atoms || [])
      if (graph.atoms[i]) partMap.set(graph.atoms[i].id, { id: 'group', kind: 'symbol', x: 0, y: 0, groupId });
  }
  if (missing.size) notes.push('Ausgelassen: ' + [...missing].join(', ') + '.');
  if (!graph.atoms.length && !extras.length) throw Error('Keine bearbeitbaren Elemente gefunden.');
  extras.sort(
    (a, b) =>
      Number(a.artwork?.order || a.octetArrow?.order || 0) - Number(b.artwork?.order || b.octetArrow?.order || 0),
  );
  if (!arrows.length)
    return { graph: { ...graph, graphics: extras, ...(spectra.length ? { spectra } : {}) }, name, notes };

  const roleByAtom = new Map<string, string>();
  if (arrows.length === 1) {
    const atomBox = (atoms: number[]): Box | undefined => {
      const points = atoms.map(i => m.atoms[i]?.location).filter(Boolean);
      if (!points.length) return;
      return [
        Math.min(...points.map(p => p[0])) - 0.12,
        Math.min(...points.map(p => p[1])) - 0.18,
        Math.max(...points.map(p => p[0])) + 0.12,
        Math.max(...points.map(p => p[1])) + 0.18,
      ];
    };
    const arrow = arrows[0],
      model = octet.findReaction(m, arrow.id, m.arrows, atomBox, () => undefined);
    const index = model?.steps.findIndex((p: any) => p.kind === 'arrow' && p.id === arrow.id) ?? -1;
    if (model && index >= 0) {
      const assign = (parts: any[], role: string) => {
        for (const p of parts)
          if (p.kind === 'structure') for (const i of p.atoms) roleByAtom.set(graph.atoms[i].id, role);
      };
      assign(model.steps.slice(0, index), arrow.kind === 'retro' ? 'product' : 'reactant');
      assign(model.steps.slice(index + 1), arrow.kind === 'retro' ? 'reactant' : 'product');
      const conditions = model.conditions.get(arrow.id);
      if (conditions) assign([...conditions.above, ...conditions.below], 'reagent');
    }
  } else
    notes.push(
      label(
        'Bei mehreren Reaktionspfeilen bleiben die Rollen zunächst offen. Die Zeichnung ist vollständig bearbeitbar.',
        'With several reaction arrows the roles stay open at first. The drawing is fully editable.',
      ),
    );
  const molecules: SceneObject[] = components.map(ids => {
    const g = graphPart(graph, ids),
      role = roleByAtom.get(ids[0]),
      groupId = partMap.get(ids[0])?.groupId;
    return {
      id: uid(),
      kind: 'molecule',
      name: schemaComponentName(g),
      nameMode: 'automatic',
      x: 0,
      y: 0,
      scale: 1,
      graph: g,
      role,
      roleMode: role ? 'manual' : 'auto',
      roleSource: role ? 'manual' : 'auto',
      coefficient: 1,
      groupId,
    };
  });
  if (arrows.length === 1 && molecules.length && !roleByAtom.size)
    notes.push(
      label(
        'Die Rollen am Pfeil waren nicht eindeutig. Sie können im Schema ausgewählt werden.',
        'The roles at the arrow were not clear. They can be chosen in the scheme.',
      ),
    );
  return {
    graph,
    reaction: {
      id: uid(),
      name,
      objects: [...molecules, ...extras],
      joints: [],
      ...(spectra.length ? { spectra } : {}),
    },
    name,
    notes,
  };
}

// The valences the editor assumes for an unlabelled atom (octet/src/render.ts, hydrogens(); the same table is in
// chemistry/chemistry.py, EDITOR_VALENCE).
const EDITOR_VALENCE: Record<string, number> = { C: 4, Si: 4, N: 3, P: 3, B: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1 };

/** The fixed hydrogen count to hand to the editor, or undefined when the valence gives that count anyway. The editor
 *  labels every atom with a fixed count, so a stereocentre stored as [C@H] (older drawings) would read "CH". */
function fixedHydrogens(g: Graph, a: Atom): number | undefined {
  if (!a.noImplicit) return undefined;
  const fixed = a.explicitHs || 0,
    valence = EDITOR_VALENCE[a.element];
  const bonds = g.bonds.filter(b => b.a === a.id || b.b === a.id);
  const plain = bonds.every(b => (!b.kind || b.kind === 'covalent') && [1, 2, 3].includes(b.order));
  if (valence === undefined || a.radicals || !plain) return fixed;
  const charge = a.charge || 0,
    used = bonds.reduce((sum, b) => sum + b.order, 0);
  const target = valence === 4 ? valence - Math.abs(charge) : a.element === 'B' ? valence - charge : valence + charge;
  return Math.max(0, target - used) === fixed ? undefined : fixed;
}

function appendGraph(
  m: any,
  g: Graph,
  x: number,
  y: number,
  scale: number,
  notes: Set<string>,
  unknown: ReadonlySet<string>,
) {
  const index = new Map<string, number>(),
    part: number[] = [];
  for (const a of g.atoms) {
    const i = m.atoms.length;
    index.set(a.id, i);
    part.push(i);
    const labelMode = g.presentation?.atomLabels?.[a.id],
      fixedH = fixedHydrogens(g, a);
    m.atoms.push({
      label: a.element,
      location: [(a.x * scale + x) / 40, -(a.y * scale + y) / 40, 0],
      charge: a.charge || undefined,
      radical: a.radicals || undefined,
      isotope: a.isotope || undefined,
      map: a.atomMap || undefined,
      formulaIndex: a.formulaIndex,
      studioHideH: a.studioHideH,
      studioTerminal: a.studioTerminal,
      studioCarbons: a.studioCarbons,
      ...(fixedH !== undefined ? { implicitHCount: fixedH } : {}),
      ...(labelMode === 'show' || labelMode === 'hide' ? { shown: labelMode === 'show' } : {}),
      ...(a.highlightColor ? { colour: a.highlightColor } : {}),
      ...(['+', '-'].includes(g.presentation?.partialCharges?.manual?.[a.id]) &&
      g.presentation?.partialCharges?.visible !== false
        ? { partial: g.presentation.partialCharges.manual[a.id] }
        : {}),
    });
  }
  for (const b of g.bonds) {
    if (b.kind === 'ionic') {
      notes.add('Ionische Kontaktlinien');
      continue;
    }
    const a = index.get(b.a),
      z = index.get(b.b);
    if (a === undefined || z === undefined) continue;
    const pos = g.presentation?.multipleBonds?.[b.id];
    m.bonds.push({
      atoms: [a, z],
      type: b.kind === 'hydrogen' ? 10 : b.kind === 'coordinate' ? 9 : b.order,
      ...(b.lockedLength > 0 ? { studioLength: (b.lockedLength * scale) / 40 } : {}),
      ...(b.style === 'wedge' ? { stereo: 1 } : b.style === 'hash' ? { stereo: 6 } : {}),
      ...(b.kind === 'coordinate'
        ? { display: 'dative' }
        : b.style === 'wavy'
          ? { display: 'wavy' }
          : b.style === 'crossed' || b.stereo === 'STEREOANY' || unknown.has(b.id)
            ? { display: 'either' }
            : {}),
      ...(pos && pos !== 'auto' ? { position: pos === 'centered' ? 'centre' : pos === 'left' ? 'right' : 'left' } : {}),
      ...(b.highlightColor ? { colour: b.highlightColor } : {}),
    });
  }
  return part;
}

function legacyArtwork(o: SceneObject, id: number): { kind: 'shape' | 'arrow' | 'caption'; value: any } | null {
  const from = toPoint(o.x, o.y),
    to = toPoint(o.x2 ?? o.x, o.y2 ?? o.y),
    type = o.type || '',
    common = { id, from, to, colour: o.ink };
  if (['text', 'plus', 'charge', 'radical', 'lonePair'].includes(type))
    return {
      kind: 'caption',
      value: {
        id,
        x: from[0],
        y: from[1],
        text:
          o.text ||
          (type === 'plus'
            ? '+'
            : type === 'minus'
              ? '−'
              : type === 'lonePair'
                ? '••'
                : type === 'radical'
                  ? '•'
                  : '⁺'),
        align: 'centre',
        ...(type === 'minus' ? { chemical: false } : {}),
      },
    };
  if (stepToOctet[type]) return { kind: 'arrow', value: { ...o.octetArrow, ...common, kind: stepToOctet[type] } };
  if (['electron', 'fishhook'].includes(type)) {
    const [a, b] = from,
      [c, d] = to,
      curve = ChemDraw.curvePoints(o),
      middle = toPoint(curve[12].x, curve[12].y),
      cx = 2 * middle[0] - (a + c) / 2,
      cy = 2 * middle[1] - (b + d) / 2;
    // An electron arrow of a mechanism is Octet's own electron arrow (a circular arc: "curved" for a pair, "fishhook"
    // for one electron) through the same ends and the same middle point: Octet then treats it as an electron arrow,
    // not as a pen curve (until 5.6.8 mechanisms inserted into schemes kept the old engine's free curves).
    // bend: the middle's distance off the straight line, a fraction of its length, to the left from start to end.
    const length = Math.hypot(c - a, d - b);
    if (length > 1e-6) {
      const bend = ((middle[0] - (a + c) / 2) * -(d - b) + (middle[1] - (b + d) / 2) * (c - a)) / (length * length);
      return { kind: 'arrow', value: { ...common, kind: type === 'fishhook' ? 'fishhook' : 'curved', bend } };
    }
    return {
      kind: 'arrow',
      value: {
        ...common,
        kind: 'curve',
        end: type === 'fishhook' ? 'left' : 'full',
        curve: {
          points: [
            { at: from, c2: [a + (2 * (cx - a)) / 3, b + (2 * (cy - b)) / 3] },
            { at: to, c1: [c + (2 * (cx - c)) / 3, d + (2 * (cy - d)) / 3] },
          ],
        },
      },
    };
  }
  if (type.startsWith('gfx:orbital-'))
    return {
      kind: 'arrow',
      value: { ...common, kind: 'orbital', orbital: { shape: type.slice(12), phase: 'shaded' } },
    };
  const shapes: Record<string, string> = {
    'gfx:rect': 'box',
    'gfx:rounded': 'rounded',
    'gfx:oval': 'oval',
    'gfx:brackets': 'brackets',
    'gfx:parens': 'parens',
    'gfx:braces': 'braces',
    'gfx:tlc': 'tlc',
  };
  if (shapes[type])
    return {
      kind: 'shape',
      value: {
        ...common,
        kind: shapes[type],
        angle: -(o.rotation || 0),
        ...(o.filled ? { fill: 'solid' } : {}),
        side: o.side === 'both' ? undefined : o.side,
        tlc: type === 'gfx:tlc' ? { lanes: o.lanes || 3, spots: o.spots || [] } : undefined,
      },
    };
  const arrows: Record<string, string> = {
    'gfx:line': 'line',
    'gfx:dashed': 'line',
    'gfx:arc': 'arc',
    'gfx:dipole': 'dipole',
    'gfx:nogo': 'nogo',
    'gfx:block': 'block',
  };
  if (arrows[type])
    return {
      kind: 'arrow',
      value: {
        ...common,
        kind: arrows[type],
        ...(type === 'gfx:dashed' ? { style: 'dashed' } : {}),
        ...(type === 'gfx:arc' ? { bend: -0.28 } : {}),
      },
    };
  return null;
}

export function studioToOctet(source: Graph | Reaction, settings: any, unknown: ReadonlySet<string> = new Set()) {
  const m: any = { atoms: [], bonds: [], captions: [], arrows: [], shapes: [], groups: [] },
    notes = new Set<string>();
  const identity = { atoms: [] as string[], bonds: [] as string[] };
  const bind = (g: Graph) => {
    identity.atoms.push(...g.atoms.map(a => a.id));
    identity.bonds.push(
      ...g.bonds
        .filter(b => b.kind !== 'ionic' && g.atoms.some(a => a.id === b.a) && g.atoms.some(a => a.id === b.b))
        .map(b => b.id),
    );
  };
  let next = 1;
  const groups = new Map<string, { id: number; atoms: number[]; items: number[]; integral: true }>();
  const group = (id: string | undefined) => {
    if (!id) return;
    if (!groups.has(id)) groups.set(id, { id: next++, atoms: [], items: [], integral: true });
    return groups.get(id);
  };
  const add = (o: SceneObject) => {
    const id = next++,
      v = supportsArtwork(o) ? artworkValue(o, id) : legacyArtwork(o, id);
    if (!v) {
      notes.add('Einige spezielle Grafikobjekte');
      return;
    }
    if (v.kind === 'caption') m.captions.push(v.value);
    else if (v.kind === 'shape') m.shapes.push(v.value);
    else {
      m.arrows.push(v.value);
      for (const [key, side] of [
        ['text', 'above'],
        ['below', 'below'],
      ] as const)
        if (o[key]) {
          m.captions.push({
            id: next++,
            text: o[key],
            x: v.value.from[0],
            y: v.value.from[1],
            on: { arrow: id, side },
            align: 'centre',
          });
        }
    }
    group(o.groupId)?.items.push(id);
  };
  if ('objects' in source) {
    for (const o of source.objects) {
      if (o.kind === 'molecule' && o.graph) {
        bind(o.graph);
        const scale = o.scale || 1,
          indices = appendGraph(m, o.graph, o.x, o.y, scale, notes, unknown);
        group(o.groupId)?.atoms.push(...indices);
        for (const obj of o.graph.graphics || [])
          add({
            ...obj,
            x: o.x + obj.x * scale,
            y: o.y + obj.y * scale,
            x2: obj.x2 === undefined ? undefined : o.x + obj.x2 * scale,
            y2: obj.y2 === undefined ? undefined : o.y + obj.y2 * scale,
          });
        const label = ChemDraw.objectLabel(o);
        if (label) {
          const b = ChemDraw.labelBounds(o);
          m.captions.push({
            id: next++,
            text: label,
            x: b.cx / 40,
            y: -b.baseline / 40,
            align: 'centre',
            under: indices,
            studioName: true,
          });
        }
        if (
          indices.length &&
          Number.isFinite(o.coefficient) &&
          o.coefficient > 0 &&
          o.coefficient !== 1 &&
          o.role !== 'catalyst'
        ) {
          const b = ChemDraw.moleculeBox(o);
          m.captions.push({
            id: next++,
            text: String(o.coefficient),
            x: (b.x - 8) / 40,
            y: -(b.y + b.h / 2 + 5) / 40,
            align: 'right',
            chemical: false,
            under: indices,
            studioCoefficient: true,
          });
        }
      } else add(o);
    }
  } else {
    bind(source);
    appendGraph(m, source, 0, 0, 1, notes, unknown);
    for (const o of source.graphics || []) add(o);
  }
  const records = source.spectra || [];
  if (records.length) {
    let nextPeak = 1;
    m.spectra = records.map(row => {
      const measurement = octet.readMeasured(row.data);
      const newIds = new Map<number, number>();
      const relabeled = {
        ...measurement,
        groups: measurement.groups.map((group: { id: number; lo: number; hi: number; manual?: true }) => {
          const id = nextPeak++;
          newIds.set(group.id, id);
          return { ...group, id };
        }),
      };
      if (!('objects' in source))
        for (const [old, atoms] of Object.entries(row.links || {})) {
          const peak = newIds.get(Number(old));
          if (!peak) continue;
          source.atoms.forEach((atom, i) => {
            if (atoms.includes(atom.id)) (m.atoms[i].peaks ??= []).push(peak);
          });
        }
      return relabeled;
    });
  }
  m.groups = [...groups.values()].filter(g => g.items.length + g.atoms.length > 1);

  const style = opts(settings).renderStyle,
    docStyle = {
      ...octet.DEFAULT_STYLE,
      labelFont: style.font,
      labelSize: (style.size * 14.4) / 40,
      line: (style.line * 14.4) / 40,
      spacing: (style.gap / 40) * 100,
    };
  return { mol: { ...m, style: docStyle }, identity, notes: [...notes] };
}

export function encodeDrawing(
  source: Graph | Reaction,
  format: DrawingFormat,
  name: string,
  settings: any,
  unknown: ReadonlySet<string> = new Set(),
) {
  const { mol: m, notes } = studioToOctet(source, settings, unknown),
    docStyle = m.style;
  if (!m.atoms.length && !m.captions.length && !m.arrows.length && !m.shapes.length && !m.spectra?.length)
    throw Error(label('Keine exportierbare Zeichnung vorhanden.', 'No drawing that can be exported.'));
  const text =
    format === 'cdx'
      ? octet.toBase64(octet.writeCdx(m, docStyle, { name }))
      : format === 'cdxml'
        ? octet.toCdxml(m, docStyle, { name })
        : octet.writeOct(m, docStyle, { name });
  return { text, notes };
}

/**
 * A structure for a small picture (reaction roles, mechanism, structure choice): its atoms and bonds only. Projects
 * saved before 5.6.1 may still carry a scheme's plus signs and arrows inside a structure (see graphPart).
 */
export function structureOnly(graph: Graph): Graph {
  if (!graph.graphics?.length) return graph;
  const { graphics: _others, ...structure } = graph;
  return structure as Graph;
}
