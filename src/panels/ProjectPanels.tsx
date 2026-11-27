// Project: history of saved versions and a new project.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { useEffect, useState } from 'react';
import { store, newDocument, migrate } from '../store';
import { Action, Field } from '../App';
import type { PanelProps } from './shared';

export function HistoryPanel(p: PanelProps) {
  const [items, setItems] = useState<any[]>([]),
    [comparison, setComparison] = useState<any>(null);
  const counts = (doc: any) => ({
    molecules: doc.projects.reduce((n: number, p: any) => n + p.molecules.length, 0),
    reactions: doc.projects.reduce((n: number, p: any) => n + p.reactions.length, 0),
    atoms: doc.projects.reduce(
      (n: number, p: any) => n + p.molecules.reduce((m: number, x: any) => m + x.graph.atoms.length, 0),
      0,
    ),
  });
  useEffect(() => {
    window.studio.history(store.state.token).then(setItems).catch(p.onError);
  }, []);
  return (
    <>
      <p>
        {ui(
          'Frühere Dateistände: jedes manuelle Speichern sowie beim automatischen Speichern höchstens alle 10 Minuten ein Stand. Ältere Stände werden auf einen pro Stunde bzw. Tag ausgedünnt. Vor der Übernahme wird der aktuelle Stand gespeichert.',
          'Earlier versions: every manual save, and at most one every 10 minutes from autosave. Older versions are thinned to one per hour or day. The current state is saved before a restore.',
        )}
      </p>
      {items.length ? (
        items.map(item => (
          <div className="history-row" key={item.id}>
            <span>
              {new Date(item.time).toLocaleString(ui('de-DE', 'en-GB'))}
              {item.manual ? ' · ' + ui('manuell gespeichert', 'saved manually') : ''}
            </span>
            <button
              onClick={async () => {
                try {
                  const previous = await window.studio.restoreHistory(store.state.token, item.id);
                  setComparison({ old: counts(previous), current: counts(store.state.document) });
                } catch (e) {
                  p.onError(e);
                }
              }}
            >
              {ui('Vergleichen', 'Compare')}
            </button>
            <button
              onClick={async () => {
                try {
                  if (store.state.dirty && !(await p.onSave())) return;
                  const doc = await window.studio.restoreHistory(store.state.token, item.id),
                    binding = { token: store.state.token, path: store.state.path };
                  store.load(migrate(doc), binding);
                  store.set({ dirty: true, saveState: 'Wiederhergestellter Stand – noch nicht gespeichert' });
                  p.onClose();
                } catch (e) {
                  p.onError(e);
                }
              }}
            >
              {ui('Wiederherstellen', 'Restore')}
            </button>
          </div>
        ))
      ) : (
        <p>{ui('Noch keine früheren Dateistände für dieses Projekt.', 'No earlier versions of this project.')}</p>
      )}
      {comparison && (
        <table>
          <thead>
            <tr>
              <th>{ui('Inhalt', 'Content')}</th>
              <th>{ui('Vorher', 'Previous')}</th>
              <th>{ui('Jetzt', 'Current')}</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['molecules', ui('Moleküle', 'Molecules')],
              ['reactions', 'Schemata'],
              ['atoms', ui('Bibliotheksatome', 'Library atoms')],
            ].map(([key, label]) => (
              <tr key={key}>
                <td>{label}</td>
                <td>{comparison.old[key]}</td>
                <td>{comparison.current[key]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export function NewProjectPanel(p: PanelProps) {
  const [name, setName] = useState(ui('Mein Chemieprojekt', 'My chemistry project')),
    [busy, setBusy] = useState(false);
  return (
    <div className="narrow-panel">
      <Field label={ui('Projektname', 'Project name')}>
        <input autoFocus value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <p>
        {ui(
          'Das Projekt beginnt unbenannt. Den Speicherort wählst du beim ersten Speichern (Strg+S); bis dahin sichert die Wiederherstellung deine Arbeit.',
          'The project starts untitled. You choose where to save it the first time you save (Ctrl+S); until then, recovery keeps your work safe.',
        )}
      </p>
      <Action
        primary
        disabled={busy || !name.trim()}
        onClick={async () => {
          setBusy(true);
          try {
            if (store.state.dirty) {
              const choice = await window.studio.unsavedDecision('new');
              if (choice === 2) return;
              if (choice === 0 && !(await p.onSave())) return;
            }
            // Untitled like a new Word document: no file yet, the save location is asked on the first save.
            store.load(newDocument(name.trim()));
            p.onClose();
          } catch (e) {
            p.onError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {ui('Projekt anlegen', 'Create project')}
      </Action>
    </div>
  );
}
