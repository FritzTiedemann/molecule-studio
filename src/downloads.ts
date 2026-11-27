// State of the background downloads, shared by the status bar, the update prompt and the settings:
// program updates and the AI reaction models (desktop/updates.cjs) and the AI language model (desktop/ai-runtime.cjs).
import { useSyncExternalStore } from 'react';
import { report } from './error-report';

export type UpdateJob = {
  id: string;
  set: 'program' | 'ml' | 'setup';
  kind: string;
  version: string;
  title: string;
  phase: 'prepare' | 'scan' | 'download' | 'extract' | 'verify' | 'install' | 'done' | 'error' | 'cancelled';
  done: number;
  total: number;
  message?: string;
  staged?: boolean;
  path?: string;
  size?: number;
  unchanged?: boolean;
};
export type AssistantDownload = { phase: string; done?: number; total?: number; file?: string; message?: string };

type State = {
  update: UpdateJob | null;
  finished: UpdateJob | null;
  assistant: AssistantDownload | null;
  staged: string | null;
  promptOpen: boolean;
};
let state: State = { update: null, finished: null, assistant: null, staged: null, promptOpen: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
};
let connected = false;

/** Subscribes once to the desktop events. */
function connect() {
  if (connected || typeof window === 'undefined' || !window.studioEvents) return;
  connected = true;
  window.studioEvents.onUpdateProgress((job: UpdateJob | null) => {
    if (!job) {
      set({ update: null });
      return;
    }
    const finished = ['done', 'error', 'cancelled'].includes(job.phase);
    set(finished ? { update: null, finished: job, staged: job.staged ? job.version : state.staged } : { update: job });
  });
  window.studioEvents.onAiStatus((status: any) => {
    const a = status?.activity;
    set({ assistant: a && ['download', 'extract', 'checking'].includes(a.phase) ? a : null });
  });
  window.studio
    .updateStatus()
    .then((s: any) => {
      set({
        update: s.job && !['done', 'error', 'cancelled'].includes(s.job.phase) ? s.job : null,
        staged: s.staged?.version ?? null,
      });
    })
    .catch(report('Download-Status'));
}

export const downloads = {
  subscribe(listener: () => void) {
    connect();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  snapshot: () => state,
  /** The finished job was shown to the user. */
  acknowledge() {
    set({ finished: null });
  },
  setStaged(version: string | null) {
    set({ staged: version });
  },
  /** The update prompt is visible (it then shows progress and "ready" itself). */
  setPromptOpen(open: boolean) {
    if (state.promptOpen !== open) set({ promptOpen: open });
  },
};

export function useDownloads() {
  return useSyncExternalStore(downloads.subscribe, downloads.snapshot);
}

export const megabytes = (bytes: number) => (bytes / 1048576).toFixed(bytes < 10 * 1048576 ? 1 : 0) + ' MB';
export const share = (done = 0, total = 0) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0);
