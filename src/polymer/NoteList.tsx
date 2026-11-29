// Notes of the polymer editor's analysis: what a value assumes or why one is missing. A note about a position offers
// to go there.
import { label as t } from '../app-language';
import type { Note } from './chemistry';

export function NoteList({ notes, onGoTo }: { notes: Note[]; onGoTo?: (n: Note) => void }) {
  return (
    <>
      {notes.map((n, i) => (
        <p key={i} className={n.level === 'warning' ? 'warning poly-note' : 'hint poly-note'}>
          {n.text}
          {n.position && onGoTo && (
            <button className="link-button" onClick={() => onGoTo(n)}>
              {t('Zur Stelle', 'Go there')}
            </button>
          )}
        </p>
      ))}
    </>
  );
}
