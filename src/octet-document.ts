import { ChemDraw, uid } from './core';
import { graphPart, innerAtomId, projectOctet, schemaComponentName, studioToOctet } from './octet-exchange';
import { readCif, readOct, serialize } from '@studio/octet-editor';
import type { Graph, Molecule, Reaction, SceneObject } from './types';
import { label } from './app-language';

export type DrawingIdentity = { atoms: string[]; bonds: string[] };
export type OctetDrawing = { text: string; identity: DrawingIdentity };
type Conversion = ReturnType<typeof studioToOctet>;
type Source = Graph | Reaction;
export const isScene = (source: Source): source is Reaction => Array.isArray(source.objects);

function validIds(values: unknown, fallback: string[]) {
  const seen = new Set<string>();
  const incoming = Array.isArray(values) ? values : [];
  const reserved = new Set(incoming.filter(value => typeof value === 'string' && value.length));
  return fallback.map((candidate, index) => {
    const value = incoming[index];
    const id =
      typeof value === 'string' && value.length && !seen.has(value)
        ? value
        : !seen.has(candidate) && !reserved.has(candidate)
          ? candidate
          : uid();
    seen.add(id);
    return id;
  });
}

export function openOctet(source: Source, stored: OctetDrawing | undefined, settings: any) {
  const projected = studioToOctet(source, settings);
  const graphDrawing = () => {
    const { mol } = projected;
    const hasDrawing =
      mol.atoms.length || mol.shapes?.length || mol.arrows?.length || mol.captions?.length || mol.spectra?.length;
    return { ...projected, mol: hasDrawing ? mol : { ...mol, style: undefined }, projected };
  };
  if (!stored) return graphDrawing();
  try {
    const { mol } = readOct(stored.text);
    const recovered = identify(mol, projected.mol, projected.identity);
    const identity = {
      atoms: validIds(stored.identity?.atoms, recovered.atoms),
      bonds: validIds(stored.identity?.bonds, recovered.bonds),
    };
    return { mol, identity, projected, notes: [] };
  } catch (error) {
    return { ...graphDrawing(), readIssue: error instanceof Error ? error.message : String(error) };
  }
}

function identifyRows(values: any[], prior: any[], ids: string[], key: (row: any) => string) {
  const used = new Set<string>();
  const byReference = new Map(prior.map((row, i) => [row, ids[i]]));
  const byKey = new Map<string, string[]>();
  prior.forEach((row, i) => {
    const id = ids[i];
    if (id) {
      const name = key(row);
      const list = byKey.get(name) || [];
      list.push(id);
      byKey.set(name, list);
    }
  });
  const assigned = values.map(row => byReference.get(row));
  for (const id of assigned) if (id) used.add(id);
  return values.map((row, i) => {
    if (assigned[i]) return assigned[i]!;
    const exact = byKey.get(key(row))?.find(id => !used.has(id));
    const id = exact || (values.length === prior.length && !used.has(ids[i]) ? ids[i] : undefined) || uid();
    used.add(id);
    return id;
  });
}

export function identify(mol: any, prior: any, ids: DrawingIdentity): DrawingIdentity {
  const atoms = identifyRows(mol.atoms, prior.atoms, ids.atoms, a =>
    a.location
      .slice(0, 2)
      .map((v: number) => v.toFixed(4))
      .join(','),
  );
  const oldBonds = new Set(prior.bonds);
  const bonds = identifyRows(mol.bonds, prior.bonds, ids.bonds, b => {
    const list = oldBonds.has(b) ? ids.atoms : atoms;
    return b.atoms
      .map((i: number) => list[i])
      .sort()
      .join('/');
  });
  return { atoms, bonds };
}

/** True only when the drawing holds nothing at all. Any object of any kind counts (atoms, text, arrows, shapes,
 *  cycles, spectra, tables …, also kinds the editor adds later): every list of the drawing must be empty. */
export function drawingIsBlank(mol: any): boolean {
  return !Object.values(mol ?? {}).some(part => Array.isArray(part) && part.length > 0);
}

