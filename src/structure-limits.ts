// What the covalent-only calculations (3D model, Gasteiger partial charges) cannot take, said before they start
// (audit F08, 27.11.2026: ions and metal complexes were refused only after starting, with a worker error).
import { label as ui } from './app-language';
import type { Graph } from './types';

const NONMETALS = new Set([
  'H',
  'He',
  'B',
  'C',
  'N',
  'O',
  'F',
  'Ne',
  'Si',
  'P',
  'S',
  'Cl',
  'Ar',
  'As',
  'Se',
  'Br',
  'Kr',
  'Te',
  'I',
  'Xe',
  'At',
  'Rn',
]);

/** Number of separate parts of a structure (joined by covalent bonds). */
export function covalentParts(g: Graph): number {
  const parent = new Map(g.atoms.map(a => [a.id, a.id]));
  const root = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const b of g.bonds)
    if ((b.kind || 'covalent') === 'covalent' && parent.has(b.a) && parent.has(b.b)) parent.set(root(b.a), root(b.b));
  return new Set(g.atoms.map(a => root(a.id))).size;
}

/** Why a calculation for covalent molecules cannot run on this structure, or undefined when it can. */
export function covalentLimit(g: Graph | undefined, kind: '3d' | 'charges'): string | undefined {
  if (!g?.atoms.length) return undefined;
  const what =
    kind === '3d'
      ? ui('Das 3D-Modell', 'The 3D model')
      : ui('Das Partialladungsmodell (Gasteiger)', 'The partial charge model (Gasteiger)');
  if (g.bonds.some(b => (b.kind || 'covalent') !== 'covalent'))
    return (
      what +
      ui(
        ' rechnet nur kovalente Moleküle. Diese Struktur enthält Koordinations-, Ionen- oder Kontaktbindungen (z. B.' +
          ' einen Metallkomplex); dafür fehlt hier ein Metall- bzw. Wechselwirkungsmodell. Zeichnen, benennen und exportieren geht weiter.',
        ' only handles covalent molecules. This structure contains coordinate, ionic or contact bonds (e.g.' +
          ' a metal complex); a metal or interaction model for them is missing here. Drawing, naming and export still work.',
      )
    );
  const metals = [...new Set(g.atoms.filter(a => !NONMETALS.has(a.element)).map(a => a.element))];
  if (kind === 'charges' && metals.length)
    return ui(
      `Das Partialladungsmodell (Gasteiger) hat keine Parameter für ${metals.join(', ')}. Für Salze wie Natriumbenzoat das organische Ion allein zeichnen oder auswählen.`,
      `The partial charge model (Gasteiger) has no parameters for ${metals.join(', ')}. For salts such as sodium benzoate, draw or select the organic ion alone.`,
    );
  const parts = covalentParts(g);
  if (kind === '3d' && parts > 1)
    return ui(
      `Die Zeichnung besteht aus ${parts} getrennten Teilen (z. B. Kation und Anion eines Salzes).` +
        ` 3D wird für einen zusammenhängenden Teil berechnet: diesen Teil in ein eigenes Molekül kopieren (markieren, Strg+C, neues Molekül, Strg+V).` +
        ` Eine zufällige Anordnung getrennter Teile wäre keine berechnete Struktur.`,
      `The drawing has ${parts} separate parts (e.g. the cation and anion of a salt).` +
        ` 3D is calculated for one connected part: copy that part into a molecule of its own (select, Ctrl+C, new molecule, Ctrl+V).` +
        ` A random arrangement of separate parts would not be a calculated structure.`,
    );
  return undefined;
}
