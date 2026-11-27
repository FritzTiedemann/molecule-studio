/* Aromaticity comes from RDKit; circles are a reversible presentation setting. */
(function (root) {
  'use strict';
  const records = new Map(),
    key = g =>
      JSON.stringify({
        a: g.atoms.map(a => [a.id, a.element, a.charge || 0, a.radicals || 0, a.explicitHs || 0, !!a.noImplicit]),
        b: g.bonds.map(b => [b.a, b.b, b.order, b.kind || 'covalent']),
      });
  const wanted = g => g.presentation?.aromaticDisplay === 'circles' || !!g.presentation?.aromaticCircles?.length;
  function data(g, force = false) {
    if (!force && !wanted(g)) return null;
    const stamp = key(g);
    if (records.has(stamp)) return records.get(stamp).value || null;
    if (typeof root.chem !== 'function') return null;
    if (records.size > 64) records.delete(records.keys().next().value);
    const row = {};
    records.set(stamp, row);
    row.promise = root
      .chem('aromaticRings', { graph: JSON.parse(JSON.stringify(g)) })
      .then(r => {
        row.value = r.rings;
        root.dispatchEvent(new Event('studio-electrons'));
        return row.value;
      })
      .catch(e => {
        row.error = e;
        root.dispatchEvent(new Event('studio-electrons'));
      });
    return null;
  }
  async function ready(g, force = false) {
    data(g, force);
    const r = records.get(key(g));
    await r?.promise;
    if (r?.error) throw r.error;
    return r?.value || [];
  }
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  function circles(g) {
    return (data(g) || []).filter(
      r => g.presentation?.aromaticDisplay === 'circles' || g.presentation?.aromaticCircles?.some(ids => same(ids, r)),
    );
  }
  function inside(r, g, p) {
    const pts = r.map(id => g.atoms.find(a => a.id === id));
    let yes = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i],
        b = pts[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) yes = !yes;
    }
    return yes;
  }
  async function toggle(g, p) {
    const rings = await ready(g, true),
      ring = rings.filter(r => inside(r, g, p)).sort((a, b) => a.length - b.length)[0];
    if (!ring) throw Error('In einen aromatischen Ring klicken. Nichtaromatische Ringe erhalten keinen Aromatenkreis.');
    g.presentation ??= {};
    const existing = g.presentation.aromaticDisplay === 'circles' ? rings : g.presentation.aromaticCircles || [];
    g.presentation.aromaticDisplay = 'selected';
    g.presentation.aromaticCircles = existing.some(r => same(r, ring))
      ? existing.filter(r => !same(r, ring))
      : [...existing, ring];
    return g;
  }
  root.StudioAromatic = { data, ready, circles, toggle, key, wanted };
  if (typeof module !== 'undefined') module.exports = root.StudioAromatic;
})(typeof window !== 'undefined' ? window : globalThis);
