import { label } from './app-language';
import { changeLabel } from './change-labels';
import React, { useEffect, useRef, useState } from 'react';
import { Undo2, Redo2, ChevronDown } from 'lucide-react';
import { store } from './store';
const entryLabel = changeLabel;
export function UndoMenu({ onError }: { onError: (e: any) => void }) {
  const [open, setOpen] = useState(false),
    ref = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    key = store.historyKey;
  useEffect(() => {
    setOpen(false);
  }, [key]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const perform = (fn: () => void) => {
    try {
      fn();
      setOpen(false);
    } catch (e) {
      onError(e);
    }
  };
  const steps = [...store.past].reverse();
  return (
    <div
      className="undo-controls"
      ref={ref}
      onKeyDown={e => {
        if (open && e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className="undo-split">
        <button
          aria-label={label('Rückgängig', 'Undo')}
          title={
            steps.length
              ? label('Rückgängig', 'Undo') + ' · ' + entryLabel(steps[0].label)
              : label('Keine Bearbeitung rückgängig zu machen', 'Nothing to undo')
          }
          disabled={!steps.length}
          onClick={() => perform(() => store.undo())}
        >
          <Undo2 size={17} />
        </button>
        <button
          ref={trigger}
          aria-label={label('Bearbeitungsschritte anzeigen', 'Show edit history')}
          title={label('Bearbeitungsschritte dieser Zeichnung', 'Edit history for this drawing')}
          aria-expanded={open}
          disabled={!steps.length}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={13} />
        </button>
      </div>
      <button
        aria-label={label('Wiederholen', 'Redo')}
        title={
          store.future.length
            ? label('Wiederholen', 'Redo') + ' · ' + entryLabel(store.future.at(-1).label)
            : label('Keine Bearbeitung zu wiederholen', 'Nothing to redo')
        }
        disabled={!store.future.length}
        onClick={() => perform(() => store.redo())}
      >
        <Redo2 size={17} />
      </button>
      {open && (
        <div className="undo-popover">
          <b>
            {store.state.kind === 'schema'
              ? label('Schritte dieses Schemas', 'Scheme history')
              : store.state.kind === 'polymer'
                ? label('Schritte dieses Polymers', 'Polymer history')
                : label('Schritte dieses Moleküls', 'Molecule history')}
          </b>
          <small>
            {label(
              'Eintrag wählen, um bis zu diesem Schritt zurückzugehen.',
              'Choose an entry to undo through that step.',
            )}
          </small>
          <div>
            {steps.map((step, i) => (
              <button key={step.id} onClick={() => perform(() => store.undo(step.id))}>
                <span>{entryLabel(step.label)}</span>
                <small>
                  {i + 1} {i ? label('Schritte', 'steps') : label('Schritt', 'step')}
                </small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
