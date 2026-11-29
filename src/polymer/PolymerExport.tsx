// Export of a polymer (the header's “Exportieren” while a polymer is open): the picture of a view as SVG, PNG or PDF
// or for Word/PowerPoint, the sequence as FASTA or HELM – each says beforehand what the format does not keep – and a
// report of the key figures with how each was obtained, as text.
import React, { useMemo, useState } from 'react';
import { label as t } from '../app-language';
import { figureTransfer, COPY_MARGIN_PT } from '../figure-export';
import { viewSvg } from './svg';
import { viewsFor } from './PolymerEditor';
import { writeFasta, writeHelm, writeVienna } from './formats';
import { strandFacts, syntheticFacts } from './chemistry';
import { structureLabel, structuresOf, type Polymer, type PolymerView } from './model';
import { store } from '../store';

/** The key figures as plain text, each with its method and the notes, for a lab report. */
export function polymerReport(p: Polymer): string {
  const lines = [p.name, '='.repeat(Math.min(60, p.name.length)), ''];
  const facts = (rows: { label: string; value: string; method?: string }[]) =>
    rows.forEach(f => lines.push(`${f.label}: ${f.value}${f.method ? `  [${f.method}]` : ''}`));
  if (p.type === 'synthetic') {
    const f = syntheticFacts(p);
    if (f.symbolic) lines.push(f.symbolic, '');
    facts(f.facts);
    f.notes.forEach(n => lines.push('– ' + n.text));
    for (const m of p.synthetic?.measurements || [])
      lines.push(
        `${m.property}: ${m.value} ${m.unit} (${[m.method, m.conditions, m.source].filter(Boolean).join('; ')})`,
      );
  } else
    for (const s of p.strands) {
      const f = strandFacts(p, s);
      lines.push(`${s.name} (${f.length})`, s.codes.join(''), '');
      facts(f.facts);
      f.notes.forEach(n => lines.push('– ' + n.text));
      lines.push('');
    }
  lines.push(
    '',
    t(
      'Erstellt mit Molecule Studio (Polymer-Editor), lokal berechnet.',
      'Made with Molecule Studio (polymer editor), calculated locally.',
    ),
  );
  return lines.join('\n');
}

