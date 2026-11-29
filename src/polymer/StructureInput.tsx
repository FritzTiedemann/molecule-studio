// The secondary structure of a chain, typed or pasted in dot-bracket notation (for RNA; a single DNA strand too): it is
// checked as it is typed, and what it describes is summed up – base pairs, stems, hairpin loops, G–U pairs – with the
// positions of pairs that are not Watson–Crick or G–U. The program does not predict a fold; it says so.
import { useEffect, useState } from 'react';
import { label as t } from '../app-language';
import { pairTable, summarize, summaryText } from './structure';
import type { Polymer, Strand } from './model';

export function StructureInput(p: {
  polymer: Polymer;
  strand: Strand;
  readonly?: boolean;
  commit: (next: Polymer, what: string) => void;
  onGoTo: (index: number) => void;
}) {
  const s = p.strand;
  const [text, setText] = useState(s.structure ?? '');
  useEffect(() => setText(s.structure ?? ''), [s.id, s.structure]);
  const clean = text.replace(/\s+/g, '');
  const table = clean ? pairTable(clean) : undefined;
  const lengthOk = clean.length === s.codes.length;
  // The length first: while typing it is the usual reason, and brackets are only checked on a structure that fits.
  const problem = !clean
    ? ''
    : !lengthOk
      ? t(
          `${clean.length} Zeichen, die Kette hat ${s.codes.length} Basen.`,
          `${clean.length} characters; the chain has ${s.codes.length} bases.`,
        )
      : table && 'problem' in table
        ? table.problem
        : '';
  const summary = table && 'pairs' in table && lengthOk ? summarize(s, table.pairs) : undefined;
  const save = () => {
    if (problem || clean === (s.structure ?? '')) return;
    p.commit(
      {
        ...p.polymer,
        strands: p.polymer.strands.map(x => {
          if (x.id !== s.id) return x;
          const { structure, ...rest } = x;
          return clean ? { ...rest, structure: clean } : rest;
        }),
      },
      clean ? 'Sekundärstruktur eintragen' : 'Sekundärstruktur entfernen',
    );
  };
  return (
    <section>
      <h3>{t('Sekundärstruktur', 'Secondary structure')}</h3>
      <textarea
        className="poly-structure-input"
        aria-label={t('Sekundärstruktur in Punkt-Klammer-Schreibweise', 'Secondary structure in dot-bracket notation')}
        rows={3}
        spellCheck={false}
        disabled={p.readonly}
        placeholder={t('z. B. ((((....)))) – ein Zeichen je Base', 'e.g. ((((....)))) – one character per base')}
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={save}
      />
      {problem ? (
        <p className="warning poly-note">{problem}</p>
      ) : summary ? (
        <>
          <p className="hint poly-note">{summaryText(summary)}</p>
          {summary.odd.length > 0 && (
            <p className="warning poly-note">
              {t('Kein Watson-Crick- oder G–U-Paar an Position ', 'No Watson–Crick or G–U pair at position ')}
              {summary.odd[0] + 1}
              {summary.odd.length > 1
                ? t(` (und ${summary.odd.length - 1} weitere)`, ` (and ${summary.odd.length - 1} more)`)
                : ''}
              .
              <button className="link-button" onClick={() => p.onGoTo(summary.odd[0])}>
                {t('Zur Stelle', 'Go there')}
              </button>
            </p>
          )}
        </>
      ) : null}
      <p className="hint">
        {t(
          'Eingetragen oder aus einer Datei (Vienna-Format) übernommen; das Programm sagt keine Faltung vorher.',
          'Entered or taken from a file (Vienna format); the program does not predict a fold.',
        )}
      </p>
    </section>
  );
}
