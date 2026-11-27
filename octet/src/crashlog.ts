// Errors for the crash log on this computer (src-tauri/src/crashlog.rs, REL-23). Octet sends the log nowhere.
// crash: the editor stopped, so the next start offers the log. 20 entries at most for each run, so an error that
// repeats does not fill the log.
import { invoke } from "@tauri-apps/api/core";

let count = 0;
export function logError(text: string, crash = false) {
  // Studio: the editor's own error reports (its error boundary, caught failures) go into Molecule Studio's error log
  // (Hilfe → Fehlerprotokoll); before 23.11.2026 they were dropped, as there is no Tauri here.
  const studio = (window as unknown as { studio?: { logError?: (where: string, text: string) => Promise<unknown> } }).studio;
  if (studio?.logError) {
    if (count++ < 20) studio.logError(crash ? "Zeichen-Editor (abgestürzt)" : "Zeichen-Editor", text.slice(0, 8000)).catch(() => {});
    return;
  }
  if (!("__TAURI_INTERNALS__" in window) || count++ >= 20) return;
  invoke("log_error", { text: text.slice(0, 8000), crash }).catch(() => {});
}

// Errors that nothing else caught.
export function watchErrors() {
  addEventListener("error", (e) => logError(`${e.error instanceof Error && e.error.stack ? e.error.stack : e.message} (${e.filename}:${e.lineno}:${e.colno})`));
  addEventListener("unhandledrejection", (e) => logError(`Unhandled rejection: ${e.reason instanceof Error ? e.reason.stack ?? e.reason.message : String(e.reason)}`));
}
