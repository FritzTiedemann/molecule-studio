(function (root) {
  'use strict';
  function decorate(scene) {
    if (!scene?.showMechanismHighlights) return scene;
    const copy = JSON.parse(JSON.stringify(scene)),
      byId = new Map(copy.objects.filter(o => o.graph).map(o => [o.id, o]));
    function mark(ref, color) {
      if (!ref) return;
      if (ref.between) {
        ref.between.forEach(x => mark(x, color));
        return;
      }
      const o = byId.get(ref.objectId);
      if (!o) return;
      if (ref.atom) {
        const a = o.graph.atoms.find(a => a.id === ref.atom);
        if (a && !a.highlightColor) {
          a.highlightColor = color;
          a.highlightSource = 'mechanism';
        }
      }
      if (ref.bond) {
        const b = o.graph.bonds.find(b => b.id === ref.bond);
        if (b && !b.highlightColor) {
          b.highlightColor = color;
          b.highlightSource = 'mechanism';
        }
      }
    }
    for (const o of copy.objects.filter(o => o.flow)) {
      mark(o.flow.start, '#148276');
      mark(o.flow.end, '#bf7919');
    }
    return copy;
  }
  const api = { decorate };
  root.StudioMechanismHighlights = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