export function snapshot(mol: any, identity: DrawingIdentity): OctetDrawing {
  return { text: serialize(mol), identity };
}

/** The drawing as Octet text (as saved), also for a molecule that was never opened in the editor; '' if unreadable. */
export function drawingText(item: Molecule | Reaction, settings: any) {
  if (item.octetDrawing?.text) return item.octetDrawing.text;
  try {
    return serialize(
      openOctet(isScene(item as Source) ? (item as Reaction) : (item as Molecule).graph, undefined, settings).mol,
    );
  } catch {
    return '';
  }
}

// A host edit and its native drawing are saved in the same history step.
export function syncHostDrawing(before: Molecule | Reaction, after: Molecule | Reaction, settings: any) {
  if (before.octetDrawing?.text !== after.octetDrawing?.text) return;
  const oldSource: Source = 'objects' in before ? (before as Reaction) : before.graph;
  const nextSource: Source = 'objects' in after ? (after as Reaction) : after.graph;
  if (JSON.stringify(oldSource) === JSON.stringify(nextSource)) return;
  const { mol, identity, projected } = openOctet(oldSource, before.octetDrawing as OctetDrawing | undefined, settings);
  const patch = patchDrawing(mol, identity, projected, studioToOctet(nextSource, settings));
  if (patch) after.octetDrawing = snapshot(patch.mol, patch.identity);
}

function keepGraph(next: Graph, previous: Graph): Graph {
  const atoms = new Map(previous.atoms.map(a => [a.id, a])),
    bonds = new Map(previous.bonds.map(b => [b.id, b]));
  const stereoMarks = (g: Graph) => {
    const marks = new Map<string, string[]>();
    for (const b of g.bonds) {
      if (b.order !== 1 || !['wedge', 'hash', 'wavy'].includes(b.style || '')) continue;
      const at = marks.get(b.a) || [];
      at.push([b.b, b.style].join(':'));
      marks.set(b.a, at);
    }
    return new Map([...marks].map(([id, styles]) => [id, styles.sort().join('/')]));
  };
  const oldMarks = stereoMarks(previous),
    newMarks = stereoMarks(next);
  for (const a of next.atoms) {
    const old = atoms.get(a.id);
    if (old?.element === a.element) {
      if (old.chiral && oldMarks.get(a.id) === newMarks.get(a.id)) {
        a.chiral = old.chiral;
        if (old.chiralPermutation) a.chiralPermutation = old.chiralPermutation;
      }
      if (old.highlightSource) a.highlightSource = old.highlightSource;
    }
  }
  for (const b of next.bonds) {
    const old = bonds.get(b.id);
    if (old && old.order === b.order && old.a === b.a && old.b === b.b && old.style === b.style) {
      if (old.stereo && (!old.stereoAtoms || old.stereoAtoms.every(id => next.atoms.some(a => a.id === id)))) {
        b.stereo = old.stereo;
        b.stereoAtoms = old.stereoAtoms;
      }
      if (old.highlightSource) b.highlightSource = old.highlightSource;
    }
  }
  const presentation = { ...previous.presentation, ...next.presentation };
  const priorPartial = previous.presentation?.partialCharges,
    nativePartial = next.presentation?.partialCharges?.manual;
  if (priorPartial) {
    const manual: Record<string, unknown> = {};
    for (const atom of next.atoms) {
      const prior = priorPartial.manual?.[atom.id],
        read = nativePartial?.[atom.id];
      const expected = priorPartial.visible !== false && (prior === '+' || prior === '-') ? prior : undefined;
      const value = read === expected ? prior : read;
      if (value !== undefined) manual[atom.id] = value;
    }
    presentation.partialCharges = { ...priorPartial, manual };
  }
  return { ...previous, ...next, presentation };
}

