// The desktop bridge (desktop/preload.cjs). Keep this list in step with `commands` there and the handlers in main.cjs.
// Arguments are loosely typed on purpose; the names are checked, so a typo in a call is a compile error.
type Call = (...args: any[]) => Promise<any>;

export type StudioCommand =
  | 'setLanguage'
  | 'uninstallInfo'
  | 'uninstallStart'
  | 'packAnalysis'
  | 'unpackAnalysis'
  | 'storageStatus'
  | 'storageClean'
  | 'aiStatus'
  | 'aiGlossary'
  | 'aiConfigure'
  | 'aiInstall'
  | 'aiCancelInstall'
  | 'aiRemove'
  | 'aiForgetKey'
  | 'aiTestConnection'
  | 'aiRun'
  | 'mlModels'
  | 'chem'
  | 'cancelJob'
  | 'open'
  | 'openPath'
  | 'takePendingOpen'
  | 'recentFiles'
  | 'save'
  | 'session'
  | 'setSession'
  | 'export'
  | 'print'
  | 'readChemical'
  | 'readSpectrum'
  | 'writeChemical'
  | 'octetService'
  | 'clipboardRead'
  | 'clipboardWrite'
  | 'history'
  | 'restoreHistory'
  | 'runtimeInfo'
  | 'reveal'
  | 'confirmClose'
  | 'closeDecision'
  | 'unsavedDecision'
  | 'updateStatus'
  | 'updateCheck'
  | 'updateSettings'
  | 'updateStart'
  | 'updateCancel'
  | 'updateInstall'
  | 'updateReveal'
  | 'updateApply'
  | 'updateDiscard'
  | 'updateLastResult'
  | 'mlStatus'
  | 'mlRemove'
  | 'helpOpen'
  | 'recentClear'
  | 'logError'
  | 'selfTest'
  | 'readMacromolecule'
  | 'onlineData'
  | 'proteinModel';

export type StudioApi = Record<StudioCommand, Call>;

export interface StudioEvents {
  onAiStatus(callback: (status: any) => void): () => void;
  onClose(callback: () => void): () => void;
  onMenu(callback: (action: string) => void): () => void;
  onOpenRecent(callback: (file: string) => void): () => void;
  /** Background download jobs of desktop/updates.cjs (see src/downloads.ts); null when none runs. */
  onUpdateProgress(callback: (job: any) => void): () => void;
  /** The local protein structure model (desktop/protein-model.cjs): its status after every change. */
  onProteinModel(callback: (status: any) => void): () => void;
}

/** desktop/updates.cjs */
export interface UpdateFile {
  kind: 'setup' | 'ml-addon';
  name: string;
  url: string;
  size: number;
  sha256: string;
  downloaded?: boolean;
}
export interface UpdateVersion {
  version: string;
  date: string;
  notes: string;
  files: UpdateFile[];
}
export interface UpdateStatus {
  version: string;
  configured: boolean;
  /** A fallback server for updates is set up (desktop/updates.cjs). */
  fallbackConfigured?: boolean;
  /** The source that answered the last check: GitHub ('primary') or the fallback server. */
  source?: 'primary' | 'fallback';
  notify: boolean;
  skipped: string[];
  lastCheck: number;
  job: any;
  staged: { version: string } | null;
}
export interface UpdateCheck extends UpdateStatus {
  versions: UpdateVersion[];
  latest: UpdateVersion | null;
  offer: UpdateVersion | null;
  /** Download size when only changed parts are needed; null = complete setup. */
  delta: { size: number; components: string[] } | null;
  /** Why GitHub was not used when the fallback server answered in its place (desktop/updates.cjs orFallback). */
  primaryFailed?: string;
}

/** What the main process returns from `session()` at start. */
export interface StartSession {
  opened?: any;
  missingPath?: string;
  recovery?: any;
  recoveryPath?: string;
  selection?: { kind: 'molecule' | 'schema' | 'polymer'; id: string; project: string };
  warnings?: string[];
}