export function PolymerExport({
  polymer,
  onClose,
  onError,
  onNotice,
}: {
  polymer: Polymer;
  onClose: () => void;
  onError: (e: unknown) => void;
  onNotice: (s: string) => void;
}) {
  // The 3D view is a live model, not a figure: its picture comes from the 3D view itself.
  const views = viewsFor(polymer).filter(v => v.id !== '3d' && v.id !== 'analysis');
  const [view, setView] = useState<PolymerView>(views[0].id);
  const [busy, setBusy] = useState(false);
  const svg = useMemo(() => viewSvg(polymer, view), [polymer, view]);
  const fasta = useMemo(() => (polymer.type === 'synthetic' ? undefined : writeFasta(polymer)), [polymer]);
  const helm = useMemo(() => (polymer.type === 'synthetic' ? undefined : writeHelm(polymer)), [polymer]);
  const run = async (work: () => Promise<any>, done: string) => {
    setBusy(true);
    try {
      const r = await work();
      if (r) onNotice(done + (typeof r === 'string' ? ' ' + r : ''));
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  const figure = (format: string) =>
    run(
      () => window.studio.export({ ...figureTransfer(svg), format, dpi: 300, name: polymer.name }),
      t('Exportiert:', 'Exported:'),
    );
  const data = (extension: string, text: string) =>
    run(() => window.studio.writeChemical({ extension, text, name: polymer.name }), t('Gespeichert:', 'Saved:'));
  return (
    <div className="poly-export">
      <div className="panel-heading">
        <h2>{t('Polymer exportieren', 'Export polymer')}</h2>
        <button onClick={onClose}>{t('Schließen', 'Close')}</button>
      </div>
      <section>
        <h3>{t('Abbildung', 'Figure')}</h3>
        {views.length > 1 && (
          <div className="poly-tabs" role="tablist">
            {views.map(v => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                className={view === v.id ? 'active' : ''}
                onClick={() => setView(v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
        <div className="poly-picture poly-export-preview" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="button-row">
          <button disabled={busy} onClick={() => figure('svg')}>
            SVG
          </button>
          <button disabled={busy} onClick={() => figure('png')}>
            PNG (300 dpi)
          </button>
          <button disabled={busy} onClick={() => figure('pdf')}>
            PDF
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={() =>
              run(
                () => window.studio.clipboardWrite(figureTransfer(svg, COPY_MARGIN_PT)).then(() => true),
                t(
                  'Abbildung kopiert. In Word oder PowerPoint mit Strg+V einfügen.',
                  'Figure copied. Paste it into Word or PowerPoint with Ctrl+V.',
                ),
              )
            }
          >
            {t('Für Word/PowerPoint kopieren', 'Copy for Word/PowerPoint')}
          </button>
        </div>
      </section>
      {fasta && helm && (
        <section>
          <h3>{t('Sequenz als Datei', 'Sequence as a file')}</h3>
          <div className="poly-format">
            <button disabled={busy} onClick={() => data('fasta', fasta.text)}>
              FASTA
            </button>
            <span className={fasta.lost.length ? 'warning' : 'hint'}>
              {fasta.lost.length
                ? t('Geht verloren: ', 'Lost: ') + fasta.lost.join(', ')
                : t('Alles enthalten.', 'Everything kept.')}
            </span>
          </div>
          {polymer.strands.some(s => s.structure) && (
            <div className="poly-format">
              <button disabled={busy} onClick={() => data('dbn', writeVienna(polymer).text)}>
                {t('Punkt-Klammer', 'Dot-bracket')}
              </button>
              <span className="hint">
                {t(
                  'Sequenz mit Sekundärstruktur (Vienna-Format, .dbn)',
                  'Sequence with secondary structure (Vienna format, .dbn)',
                )}
              </span>
            </div>
          )}
          <div className="poly-format">
            <button disabled={busy} onClick={() => data('helm', helm.text)}>
              HELM
            </button>
            <span className={helm.lost.length ? 'warning' : 'hint'}>
              {helm.lost.length
                ? t('Geht verloren: ', 'Lost: ') + helm.lost.join(', ')
                : t(
                    'Alles enthalten (Ketten, Enden, Disulfidbrücken).',
                    'Everything kept (chains, ends, disulfide bridges).',
                  )}
            </span>
          </div>
        </section>
      )}
      {structuresOf(polymer).length > 0 && (
        <section>
          <h3>{t('3D-Strukturen', '3D structures')}</h3>
          <p className="hint">
            {t(
              'Jede Struktur als Datei im Format, in dem sie geladen wurde (PDB oder mmCIF), mit allen Atomen der Quelle.',
              'Each structure as a file in the format it was loaded in (PDB or mmCIF), with all atoms of the source.',
            )}
          </p>
          <div className="button-row">
            {structuresOf(polymer).map(c => (
              <button
                key={c.key}
                disabled={busy}
                onClick={() =>
                  run(
                    async () => {
                      const f = store.state.document.attachments?.[c.attachment];
                      if (!f)
                        throw Error(
                          t('Die Strukturdatei fehlt im Projekt.', 'The structure file is missing from the project.'),
                        );
                      const path = await window.studio.writeChemical({
                        extension: c.format === 'cif' ? 'cif' : 'pdb',
                        text: f.text,
                        name: polymer.name + ' – ' + structureLabel(c),
                      });
                      if (path)
                        store.replacePolymer(
                          {
                            ...polymer,
                            structures: structuresOf(polymer).map(x =>
                              x.key === c.key ? { ...x, exported: true } : x,
                            ),
                          },
                          'Struktur exportiert',
                        );
                      return path;
                    },
                    t('Gespeichert:', 'Saved:'),
                  )
                }
              >
                {structureLabel(c)} ({c.format === 'cif' ? 'mmCIF' : 'PDB'})
              </button>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3>{t('Bericht', 'Report')}</h3>
        <p className="hint">
          {t(
            'Kennzahlen mit Verfahren und Annahmen, als Text für das Protokoll.',
            'Key figures with methods and assumptions, as text for a lab report.',
          )}
        </p>
        <div className="button-row">
          <button
            disabled={busy}
            onClick={() =>
              run(
                () => window.studio.clipboardWrite({ text: polymerReport(polymer) }).then(() => true),
                t('Bericht kopiert.', 'Report copied.'),
              )
            }
          >
            {t('Bericht kopieren', 'Copy report')}
          </button>
          <button disabled={busy} onClick={() => data('txt', polymerReport(polymer))}>
            {t('Als Textdatei speichern', 'Save as text file')}
          </button>
        </div>
      </section>
    </div>
  );
}
