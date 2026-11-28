// Exportieren: the figure (PublicationExport) and chemical files (MOL, SDF, SMILES, RXN, CDXML, CDX, OCT).
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { encodeDrawing, type DrawingFormat } from '../octet-exchange';
import { PublicationExport } from '../PublicationExport';
import { useState } from 'react';
import { store } from '../store';
import { clone } from '../core';
import { Action, Field } from '../App';
import type { Graph } from '../types';
import { useJob, Busy, sceneItems } from './shared';
import type { PanelProps } from './shared';

export function ExportWorkspace(p: PanelProps) {
  const [tab, setTab] = useState(p.data?.tab || 'graphic');
  return (
    <>
      <div className="tabs" aria-label={ui('Exportformat', 'Export format')}>
        <button
          aria-current={tab === 'graphic' ? 'page' : undefined}
          className={tab === 'graphic' ? 'active' : ''}
          onClick={() => setTab('graphic')}
        >
          {ui('Abbildung', 'Figure')}
        </button>
        <button
          aria-current={tab === 'chemical' ? 'page' : undefined}
          className={tab === 'chemical' ? 'active' : ''}
          onClick={() => setTab('chemical')}
        >
          {ui('Chemiedateien', 'Chemical files')}
        </button>
      </div>
      {tab === 'graphic' ? <PublicationExport {...p} /> : <ExchangePanel {...p} />}
    </>
  );
}

// Formats the drawing editor writes itself (Octet 1.1.2, File → More Formats), each an editor command: it saves the
// selection, or the whole drawing.
const EDITOR_FORMATS: Record<string, string> = {
  cml: 'more_cml',
  ct: 'more_ct_export',
  tex: 'more_chemfig',
  '3mf': 'more_3mf',
  generic: 'expand_generic_sdf',
};

// Configurations at a metal (cis/trans square planar, trigonal bipyramidal, octahedral) that MOL, SDF and RXN cannot
// carry with the current runtime (the export refuses them); SMILES and the drawing formats keep them.
const METAL_CONFIGURATIONS = new Set(['CHI_SQUAREPLANAR', 'CHI_TRIGONALBIPYRAMIDAL', 'CHI_OCTAHEDRAL']);

