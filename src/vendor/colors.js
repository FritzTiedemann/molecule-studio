/* One persisted display property for chemical parts and scene objects. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const palette = [
    ['Blau', '#2563eb'],
    ['Grün', '#16824b'],
    ['Rot', '#cc3347'],
    ['Violett', '#8551bb'],
    ['Orange', '#bc6515'],
    ['Türkis', '#16858b'],
  ];
  const valid = value => value === undefined || (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value));
  function apply(entries, color) {
    if (!valid(color)) throw Error(tr('Eine gültige Farbe wählen.', 'Choose a valid colour.'));
    for (const item of entries) {
      if (color) item.highlightColor = color;
      else delete item.highlightColor;
      delete item.highlightSource;
    }
  }
  function mapping(r, data) {
    if (!data.valid)
      throw Error(
        tr('Nur eine geprüfte Zuordnung kann markiert werden.', 'Only a checked mapping can be highlighted.'),
      );
    for (const change of data.changes)
      for (const side of [change.before, change.after]) {
        const o = side && r.objects.find(o => o.id === side.object),
          bond = o?.graph.bonds.find(b => b.id === side.bond);
        if (bond) {
          apply([bond], change.kind === 'formed' ? '#16824b' : change.kind === 'broken' ? '#cc3347' : '#8551bb');
          bond.highlightSource = 'mapping';
        }
      }
    for (const change of data.chargeChanges || [])
      for (const o of r.objects.filter(o => o.kind === 'molecule'))
        for (const atom of o.graph.atoms)
          if (atom.atomMap === change.number) {
            apply([atom], '#bc6515');
            atom.highlightSource = 'mapping';
          }
  }
  const api = { palette, valid, apply, mapping };
  root.StudioColors = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
