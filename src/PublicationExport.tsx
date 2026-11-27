// Export panel: one figure (or an A4 page of several drawings) as SVG, PNG, PDF, EMF or JPEG, or copied for
// Word/PowerPoint. The panel composes an SVG; src/figure-export.ts flattens it so every program shows it alike.
import { label as ui } from './app-language';
import React, { useState, useEffect } from 'react';
import { store } from './store';
import { Action, Field } from './App';
import { Copy, Download } from 'lucide-react';
import type { PanelProps } from './ToolPanels';
import { collectAtomNotes } from './OctetSurface';
import { drawingText, openOctet, patchDrawing } from './octet-document';
import { studioToOctet } from './octet-exchange';
import { figureTransfer } from './figure-export';
import type { Molecule, Reaction } from './types';
import './export.css';

type Picture = { xml: SVGSVGElement; w: number; h: number; name: string };
type Format = 'svg' | 'png' | 'pdf' | 'emf' | 'jpg' | 'bmp';

const POINT_MM = 25.4 / 72;
const CAPTION_SIZE = 3.2,
  CAPTION_LINE = 3.8;
/** Millimetres with one decimal in the interface language (85,0 in German). */
const mm = (value: number) =>
  new Intl.NumberFormat(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

const FORMATS: { id: Format; de: string; en: string; hintDe: string; hintEn: string }[] = [
  {
    id: 'svg',
    de: 'SVG · Vektorgrafik (Standard)',
    en: 'SVG · vector graphic (default)',
    hintDe:
      'Scharf in jeder Größe. Word und PowerPoint (Microsoft 365, 2019 und neuer): Einfügen → Bilder → Dieses Gerät.',
    hintEn: 'Sharp at any size. Word and PowerPoint (Microsoft 365, 2019 and later): Insert → Pictures → This device.',
  },
  {
    id: 'png',
    de: 'PNG · Bild',
    en: 'PNG · image',
    hintDe: 'Pixelbild mit der gewählten Auflösung; behält beim Einfügen seine Größe in mm.',
    hintEn: 'Bitmap at the chosen resolution; keeps its size in mm when inserted.',
  },
  {
    id: 'pdf',
    de: 'PDF · Vektorgrafik zum Drucken',
    en: 'PDF · vector graphic for print',
    hintDe: 'Seite in Abbildungsgröße, für Druck, LaTeX und Weitergabe.',
    hintEn: 'Page the size of the figure, for print, LaTeX and sharing.',
  },
  {
    id: 'emf',
    de: 'EMF · Vektorgrafik für ältere Office-Versionen',
    en: 'EMF · vector graphic for older Office versions',
    hintDe: 'Für Office 2016 und älter sowie LibreOffice.',
    hintEn: 'For Office 2016 and older, and LibreOffice.',
  },
  {
    id: 'jpg',
    de: 'JPEG · Bild ohne Transparenz',
    en: 'JPEG · image without transparency',
    hintDe: 'Für Webseiten und E-Mails.',
    hintEn: 'For web pages and e-mail.',
  },
  {
    id: 'bmp',
    de: 'BMP · Windows-Bitmap',
    en: 'BMP · Windows bitmap',
    hintDe: 'Unkomprimiertes Pixelbild auf Weiß, für ältere Programme.',
    hintEn: 'Uncompressed bitmap on white, for older programs.',
  },
];

// One-click settings for common destinations: format, width in mm, drawing size, resolution, background.
const PRESETS: {
  id: string;
  de: string;
  en: string;
  format: Format;
  width: number;
  size: number;
  dpi: number;
  transparent: boolean;
}[] = [
  {
    id: 'word',
    de: 'Word-Bericht (SVG, 85 mm)',
    en: 'Word report (SVG, 85 mm)',
    format: 'svg',
    width: 85,
    size: 7,
    dpi: 600,
    transparent: true,
  },
  {
    id: 'journal',
    de: 'Fachzeitschrift, eine Spalte (PDF, 85 mm)',
    en: 'Journal, single column (PDF, 85 mm)',
    format: 'pdf',
    width: 85,
    size: 7,
    dpi: 600,
    transparent: true,
  },
  {
    id: 'journal2',
    de: 'Fachzeitschrift, zwei Spalten (PDF, 170 mm)',
    en: 'Journal, two columns (PDF, 170 mm)',
    format: 'pdf',
    width: 170,
    size: 7,
    dpi: 600,
    transparent: true,
  },
  {
    id: 'slides',
    de: 'PowerPoint-Folie (SVG, 240 mm)',
    en: 'PowerPoint slide (SVG, 240 mm)',
    format: 'svg',
    width: 240,
    size: 10,
    dpi: 600,
    transparent: true,
  },
  {
    id: 'teaching',
    de: 'Lehrfolie, große Darstellung (PNG, 240 mm)',
    en: 'Teaching slide, large (PNG, 240 mm)',
    format: 'png',
    width: 240,
    size: 14,
    dpi: 600,
    transparent: false,
  },
  {
    id: 'poster',
    de: 'Poster (PDF, 240 mm, sehr groß)',
    en: 'Poster (PDF, 240 mm, extra large)',
    format: 'pdf',
    width: 240,
    size: 14,
    dpi: 600,
    transparent: false,
  },
  {
    id: 'web',
    de: 'Webseite / E-Mail (JPEG, 150 dpi)',
    en: 'Web page / e-mail (JPEG, 150 dpi)',
    format: 'jpg',
    width: 170,
    size: 10,
    dpi: 150,
    transparent: false,
  },
];

function pictureOf(svg: string | undefined, name: string): Picture {
  const xml = new DOMParser().parseFromString(svg ?? '', 'image/svg+xml').documentElement as unknown as SVGSVGElement;
  const [, , w, h] = (xml.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
  if (xml.localName !== 'svg' || !(w > 0 && h > 0))
    throw Error(ui('Keine Zeichnung zum Exportieren: ', 'No drawing to export: ') + name);
  return { xml, w, h, name };
}

function wrapCaption(text: string, width: number) {
  if (!text) return [];
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return [text];
  ctx.font = CAPTION_SIZE + 'px Arial';
  const lines: string[] = [];
  let line = '';
  for (const c of Array.from(text)) {
    if (line && ctx.measureText(line + c).width > width) {
      lines.push(line.trim());
      line = c.trimStart();
    } else line += c;
  }
  if (line) lines.push(line.trim());
  return lines;
}

const pageSVG = (body: string, w: number, h: number, transparent: boolean) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  w +
  'mm" height="' +
  h +
  'mm" viewBox="0 0 ' +
  w +
  ' ' +
  h +
  '">' +
  (transparent ? '' : '<rect width="' + w + '" height="' + h + '" fill="white"/>') +
  body +
  '</svg>';

/** A picture placed on the page; each copy gets its own IDs so markers and gradients stay apart. */
function placedPicture(picture: Picture, index: number, x: number, y: number, scale: number) {
  const image = picture.xml.cloneNode(true) as SVGSVGElement;
  image.setAttribute('x', String(x));
  image.setAttribute('y', String(y));
  image.setAttribute('width', String(picture.w * scale));
  image.setAttribute('height', String(picture.h * scale));
  const ids = new Map<string, string>();
  for (const node of Array.from(image.querySelectorAll('[id]'))) {
    const id = node.id;
    node.id = 'picture-' + index + '-' + id;
    ids.set(id, node.id);
  }
  for (const node of Array.from(image.querySelectorAll('*')))
    for (const attr of Array.from(node.attributes)) {
      const value = attr.value.replace(/url\(#([^)]+)\)/g, (all, id) =>
        ids.has(id) ? 'url(#' + ids.get(id) + ')' : all,
      );
      if (value !== attr.value) node.setAttribute(attr.name, value);
      else if (attr.localName === 'href' && value.startsWith('#') && ids.has(value.slice(1)))
        node.setAttributeNS(attr.namespaceURI, attr.name, '#' + ids.get(value.slice(1)));
    }
  return new XMLSerializer().serializeToString(image);
}

export function PublicationExport(p: PanelProps) {
  const [format, setFormat] = useState<Format>('svg'),
    [width, setWidth] = useState(85),
    [height, setHeight] = useState(60),
    [auto, setAuto] = useState(true);
  const [dpi, setDpi] = useState(600),
    [transparent, setTransparent] = useState(true),
    [busy, setBusy] = useState(false);
  const [page, setPage] = useState(false),
    [columns, setColumns] = useState(2),
    [numbers, setNumbers] = useState(true),
    [selected, setSelected] = useState<string[]>([]);
  const [caption, setCaption] = useState(''),
    [markings, setMarkings] = useState(false),
    [drawingSize, setDrawingSize] = useState(7);
  const [pictures, setPictures] = useState<Picture[]>([]),
    [captureError, setCaptureError] = useState(''),
    [capturedKey, setCapturedKey] = useState('');
  const state = store.state,
    settings = state.document.settings,
    current = store.reaction ?? store.molecule;
  const candidates = [...store.project.molecules, ...store.project.reactions];
  const chosen = page ? candidates.filter(x => selected.includes(x.id)) : current ? [current] : [];
  const captureKey = JSON.stringify([state.revision, chosen.map(x => x.id), markings]);

  // Pictures of the chosen drawings, taken from the editor once the panel has rendered.
  useEffect(() => {
    const request = requestAnimationFrame(() => {
      try {
        const editor = p.octet?.current;
        if (!editor) throw Error(ui('Der Zeichnungseditor ist nicht verfügbar.', 'The drawing editor is unavailable.'));
        const capture = (item: Molecule | Reaction) => {
          const scene = Array.isArray((item as Reaction).objects) ? (item as Reaction) : undefined,
            source = scene ?? (item as Molecule).graph;
          if (item.id === state.documentId && !markings) return pictureOf(editor.picture(), item.name);
          const opened = openOctet(source, item.octetDrawing, settings);
          if (opened.notes?.length || 'readIssue' in opened)
            throw Error(ui('Zeichnung konnte nicht gelesen werden: ', 'Could not read drawing: ') + item.name);
          const prepared =
            scene && markings
              ? (window as any).StudioMechanismHighlights.decorate({ ...scene, showMechanismHighlights: true })
              : source;
          const decorated =
            prepared === source
              ? undefined
              : patchDrawing(opened.mol, opened.identity, opened.projected, studioToOctet(prepared, settings));
          const identity = decorated?.identity ?? opened.identity;
          return pictureOf(
            editor.picture(false, {
              mol: decorated?.mol ?? opened.mol,
              showMaps: scene?.showAtomMaps !== false,
              ...collectAtomNotes(prepared, identity.atoms),
            }),
            item.name,
          );
        };
        setPictures(chosen.length <= 12 ? chosen.map(capture) : []);
        setCaptureError('');
      } catch (e) {
        setPictures([]);
        setCaptureError(e instanceof Error ? e.message : String(e));
      }
      setCapturedKey(captureKey);
    });
    return () => cancelAnimationFrame(request);
  }, [p.octet, captureKey]);

  const ready = capturedKey === captureKey && pictures.length > 0;
  const widthMM = page ? 210 : width,
    margin = page ? 12 : 2,
    gap = page ? 6 : 0,
    cols = page ? columns : 1;
  const cellWidth = (widthMM - 2 * margin - gap * (cols - 1)) / cols;
  const captions = pictures.map((picture, i) =>
    wrapCaption(page ? (numbers ? String(i + 1) + '. ' : '') + picture.name : caption, cellWidth - 4),
  );
  const nominal = (drawingSize / 7) * POINT_MM,
    scaleToWidth = Math.min(nominal, ...pictures.map(x => cellWidth / x.w));
  const captionHeight = (lines: string[]) => (lines.length ? lines.length * CAPTION_LINE + 4 : 0);
  const heightMM = page
    ? 297
    : auto
      ? Math.max(
          20,
          Math.min(400, (pictures[0]?.h ?? 40) * scaleToWidth + 2 * margin + captionHeight(captions[0] ?? [])),
        )
      : height;
  const pixelsAt = (resolution: number) => (Math.max(widthMM, heightMM) / 25.4) * resolution;

  const composeSVG = () => {
    const rows = Math.ceil(pictures.length / cols);
    const heights = Array.from({ length: rows }, (_, row) =>
      Math.max(...pictures.slice(row * cols, (row + 1) * cols).map(x => x.h)),
    );
    const labels = Array.from({ length: rows }, (_, row) =>
      Math.max(...captions.slice(row * cols, (row + 1) * cols).map(captionHeight)),
    );
    const free = heightMM - 2 * margin - Math.max(0, rows - 1) * gap - labels.reduce((a, b) => a + b, 0);
    const scale = Math.max(
      0.0001,
      Math.min(
        scaleToWidth,
        free /
          Math.max(
            1,
            heights.reduce((a, b) => a + b, 0),
          ),
      ),
    );
    let body = '';
    pictures.forEach((picture, i) => {
      const row = Math.floor(i / cols),
        x = margin + (i % cols) * (cellWidth + gap);
      const y = margin + row * gap + heights.slice(0, row).reduce((sum, h, j) => sum + h * scale + labels[j], 0);
      body += placedPicture(picture, i, x + (cellWidth - picture.w * scale) / 2, y, scale);
      captions[i].forEach((line, j) => {
        body +=
          '<text x="' +
          (x + cellWidth / 2) +
          '" y="' +
          (y + heights[row] * scale + 4 + j * CAPTION_LINE) +
          '" text-anchor="middle" font-family="Arial" font-size="' +
          CAPTION_SIZE +
          '">' +
          esc(line) +
          '</text>';
      });
    });
    return pageSVG(body, widthMM, heightMM, transparent);
  };
  const svg = ready ? composeSVG() : pageSVG('', widthMM, heightMM, transparent);
  /** For the clipboard: the drawing alone at its true size, without the page margin. */
  const tightSVG = () => {
    const picture = pictures[0],
      w = picture.w * nominal,
      h = picture.h * nominal;
    return pageSVG(placedPicture(picture, 0, 0, 0, nominal), w, h, true);
  };
  const drawing = () => {
    const octet = !page && current ? drawingText(current, settings) : '';
    return octet ? { name: current!.name, octet } : undefined;
  };

  const exportFile = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const result = await window.studio.export({
        ...figureTransfer(svg),
        format,
        dpi,
        transparent: transparent && format !== 'jpg' && format !== 'bmp',
        name: current?.name,
        drawing: drawing(),
      });
      if (result) p.onNotice(ui('Exportiert: ', 'Exported: ') + result);
    } catch (e) {
      p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  const copyFigure = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const single = !page && !caption;
      const content = drawing();
      await window.studio.clipboardWrite({
        ...figureTransfer(single ? tightSVG() : svg),
        drawing: content,
        custom: content ? { kind: 'octet', octet: content.octet } : undefined,
      });
      p.onNotice(
        ui(
          'Abbildung kopiert. In Word oder PowerPoint mit Strg+V einfügen.',
          'Figure copied. Paste it into Word or PowerPoint with Ctrl+V.',
        ),
      );
    } catch (e) {
      p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  const applyPreset = (id: string) => {
    const preset = PRESETS.find(x => x.id === id);
    if (!preset) return;
    setFormat(preset.format);
    setWidth(preset.width);
    setAuto(true);
    setDrawingSize(preset.size);
    setDpi(preset.dpi);
    setTransparent(preset.transparent);
    setPage(false);
  };
  const formatInfo = FORMATS.find(x => x.id === format)!;
  const bitmap = format === 'png' || format === 'jpg' || format === 'bmp';

  return (
    <div className="publication-export v55">
      <div className="export-preview">
        <div
          className="publication-paper"
          dangerouslySetInnerHTML={{
            __html: svg.replace(
              '>',
              '><rect width="' +
                widthMM +
                '" height="' +
                heightMM +
                '" fill="white" stroke="#bac8d0" stroke-width=".25"/>',
            ),
          }}
        />
        {captureError && <p className="warning">{captureError}</p>}
        <small>
          {ui('Ausgabe', 'Output')} {mm(widthMM)} × {mm(heightMM)} mm
          {bitmap
            ? ' · ' + Math.round((widthMM / 25.4) * dpi) + ' × ' + Math.round((heightMM / 25.4) * dpi) + ' px'
            : ''}
        </small>
      </div>
      <div className="option-column">
        <section className="export-copy">
          <Action icon={Copy} primary disabled={busy || !ready} onClick={copyFigure}>
            {ui('Für Word und PowerPoint kopieren', 'Copy for Word and PowerPoint')}
          </Action>
          <p className="hint">
            {ui(
              'Fügt sich mit Strg+V als scharfe Vektorgrafik in Originalgröße ein. Im Editor genügt Strg+C. Kopierst du die Abbildung später aus Word zurück, öffnet Strg+V in Molecule Studio die Struktur wieder zum Bearbeiten.',
              'Pastes with Ctrl+V as a sharp vector graphic at its true size. In the editor, Ctrl+C does the same. Copy the figure back from Word and Ctrl+V in Molecule Studio opens the structure for editing again.',
            )}
          </p>
        </section>
        <Field label={ui('Vorlage', 'Preset')}>
          <select value="" onChange={e => applyPreset(e.target.value)}>
            <option value="">{ui('Vorlage wählen …', 'Choose a preset…')}</option>
            {PRESETS.map(x => (
              <option key={x.id} value={x.id}>
                {ui(x.de, x.en)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={ui('Format', 'Format')}>
          <select value={format} onChange={e => setFormat(e.target.value as Format)}>
            {FORMATS.map(x => (
              <option key={x.id} value={x.id}>
                {ui(x.de, x.en)}
              </option>
            ))}
          </select>
        </Field>
        <p className="hint">{ui(formatInfo.hintDe, formatInfo.hintEn)}</p>
        {bitmap && (
          <Field label={ui('Auflösung', 'Resolution')}>
            <select value={dpi} onChange={e => setDpi(Number(e.target.value))}>
              <option value={150}>{ui('150 dpi · Bildschirm, E-Mail', '150 dpi · screen, e-mail')}</option>
              <option value={300}>{ui('300 dpi · Druck', '300 dpi · print')}</option>
              <option value={600}>
                {ui('600 dpi · Standard, ohne sichtbare Treppenstufen', '600 dpi · default, no visible jagged edges')}
              </option>
              <option value={1200} disabled={pixelsAt(1200) > 8000}>
                {ui('1200 dpi · Poster, starke Vergrößerung', '1200 dpi · poster, strong enlargement')}
              </option>
            </select>
          </Field>
        )}
        {bitmap && pixelsAt(dpi) > 8000 && (
          <p className="hint">
            {ui(
              'Sehr große Abbildung: die Auflösung wird auf 8000 Pixel Kantenlänge begrenzt.',
              'Very large figure: the resolution is limited to 8000 pixels per side.',
            )}
          </p>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={page}
            onChange={e => {
              setPage(e.target.checked);
              if (!selected.length) setSelected([store.state.documentId]);
            }}
          />
          {ui('Mehrere Zeichnungen auf einer A4-Seite', 'Several drawings on an A4 page')}
        </label>
        {page ? (
          <>
            <Field label={ui('Spalten', 'Columns')}>
              <select value={columns} onChange={e => setColumns(Number(e.target.value))}>
                <option value={1}>{ui('Eine Spalte', 'One column')}</option>
                <option value={2}>{ui('Zwei Spalten', 'Two columns')}</option>
              </select>
            </Field>
            <div className="export-picks">
              {candidates.map(c => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    onChange={e =>
                      setSelected(e.target.checked ? [...selected, c.id] : selected.filter(id => id !== c.id))
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={numbers} onChange={e => setNumbers(e.target.checked)} />
              {ui('Zeichnungen nummerieren', 'Number drawings')}
            </label>
          </>
        ) : (
          <>
            <Field label={ui('Breite', 'Width')}>
              <select
                value={[85, 170, 240].includes(width) ? width : 'custom'}
                onChange={e => {
                  if (e.target.value !== 'custom') setWidth(Number(e.target.value));
                  else if ([85, 170, 240].includes(width)) setWidth(100);
                }}
              >
                <option value={85}>{ui('85 mm · eine Spalte', '85 mm · single column')}</option>
                <option value={170}>{ui('170 mm · ganze Seitenbreite', '170 mm · full page width')}</option>
                <option value={240}>{ui('240 mm · Präsentation', '240 mm · presentation')}</option>
                <option value="custom">{ui('Eigene Breite', 'Custom width')}</option>
              </select>
            </Field>
            {![85, 170, 240].includes(width) && (
              <Field label={ui('Breite in mm', 'Width in mm')}>
                <input
                  type="number"
                  min={20}
                  max={400}
                  value={width}
                  onChange={e => setWidth(Math.max(20, Math.min(400, Number(e.target.value) || 20)))}
                />
              </Field>
            )}
            <label className="check">
              <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} />
              {ui('Höhe an die Zeichnung anpassen', 'Fit height to drawing')}
            </label>
            {!auto && (
              <Field label={ui('Höhe in mm', 'Height in mm')}>
                <input
                  type="number"
                  min={20}
                  max={400}
                  value={height}
                  onChange={e => setHeight(Math.max(20, Math.min(400, Number(e.target.value) || 20)))}
                />
              </Field>
            )}
            <Field label={ui('Beschriftung (optional)', 'Caption (optional)')}>
              <input value={caption} maxLength={200} onChange={e => setCaption(e.target.value)} />
            </Field>
          </>
        )}
        <Field label={ui('Darstellungsgröße', 'Drawing size')}>
          <select value={drawingSize} onChange={e => setDrawingSize(Number(e.target.value))}>
            <option value={7}>{ui('Normal · Bericht, Publikation', 'Normal · report, publication')}</option>
            <option value={10}>{ui('Groß · Präsentation', 'Large · presentation')}</option>
            <option value={14}>{ui('Sehr groß · Lehrabbildung', 'Extra large · teaching figure')}</option>
          </select>
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={transparent && format !== 'jpg' && format !== 'bmp'}
            disabled={format === 'jpg' || format === 'bmp'}
            onChange={e => setTransparent(e.target.checked)}
          />
          {ui('Transparenter Hintergrund', 'Transparent background')}
        </label>
        <label className="check">
          <input type="checkbox" checked={markings} onChange={e => setMarkings(e.target.checked)} />
          {ui('Mechanismusmarkierungen zeigen', 'Show mechanism highlights')}
        </label>
        <Action icon={Download} disabled={busy || !ready} onClick={exportFile}>
          {ui('Als Datei exportieren …', 'Export as file…')}
        </Action>
        {chosen.length > 12 && (
          <p className="warning">
            {ui('Bis zu zwölf Zeichnungen pro Seite auswählen.', 'Select up to twelve drawings per page.')}
          </p>
        )}
        <p className="hint">
          {ui(
            'Schrift- und Linienstärken bleiben bei allen Zeichnungen gleich; bei Platzmangel werden alle gemeinsam verkleinert. SVG, PNG und EMF enthalten die Struktur: Öffnen in Molecule Studio macht sie wieder bearbeitbar.',
            'Font and line sizes stay the same for all drawings; if space runs short, all shrink together. SVG, PNG and EMF contain the structure: opening them in Molecule Studio makes it editable again.',
          )}
        </p>
      </div>
    </div>
  );
}
