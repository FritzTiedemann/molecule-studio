// Errors of the interface go into the local error log (desktop/error-log.cjs, Hilfe → Fehlerprotokoll anzeigen).
// Before 5.6.2 they were lost: a failed step that the program could live with was swallowed by an empty catch,
// and nobody, neither the user nor a later bug report, could see it.
// `report('where')` is the catch handler for steps that may fail without stopping the user; real failures that the
// user must know about still go to the error banner (fail/onError).

/** Writes one error to the log; never throws. */
export function logError(where: string, error: unknown) {
  const text = error instanceof Error ? error.stack || error.message : String(error);
  console.warn('[' + where + ']', error);
  try {
    window.studio?.logError(where, text).catch(() => {
      /* the log itself is unreachable: nothing more to do */
    });
  } catch {
    /* bridge not ready (very early start) */
  }
}

/** A catch handler that logs: promise.catch(report('Sitzung sichern')). */
export const report = (where: string) => (error: unknown) => logError(where, error);

/** Uncaught errors and unhandled promise rejections of the window. */
export function installErrorReporting() {
  window.addEventListener('error', event => {
    // Chromium's note that a resize observer's callback changed the layout again is harmless and only buried real
    // errors in the log (23.11.2026).
    if (/^ResizeObserver loop/.test(String(event.message ?? ''))) return;
    logError('Oberfläche', event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', event => logError('Oberfläche (Promise)', event.reason));
}
