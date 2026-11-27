(function (root) {
  'use strict';
  function pruneMissing(document) {
    const valid = new Set();
    for (const p of document.projects || []) {
      for (const m of p.molecules || []) valid.add(p.id + '/' + m.id + '/');
      for (const r of p.reactions || []) {
        valid.add(p.id + '/' + r.id + '/');
        for (const o of r.objects || []) if (o.graph) valid.add(p.id + '/' + r.id + '/' + o.id);
      }
    }
    const old = document.analysisResults || {},
      keys = Object.keys(old);
    if (keys.every(k => valid.has(k))) return old;
    return Object.fromEntries(keys.filter(k => valid.has(k)).map(k => [k, old[k]]));
  }
  const api = { pruneMissing };
  root.StudioSavedAnalyses = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