function retainMolecules(next: SceneObject[], previous: SceneObject[]) {
  const pending = new Set(previous);
  return next.map(row => {
    if (!row.graph) return row;
    const ids = new Set(row.graph.atoms.map(a => a.id));
    const previousRow = [...pending].find(o => o.graph?.atoms.some(a => ids.has(a.id)));
    if (!previousRow?.graph) return row;
    pending.delete(previousRow);
    const automatic =
      previousRow.nameMode === 'automatic' ||
      (!previousRow.nameMode && (!previousRow.name || ['Molekül', 'Molecule'].includes(previousRow.name)));
    return {
      ...previousRow,
      ...row,
      id: previousRow.id,
      name: automatic ? row.name : previousRow.name,
      nameMode: automatic ? 'automatic' : previousRow.nameMode,
      autoRole: row.role,
      coefficient: previousRow.coefficient ?? 1,
      ...(previousRow.roleMode === 'manual' && !previousRow.octetRole
        ? { role: previousRow.role, roleMode: 'manual', roleSource: previousRow.roleSource }
        : {}),
      graph: keepGraph(row.graph, previousRow.graph),
    };
  });
}

/** Plus and minus signs once each: projects saved before 5.6.1 can hold copies of one sign at the same place. */
function distinctSigns(objects: SceneObject[]): SceneObject[] {
  const seen = new Set<string>();
  return objects.filter(o => {
    if (o.kind !== 'symbol' || !['plus', 'minus'].includes(o.type || '')) return true;
    const key = [o.type, Math.round(o.x), Math.round(o.y)].join(':');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function projectDrawing(
  mol: any,
  identity: DrawingIdentity,
  source: Source,
  name: string,
): { value: Source; issue?: string } {
  // A picture stays in the Octet drawing only (the program's own model has none): a drawing with nothing but pictures
  // (a pasted 3D picture) is no error ("no editable elements") but simply nothing to take over.
  const hasInk =
    mol.atoms.length ||
    mol.shapes?.some((s: any) => s.kind !== 'picture') ||
    mol.arrows?.length ||
    mol.captions?.length ||
    mol.spectra?.length;
  if (isScene(source)) {
    try {
      const next = hasInk ? projectOctet(mol, name, identity, undefined, true) : null;
      const raw = next?.reaction?.objects;
      const remaining = next?.graph;
      const unassigned: SceneObject[] = remaining?.atoms.length
        ? (ChemDraw.components(remaining) as string[][]).map(ids => {
            const graph = graphPart(remaining, ids);
            return {
              id: uid(),
              kind: 'molecule',
              name: schemaComponentName(graph),
              nameMode: 'automatic',
              x: 0,
              y: 0,
              scale: 1,
              graph,
              roleMode: 'auto',
              coefficient: 1,
            };
          })
        : [];
      const rows = retainMolecules(raw || [...unassigned, ...distinctSigns(remaining?.graphics || [])], source.objects);
      for (const row of rows)
        if (
          row.graph &&
          row.roleSource === 'manual' &&
          !source.objects.some(o => o.id === row.id && o.roleMode === 'manual' && !o.octetRole)
        ) {
          row.autoRole = row.role;
          row.roleSource = 'computed';
          row.octetRole = true;
        }
      return { value: { ...source, objects: rows, joints: [] } };
    } catch (e) {
      return { value: source, issue: (e as Error).message };
    }
  }
  try {
    if (!hasInk) return { value: keepGraph({ atoms: [], bonds: [], graphics: [] }, source) };
    const next = projectOctet(mol, name, identity);
    return {
      value: keepGraph(
        next.reaction ? { ...next.graph, graphics: next.reaction.objects.filter(o => !o.graph) } : next.graph,
        source,
      ),
    };
  } catch (e) {
    return { value: source, issue: (e as Error).message };
  }
}

const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
function patchFields(raw: any, old: any, next: any) {
  if (!raw || !old) return next;
  const result = { ...raw };
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (same(old[key], next[key])) continue;
    if (next[key] === undefined) delete result[key];
    else result[key] = next[key];
  }
  return result;
}
const artworkKey = (a: any) => JSON.stringify(a.text !== undefined ? [a.text, a.x, a.y] : [a.kind, a.from, a.to]);

// Analysis tools can change a label, add a structure or annotate atoms. Apply those edits to the Octet
// document by comparing the projections. Objects the projection cannot represent remain in the document.
export function patchDrawing(raw: any, ids: DrawingIdentity, previous: Conversion, next: Conversion) {
  if (same(previous.mol, next.mol)) return;
  const merged = { ...raw };
  const oldAtomIndex = new Map(previous.identity.atoms.map((id, i) => [id, i]));
  const rawAtomIndex = new Map(ids.atoms.map((id, i) => [id, i]));
  const keptAtoms = new Set(next.identity.atoms);
  const removed = new Set(previous.identity.atoms.filter(id => !keptAtoms.has(id)));
  // Keep the original index ordering when possible. Native objects reference atom indices.
  const atomIds = [
    ...ids.atoms.filter(id => !removed.has(id)),
    // A residue label's written-out atoms (octet-exchange writtenOut) stay inside the label.
    ...next.identity.atoms.filter(id => !rawAtomIndex.has(id) && !innerAtomId(id)),
  ];
  const newAtomIndex = new Map(atomIds.map((id, i) => [id, i]));
  const nextAtomIndex = new Map(next.identity.atoms.map((id, i) => [id, i]));
  merged.atoms = atomIds.map(id => {
    const old = previous.mol.atoms[oldAtomIndex.get(id) ?? -1],
      value = next.mol.atoms[nextAtomIndex.get(id) ?? -1],
      orig = raw.atoms[rawAtomIndex.get(id) ?? -1];
    return value ? patchFields(orig, old, value) : orig;
  });
  const nextBonds = new Map(next.identity.bonds.map((id, i) => [id, next.mol.bonds[i]]));
  const oldBonds = new Map(previous.identity.bonds.map((id, i) => [id, previous.mol.bonds[i]]));
  const bondIds = [
    ...ids.bonds.filter(id => !oldBonds.has(id) || nextBonds.has(id)),
    ...next.identity.bonds.filter(id => !ids.bonds.includes(id) && !innerAtomId(id)),
  ];
  // A bond to a residue label's written-out atom ends at the label.
  const endpoints = (bond: any, list: string[]) => bond.atoms.map((i: number) => list[i]?.split('~')[0]);
  const visibleBondIds: string[] = [];
  merged.bonds = bondIds.flatMap(id => {
    const orig = raw.bonds[ids.bonds.indexOf(id)],
      old = oldBonds.get(id),
      value = nextBonds.get(id);
    const bond = value ? patchFields(orig, old && { ...old, atoms: undefined }, { ...value, atoms: undefined }) : orig;
    const changed =
      value && (!old || !same(endpoints(old, previous.identity.atoms), endpoints(value, next.identity.atoms)));
    const ends = changed || !orig ? endpoints(value, next.identity.atoms) : endpoints(orig, ids.atoms);
    const atoms = ends.map((a: string) => newAtomIndex.get(a));
    if (atoms.some((i: number | undefined) => i === undefined)) return [];
    visibleBondIds.push(id);
    // A bond between residue labels keeps which of their atoms it joins.
    return [{ ...bond, ...(orig?.ports ? { ports: orig.ports } : {}), atoms }];
  });
  if (removed.size) {
    const remap = (items: number[]) =>
      items.flatMap(i => {
        const index = newAtomIndex.get(ids.atoms[i]);
        return index === undefined ? [] : [index];
      });
    merged.groups = (raw.groups || []).map((g: any) => ({ ...g, atoms: remap(g.atoms) }));
    merged.cycles = (raw.cycles || []).map((c: any) => ({ ...c, nodes: c.nodes.map((node: number[]) => remap(node)) }));
    merged.captions = (raw.captions || []).map((c: any) => (c.under ? { ...c, under: remap(c.under) } : c));
  }

  let itemId =
    Math.max(
      0,
      ...['arrows', 'shapes', 'captions', 'cycles', 'groups'].flatMap(key => (raw[key] || []).map((o: any) => o.id)),
    ) + 1;
  const arrowIds = new Map<number, number>();
  for (const key of ['arrows', 'shapes', 'captions'] as const) {
    const old = previous.mol[key] || [],
      later = next.mol[key] || [];
    if (same(old, later)) continue;
    const itemKey = (row: any, atoms: string[]) =>
      row.studioCoefficient || row.studioName
        ? JSON.stringify([
            row.studioCoefficient ? 'coefficient' : 'name',
            (row.under || []).map((i: number) => atoms[i]).sort(),
          ])
        : artworkKey(row);
    const previousByKey = new Map<string, any>(old.map((row: any) => [itemKey(row, previous.identity.atoms), row]));
    const nativeByKey = new Map<string, any>((merged[key] || []).map((row: any) => [itemKey(row, atomIds), row]));
    const edits = new Map<number, any>();
    const appended: any[] = [];
    for (const row of later) {
      const sig = itemKey(row, next.identity.atoms),
        native = nativeByKey.get(sig),
        before = previousByKey.get(sig);
      const id = native?.id ?? itemId++;
      if (key === 'arrows') arrowIds.set(row.id, id);
      const under = row.under?.flatMap((i: number) => {
        const index = newAtomIndex.get(next.identity.atoms[i]);
        return index === undefined ? [] : [index];
      });
      const value = {
        ...row,
        id,
        ...(under ? { under } : {}),
        ...(row.on ? { on: { ...row.on, arrow: arrowIds.get(row.on.arrow) ?? row.on.arrow } } : {}),
      };
      if (native) {
        if (before) edits.set(id, patchFields(native, { ...before, id }, value));
      } else if (!before) appended.push(value);
    }
    const survivingKeys = new Set<string>(later.map((row: any) => itemKey(row, next.identity.atoms)));
    merged[key] = [
      ...(merged[key] || [])
        .filter((row: any) => {
          const sig = itemKey(row, atomIds);
          return row.studioName || row.studioCoefficient
            ? survivingKeys.has(sig)
            : !previousByKey.has(sig) || survivingKeys.has(sig);
        })
        .map((row: any) => edits.get(row.id) || row),
      ...appended,
    ];
  }
  if (!same(previous.mol.style, next.mol.style))
    merged.style = patchFields(raw.style, previous.mol.style, next.mol.style);
  if (!same(previous.mol.spectra, next.mol.spectra)) merged.spectra = next.mol.spectra;
  return { mol: merged, identity: { atoms: atomIds, bonds: visibleBondIds } };
}

export function readDrawingImport(file: { name: string; text: string; extension: string }) {
  // CIF and mmCIF (Octet 1.1.2): a crystal structure, or a macromolecule's ligands, as a drawing.
  const cif = /^\.(cif|mcif|mmcif)$/i.test(file.extension);
  const { mol, lost } = cif
    ? { mol: readCif(file.text), lost: {} as Record<string, number> }
    : readOct(file.text, file.extension.toLowerCase() === '.oct');
  const name = file.name.replace(/\.(octet|oct|cdxml|cdx|cif|mcif|mmcif)$/i, '');
  const identity: DrawingIdentity = { atoms: mol.atoms.map(() => uid()), bonds: mol.bonds.map(() => uid()) };
  const reaction =
    (mol.arrows || []).some((a: any) => ['reaction', 'equilibrium', 'retro', 'resonance'].includes(a.kind)) ||
    mol.cycles?.length;
  const source: Source = reaction ? { id: uid(), name, objects: [], joints: [] } : { atoms: [], bonds: [] };
  const { value, issue } = projectDrawing(mol, identity, source, name);
  const notes = Object.keys(lost).length
    ? [
        label(
          'Einige Elemente des Dateiformats konnten nicht gelesen werden.',
          'Some elements of the file format could not be read.',
        ),
      ]
    : [];
  if (issue) notes.push(label('Zeichnung geöffnet. ', 'Drawing opened. ') + issue);
  return { name, value, notes, drawing: snapshot(mol, identity) };
}