export function ExchangePanel(p: PanelProps) {
  // Audit F07: say before choosing which formats keep the configuration, instead of failing after the choice.
  const metalConfiguration = !!store.graph?.atoms.some(a => METAL_CONFIGURATIONS.has(a.chiral || ''));
  const [format, setFormat] = useState(store.graph ? (metalConfiguration ? 'smi' : 'mol') : 'rxn'),
    [busy, setBusy] = useState(false),
    job = useJob(p.onError);
  const exportText = async () => {
    const name = store.molecule?.name || store.reaction?.name || ui('Zeichnung', 'Drawing');
    const drawing = store.graph || store.reaction;
    if (EDITOR_FORMATS[format]) {
      if (!p.octet?.current) throw Error(ui('Öffne zuerst eine Zeichnung.', 'Open a drawing first.'));
      p.octet.current.run(EDITOR_FORMATS[format]);
      return;
    }
    if (['oct', 'cdxml', 'cdx'].includes(format) && drawing) {
      if (p.octet?.current) {
        const text = p.octet.current.format(format);
        if (!text)
          throw Error(
            ui(
              'Die Zeichenfläche kann dieses Format für die aktuelle Zeichnung nicht erzeugen.',
              'The canvas cannot produce this format for the current drawing.',
            ),
          );
        const file = await window.studio.writeChemical({ text, extension: format, name });
        if (file) p.onNotice(ui('Zeichnung exportiert.', 'Drawing exported.'));
        return;
      }
      const graphs = (
        'objects' in drawing ? drawing.objects.filter((o: any) => o.graph).map((o: any) => o.graph) : [drawing]
      ).filter((g: Graph) => g.atoms.length);
      const unknown = new Set<string>();
      if (graphs.length) {
        const checked = await job.run('validateMany', {
          items: graphs.map((graph: Graph, i: number) => ({ id: String(i), graph })),
        });
        if (!checked) return;
        for (const item of checked) for (const id of item.stereoDisplay?.unknown || []) unknown.add(id);
      }
      if ((store.graph || store.reaction) !== drawing)
        throw Error(
          ui('Die Zeichnung hat sich während der Vorbereitung geändert.', 'The drawing changed during preparation.'),
        );
      const result = encodeDrawing(drawing, format as DrawingFormat, name, store.state.document.settings, unknown);
      const file = await window.studio.writeChemical({ text: result.text, extension: format, name });
      if (file)
        p.onNotice(
          ui('Zeichnung exportiert.', 'Drawing exported.') +
            (result.notes.length ? ui(' Ausgelassen: ', ' Left out: ') + result.notes.join(', ') + '.' : ''),
        );
      return;
    }
    const result = await job.run(
      format === 'sdf' ? 'exportSDF' : format === 'rxn' ? 'exportRXN' : format === 'smi' ? 'analyze' : 'molfile',
      format === 'sdf'
        ? { items: store.project.molecules }
        : format === 'rxn'
          ? { items: sceneItems() }
          : { graph: clone(store.graph) },
    );
    if (result) {
      // A SMILES file is "SMILES<Tab>name" and a line end, as other programs write and read it.
      const text =
        format === 'smi'
          ? result.smiles + '\t' + name.replace(/\s+/g, ' ').trim() + '\n'
          : result.text || result.smiles || result;
      const file = await window.studio.writeChemical({ text, extension: format, name });
      if (file)
        p.onNotice(
          ui('Chemiedatei exportiert.', 'Chemical file exported.') +
            (result.skippedEmpty
              ? ' ' + result.skippedEmpty + ui(' leere Zeichnung(en) ausgelassen.', ' empty drawing(s) left out.')
              : ''),
        );
    }
  };
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      p.onError(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="button-row">
        <Field label={ui('Austauschformat', 'File format')}>
          <select value={format} onChange={e => setFormat(e.target.value)}>
            <option value="mol" disabled={!store.graph || metalConfiguration}>
              {metalConfiguration
                ? ui('MOL · ohne Metallkonfiguration nicht möglich', 'MOL · not possible with a metal configuration')
                : 'MOL'}
            </option>
            <option value="sdf">{ui('SDF · Projektmoleküle', 'SDF · project molecules')}</option>
            <option value="smi" disabled={!store.graph}>
              SMILES
            </option>
            <option value="rxn" disabled={!store.reaction || !!store.graph}>
              {ui('RXN · aktuelles Schema', 'RXN · current scheme')}
            </option>
            <option value="cdxml">{ui('CDXML · Zeichnung', 'CDXML · drawing')}</option>
            <option value="cdx">{ui('CDX · Zeichnung', 'CDX · drawing')}</option>
            <option value="oct">{ui('OCT · Zeichnung', 'OCT · drawing')}</option>
            <option value="cml">CML · Chemical Markup Language</option>
            <option value="ct">{ui('CT · Connection Table', 'CT · connection table')}</option>
            <option value="tex">{ui('LaTeX · chemfig-Code', 'LaTeX · chemfig code')}</option>
            <option value="3mf">
              {ui('3MF · 3D-Druckmodell (Kugel-Stab)', '3MF · 3D print model (ball and stick)')}
            </option>
            <option value="generic">
              {ui('SDF · alle Strukturen einer allgemeinen Struktur', 'SDF · every structure of a generic structure')}
            </option>
          </select>
        </Field>
        <Action onClick={() => void run(exportText)} disabled={busy || job.busy}>
          {ui('Chemiedatei speichern …', 'Save chemical file…')}
        </Action>
      </div>
      <Busy job={job} />
      {metalConfiguration && (
        <p className="warning" role="note">
          {ui(
            'Diese Struktur legt die Anordnung am Metall fest (z. B. cis/trans).' +
              ' SMILES behält sie; OCT, CDXML und CDX behalten sie, solange die Zeichnung sie zeigt (quadratisch-planar als Kreuz). MOL, SDF und RXN können sie nicht übertragen.',
            'This structure fixes the arrangement at the metal (e.g. cis/trans).' +
              ' SMILES keeps it; OCT, CDXML and CDX keep it as long as the drawing shows it (square planar as a cross). MOL, SDF and RXN cannot carry it.',
          )}
        </p>
      )}
      <p className="hint">
        {ui(
          'Projektverlauf, Analysen und Molecule-Studio-spezifische Daten werden in der Projektdatei gespeichert.',
          'Project history, analyses and data specific to Molecule Studio are saved in the project file.',
        )}{' '}
        {ui(
          'CML, CT, LaTeX und 3MF enthalten die Auswahl oder die ganze Zeichnung.',
          'CML, CT, LaTeX and 3MF hold the selection or the whole drawing.',
        )}{' '}
        {ui(
          'CIF, mmCIF und Connection Tables öffnest du über Öffnen.',
          'Open CIF, mmCIF and connection tables with Open.',
        )}
      </p>
    </>
  );
}
