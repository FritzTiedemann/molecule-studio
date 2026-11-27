import { label as ui } from './app-language';
import React from 'react';
import { useAssistantStatus, assistantPhase } from './AISettings';
import { useJob, Busy } from './ToolPanels';
import type { PanelProps } from './ToolPanels';
import { Action } from './App';
import { clone } from './core';
import { store } from './store';

export function StructureReview(p: PanelProps & { valid: boolean }) {
  const status = useAssistantStatus(p.onError),
    job = useJob(p.onError, false, undefined, 'structure-review');
  return (
    <section className="structure-review result-card">
      <h2>{ui('KI-Zweitmeinung zur Struktur', 'AI second opinion on structure')}</h2>
      <p>
        {ui(
          'Zusätzliche Hinweise zu Protonierung, Gegenionen und offenen Stereoangaben. Die lokale Prüfung und berechnete Werte werden dadurch nicht ersetzt oder geändert.',
          'Review protonation, counterions and unspecified stereochemistry alongside the local checks.',
        )}
      </p>
      {!status?.enabled ? (
        <>
          <p className="hint">
            {ui(
              'Der optionale Assistent ist ausgeschaltet. Es wird keine Modellanfrage gestartet.',
              'The optional AI assistant is off.',
            )}
          </p>
          <Action onClick={() => p.onNavigate('settings', { returnPanel: 'validation' })}>
            {ui('Assistenten einrichten', 'Set up assistant')}
          </Action>
        </>
      ) : (
        <>
          <Action
            disabled={job.busy || !p.valid}
            onClick={() => job.run('assistantRun', { task: 'structure-review', graph: clone(store.graph) })}
          >
            {ui('KI-Zweitmeinung anfordern', 'Request AI second opinion')}
          </Action>
          {!p.valid && (
            <p className="hint">
              {ui(
                'Zuerst formale Strukturfehler beheben oder erneut lokal prüfen.',
                'Fix formal structure errors or run the local check again.',
              )}
            </p>
          )}
          <Busy job={job} label={assistantPhase(status)} />
        </>
      )}
      {job.result && (
        <div className="ai-review-result">
          <span className="tag">{ui('KI-Hinweise · keine experimentelle Bestätigung', 'AI observations')}</span>
          <p>{job.result.summary}</p>
          {job.result.observations.map((o: any, i: number) => (
            <article key={i}>
              <p>{o.text}</p>
              {o.atoms.length > 0 && (
                <button
                  onClick={() => {
                    store.set({ selection: { atoms: o.atoms, bonds: [], objects: [] } });
                    window.dispatchEvent(new Event('studio-analysis-show'));
                  }}
                >
                  {ui('Betroffene Atome zeigen', 'Show affected atoms')}
                </button>
              )}
            </article>
          ))}
          {job.result.questions.map((q: string, i: number) => (
            <p className="hint" key={i}>
              {q}
            </p>
          ))}
          <details>
            <summary>{ui('Verwendeter Fachkontext', 'References used')}</summary>
            {job.result.sources.map((s: any) => (
              <p key={s.id}>
                {s.title}
                <br />
                <small className="selectable-name">{s.url}</small>
              </p>
            ))}
          </details>
        </div>
      )}
    </section>
  );
}
