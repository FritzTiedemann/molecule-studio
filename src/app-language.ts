type Language = 'de' | 'en';
const key = 'molecule-studio-language';
const listeners = new Set<() => void>();
// The user's choice (Settings → Language). Without one: a new installation (nothing stored yet) starts in the language
// of Windows – German for German, English otherwise – and keeps it; an installation already in use stays German, as
// before (many German users run an English Windows).
// A worker (the drawing's layout worker imports chemistry code that reads texts) has no localStorage: it keeps German
// there; it shows no text of its own. Without this guard the worker stopped at once and sequences never drew (23.11.2026).
const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
const stored = storage?.getItem(key);
let current: Language =
  stored === 'en' || stored === 'de'
    ? stored
    : storage && storage.length === 0 && !/^de\b/i.test(navigator.language)
      ? 'en'
      : 'de';
if (storage && !stored) storage.setItem(key, current);

export function appLanguage() {
  return current;
}
export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function setAppLanguage(language: Language) {
  if (current === language) return;
  current = language;
  localStorage.setItem(key, language);
  for (const listener of listeners) listener();
}
export function label(de: string, en: string) {
  return current === 'en' ? en : de;
}
// The plain scripts in src/vendor/ have no imports; they translate through this global (German without it, e.g. in
// unit tests).
(globalThis as any).StudioLabel = label;
