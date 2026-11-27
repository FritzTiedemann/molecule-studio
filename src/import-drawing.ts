import { chem, ChemDraw, uid } from './core';
import { type DrawingFile } from './octet-exchange';
import { isScene, readDrawingImport } from './octet-document';
import { store } from './store';
import { label as ui } from './app-language';

export function addDrawingFile(file: DrawingFile) {
  const { name, value, drawing, notes } = readDrawingImport(file);
  if (isScene(value)) {
    const scene = { ...value, octetDrawing: drawing };
    store.change(
      'Reaktionszeichnung importieren',
      () => {
        store.project.reactions.push(scene);
      },
      false,
    );
    store.select('schema', scene.id);
  } else {
    const id = store.addMolecule(name || ui('Importierte Zeichnung', 'Imported drawing'), value);
    store.change(
      'Zeichnungsdaten übernehmen',
      () => {
        store.project.molecules.find(m => m.id === id)!.octetDrawing = drawing;
      },
      false,
    );
  }
  return notes;
}

/**
 * A structure file (MOL, SDF, SMILES, RXN): a single structure is placed into the open drawing; SD and SMILES files
 * with several structures become new molecules of the project; RXN becomes a new scheme. Entries that cannot be read
 * are skipped and named in the message (desktop chemistry: import_sdf, import_smiles_file).
 */
export async function importStructureFile(file: DrawingFile, onInsert: (item: any) => void) {
  const extension = file.extension.toLowerCase(),
    name = file.name.replace(/\.[^.]+$/, '');
  const projectId = store.state.projectId,
    documentId = store.state.documentId;
  const smiles = ['.smi', '.smiles', '.txt'].includes(extension) && !/M {2}END/.test(file.text);
  const result = await chem(
    extension === '.rxn' ? 'importRXN' : extension === '.sdf' ? 'importSDF' : smiles ? 'importSMILES' : 'import',
    { text: file.text },
  );
  if (store.state.projectId !== projectId || store.state.documentId !== documentId)
    throw Error(
      ui(
        'Die geöffnete Zeichnung hat gewechselt. Bitte die Datei erneut öffnen.',
        'The open drawing has changed. Please open the file again.',
      ),
    );
  if (extension === '.rxn') {
    const id = uid(),
      objects: any[] = [];
    for (const role of ['reactant', 'product', 'reagent']) {
      let y = 0;
      for (const row of result.items.filter((item: any) => item.role === role)) {
        const graph = ChemDraw.freshGraph(row.graph),
          b = ChemDraw.bounds(graph);
        objects.push({
          ...row,
          id: uid(),
          kind: 'molecule',
          graph,
          x: (role === 'product' ? 400 : role === 'reagent' ? 150 : -180) - b.x,
          y: (role === 'reagent' ? -150 : y) - b.y,
          scale: 1,
          roleMode: 'manual',
          roleSource: 'manual',
        });
        y += b.h + 80;
      }
    }
    objects.push({ id: uid(), kind: 'symbol', type: 'arrow', x: 100, y: 0, x2: 300, y2: 0 });
    store.change(
      'Reaktion importieren',
      () => {
        store.project.reactions.push({ id, name, objects, joints: [] });
      },
      false,
    );
    store.select('schema', id);
    return 'Reaktion importiert.';
  }
  if (Array.isArray(result?.items)) {
    const items = result.items as any[];
    const notes = [
      ...(result.skipped?.length
        ? [
            (result.skipped.length === 1 ? ui('Eintrag ', 'Entry ') : ui('Einträge ', 'Entries ')) +
              result.skipped.slice(0, 10).join(', ') +
              (result.skipped.length > 10 ? ' …' : '') +
              ui(' nicht lesbar und ausgelassen.', ' not readable and left out.'),
          ]
        : []),
      ...(result.truncated
        ? [ui('Nur die ersten 500 Strukturen übernommen.', 'Only the first 500 structures were taken over.')]
        : []),
    ];
    // One structure (a SMILES or SD file with one entry): into the open drawing, like a single MOL file.
    if (items.length === 1 && extension !== '.sdf') {
      onInsert({ ...items[0], name: items[0].name || name });
      return [ui('Struktur importiert.', 'Structure imported.'), ...notes].join(' ');
    }
    store.change(
      extension === '.sdf' ? 'SDF importieren' : 'SMILES-Datei importieren',
      () => {
        items.forEach((item, i) =>
          store.project.molecules.push({ id: uid(), name: item.name || name + ' ' + (i + 1), graph: item.graph }),
        );
      },
      false,
    );
    return [
      items.length +
        (items.length === 1
          ? ui(' Molekül importiert.', ' molecule imported.')
          : ui(' Moleküle importiert.', ' molecules imported.')),
      ...notes,
    ].join(' ');
  }
  onInsert({ ...result, name });
  return ui('Struktur importiert.', 'Structure imported.');
}
