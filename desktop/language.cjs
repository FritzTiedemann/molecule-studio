'use strict';
// The interface language in the main process: the page reports it (studio.setLanguage, src/App.tsx) at start and on
// every change. Messages the user sees use tr('Deutsch', 'English'); the chemistry worker gets the language with each
// request (desktop/chemistry-service.cjs → chemistry/i18n.py).
let current = 'de';

module.exports = {
  /** 'de' or 'en'. */
  language: () => current,
  /** Sets the language; true when it changed. */
  setLanguage(next) {
    if ((next !== 'de' && next !== 'en') || next === current) return false;
    current = next;
    return true;
  },
  tr: (de, en) => (current === 'en' ? en : de),
};
