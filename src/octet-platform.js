import { studioVersion } from './version';
import { label } from './app-language';
import { figureTransfer, COPY_MARGIN_PT } from './figure-export';
// Desktop services used by the embedded drawing tools.

export const invoke = async (name, args) => {
  if (name === 'copy_to_clipboard' || name === 'copy_clipboard') {
    const row = args.copy ?? args.clipboard ?? args;
    const { svg, octetJson, smiles, text, cdxml, cdx, molfile } = row;
    const custom = octetJson ? { kind: 'octet', octet: octetJson, cdxml, cdx, molfile, smiles } : undefined;
    // A drawn selection goes to Word and PowerPoint as a picture (desktop/office-clipboard.cjs); plain text stays text.
    if (svg)
      return window.studio.clipboardWrite({
        ...figureTransfer(svg, COPY_MARGIN_PT),
        custom,
        drawing: octetJson ? { name: '', octet: octetJson } : undefined,
      });
    return window.studio.clipboardWrite({ text: text ?? smiles ?? cdxml ?? '', custom });
  }
  if (name === 'read_clipboard') {
    const data = await window.studio.clipboardRead({ includePicture: true });
    let drawing = {};
    if (data.custom)
      try {
        drawing = JSON.parse(data.custom);
      } catch {}
    return {
      text: data.text,
      octet: drawing.octet,
      cdxml: drawing.cdxml,
      cdx: drawing.cdx,
      molfile: drawing.molfile,
      smiles: drawing.smiles,
      picture: data.picture,
      filled: !!(data.text || data.custom || data.picture),
    };
  }
  if (name === 'import_structure') {
    const file = await window.studio.readChemical();
    if (!file) return null;
    if (!['.smi', '.smiles', '.txt'].includes(file.extension))
      throw new Error(label('Bitte eine SMILES- oder Textdatei wählen.', 'Choose a SMILES or text file.'));
    return [file.name, file.text];
  }
  // Octet 1.1.2's online services and files (desktop/octet-services.cjs and the octetService handler in main.cjs).
  // The editor asks only when Online search is on and the user chose a search, Find hazards or a typed name.
  const service = (command, values) => window.studio.octetService(command, values);
  if (name === 'search_online') return service('search', args);
  if (name === 'open_link') {
    const link = String(args?.name ?? '');
    if (link.startsWith('pubchem:')) return service('openPubChem', { cid: link.slice(8) });
    return undefined; // Octet's own pages (feedback, releases …) are not Molecule Studio's
  }
  if (name === 'pubchem_structure') return service('pubchemStructure', { text: args.text });
  if (name === 'pubchem_cas') return service('pubchemCas', { key: args.key });
  if (name === 'pubchem_hazards') return service('pubchemHazards', { key: args.key });
  if (name === 'user_name') return service('userName');
  if (name === 'insert_file') return service('insertFile');
  if (name === 'open_cif') return service('openCif');
  if (name === 'pick_style_file') return service('pickStyleFile');
  if (name === 'pick_colour') return null; // the page's own eyedropper (Chromium's EyeDropper) picks
  if (name.startsWith('set_')) return undefined; // the native menu's state: Molecule Studio has its own menus
  if (name === 'export_file') {
    const row = args.export,
      format = row.format;
    // File → More Formats (CML, connection table, chemfig, 3MF) and Settings → Save to file (ChemDraw style sheet).
    if (row.cds) return service('saveFile', { name: row.name, extension: 'cds', data: row.cds });
    if (format === 'cml' || format === 'ct')
      return service('saveFile', { name: row.name, extension: format, data: row.mdl });
    if (format === 'tex') return service('saveFile', { name: row.name, extension: 'tex', data: row.tex });
    if (format === '3mf') return service('saveFile', { name: row.name, extension: '3mf', data: row.model });
    if (['oct', 'cdxml', 'cdx', 'mol', 'mol2000', 'sdf', 'sdf2000', 'rxn', 'rxn2000', 'smi'].includes(format)) {
      const extension = format.replace('2000', '');
      return window.studio.writeChemical({ extension, text: row[extension] ?? row.mdl ?? row.smiles, name: row.name });
    }
    if (row.svg && ['svg', 'png', 'pdf', 'bmp'].includes(format)) {
      return window.studio.export({
        ...figureTransfer(row.svg),
        format,
        name: row.name,
        transparent: row.transparent,
        dpi: Math.max(600, row.dpi ?? 600),
        drawing: row.octetJson ? { name: row.name ?? '', octet: row.octetJson } : undefined,
      });
    }
    throw new Error('Verfügbare Exportformate findest du unter Exportieren und im Menü Chemiedateien.');
  }
  if (name === 'fonts') return [];
  if (name === 'app_version') return studioVersion;
  throw new Error('Diese Octet-Systemaktion ist in Molecule Studio nicht verfügbar.');
};
export const getCurrentWindow = () => ({});
export const getCurrentWebviewWindow = () => ({ listen: async () => () => {} });
