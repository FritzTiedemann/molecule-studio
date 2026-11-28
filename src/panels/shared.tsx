// What every tool panel uses: its props, background jobs with progress (useJob, Busy) and a structure card.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { type RegisterEditorPane } from '../EditorPane';
import type { DrawingProblem } from '../octet-editor';
import { StructureThumb } from '@studio/octet-editor';
import { studioToOctet } from '../octet-exchange';
import { getAnalysis, queueAnalysis, clearAnalyses } from '../analysis-results';
import { tasks, backgroundActions, sourceContext, sourceMatches, cancelTask } from '../tasks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { store } from '../store';
import { clone, ChemDraw, uid } from '../core';
import { LoaderCircle } from 'lucide-react';
import type { Graph } from '../types';

export type PanelProps = {
  assistantEnabled?: boolean;
  setOctetPane?: RegisterEditorPane;
  drawingProblems?: DrawingProblem[];
  octet?: React.RefObject<import('../octet-editor').OctetActions | null>;
  kind: string;
  data: any;
  bootstrap: any;
  validation: any;
  onClose: () => void;
  onError: (e: any) => void;
  onNotice: (message: string) => void;
  onInsert: (item: any) => void;
  onTemplate: (g: Graph) => void;
  onNavigate: (name: string, data?: any) => void;
  onSave: (as?: boolean, quiet?: boolean) => Promise<any>;
};

export function useJob(onError: (e: any) => void, background = false, fixedSource?: any, persistKey?: string) {
  const currentSource = sourceContext();
  const savedSource = useRef(fixedSource?.current || fixedSource || sourceContext());
  const [busy, setBusy] = useState(false),
    [result, setRawResult] = useState<any>(() => (persistKey ? getAnalysis(savedSource.current, persistKey) : null)),
    active = useRef(true),
    request = useRef('');
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (request.current && !background) window.studio.cancelJob(request.current).catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (fixedSource || savedSource.current.stamp === currentSource.stamp) return;
    if (request.current && !background) {
      window.studio.cancelJob(request.current).catch(() => {});
      request.current = '';
      setBusy(false);
    }
    savedSource.current = currentSource;
    setRawResult(persistKey ? getAnalysis(currentSource, persistKey) : null);
  }, [currentSource.stamp]);
  const setResult = (value: any) => {
    setRawResult(value);
    if (persistKey) {
      if (value == null) clearAnalyses(savedSource.current, [persistKey]);
      else queueAnalysis(savedSource.current, persistKey, value);
    }
  };
  const run = async (action: string, payload: any = {}, reportError: (e: any) => void = onError) => {
    if (request.current) {
      cancelTask(request.current);
      window.studio.cancelJob(request.current).catch(() => {});
    }
    const id = uid(),
      source = fixedSource?.current || fixedSource || sourceContext();
    request.current = id;
    if (active.current) {
      setBusy(true);
      setRawResult(null);
    }
    try {
      const queued =
        background && backgroundActions.has(action)
          ? tasks.submit(action, { requestId: id, ...payload }, source, action)
          : null;
      const value = await (queued
        ? queued.promise
        : action === 'assistantRun'
          ? window.studio.aiRun({ requestId: id, ...payload })
          : window.studio.chem({ action, requestId: id, ...payload }));
      if (request.current !== id || (!active.current && !background)) return null;
      if (!sourceMatches(source))
        throw Error(
          ui(
            'Die Quelle wurde inzwischen verändert. Bitte die Berechnung erneut starten.',
            'The source has changed in the meantime. Please start the calculation again.',
          ),
        );
      if (persistKey)
        queueAnalysis(source, persistKey, value, {
          request: Object.fromEntries(
            Object.entries(payload).filter(([key]) =>
              [
                'mode',
                'stereo',
                'kind',
                'text',
                'online',
                'atom',
                'bond',
                'top',
                'bottom',
                'geometry',
                'ringFlip',
                'torsionDegrees',
                'reverse',
                'frontReference',
                'backReference',
              ].includes(key),
            ),
          ),
        });
      if (active.current) setRawResult(value);
      return value;
    } catch (e) {
      if (active.current && request.current === id) reportError(e);
      return null;
    } finally {
      if (request.current === id) {
        request.current = '';
        if (active.current) setBusy(false);
      }
    }
  };
  const cancel = () => {
    if (request.current) {
      cancelTask(request.current);
      window.studio.cancelJob(request.current).catch(() => {});
    }
    request.current = '';
    if (active.current) setBusy(false);
  };
  return { busy, result, run, cancel, setResult };
}

export function Busy({
  job,
  label = ui('Wird lokal berechnet …', 'Calculating locally…'),
}: {
  job: ReturnType<typeof useJob>;
  label?: string;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!job.busy) {
      setElapsed(0);
      return;
    }
    const start = Date.now(),
      timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [job.busy]);
  return job.busy ? (
    <div className="job-status" role="status">
      <LoaderCircle className="spin" size={18} />
      {label}
      {elapsed > 0 && (
        <span className="job-elapsed">
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
        </span>
      )}
      <button onClick={job.cancel}>{ui('Abbrechen', 'Cancel')}</button>
      {/* Audit F13: a long calculation says what it uses and that it can be stopped. */}
      {elapsed >= 15 && (
        <small className="job-elapsed-note">
          {ui(
            'Rechnet lokal auf diesem Rechner (Prozessor und Arbeitsspeicher); große Strukturen brauchen länger. „Abbrechen“ beendet die Rechnung sofort.',
            'Calculating locally on this computer (processor and memory); large structures take longer. “Cancel” stops the calculation at once.',
          )}
        </small>
      )}
    </div>
  ) : null;
}

export function StructureCard({
  item,
  onClick,
  label = ui('Übernehmen', 'Apply'),
  draggable = false,
}: {
  item: any;
  onClick: () => void;
  label?: string;
  draggable?: boolean;
}) {
  const settings = store.state.document.settings;
  const mol = useMemo(() => studioToOctet(item.graph, settings).mol, [item.graph, settings]);
  return (
    <article
      className="structure-card"
      draggable={draggable}
      onDragStart={e => {
        if (draggable) {
          (window as any).__dragTemplate = item.graph;
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData('application/x-molstudio-template', JSON.stringify(item.graph));
        }
      }}
    >
      <div className="structure-preview">
        <StructureThumb id={item.id || item.graph.atoms[0]?.id || 'preview'} mol={mol} px={150} documentStyle />
      </div>
      <b>{item.name || item.label || item.formula || ui('Struktur', 'Structure')}</b>
      <small>
        {ChemDraw.formulaLabel(item.formula || '')}
        {item.source ? ' · ' + item.source : ''}
      </small>
      <button onClick={onClick}>{label}</button>
    </article>
  );
}

export const sceneItems = () => clone(store.reaction?.objects.filter(o => o.kind === 'molecule') || []);
