(function (root) {
  'use strict';
  const kinds = ['covalent', 'coordinate', 'ionic', 'hydrogen'];
  const contact = b => ['ionic', 'hydrogen'].includes(b.kind);
  const contribution = (b, id) => (contact(b) || (b.kind === 'coordinate' && b.a === id) ? 0 : b.order || 1);
  function groups(g) {
    if (g.presentation?.coordinationBrackets === false) return [];
    const seen = new Set(),
      groups = [],
      adj = new Map(g.atoms.map(a => [a.id, []]));
    for (const b of g.bonds)
      if (!contact(b)) {
        adj.get(b.a)?.push(b.b);
        adj.get(b.b)?.push(b.a);
      }
    for (const edge of g.bonds.filter(b => b.kind === 'coordinate')) {
      if (seen.has(edge.a)) continue;
      const ids = new Set(),
        stack = [edge.a];
      while (stack.length) {
        const id = stack.pop();
        if (ids.has(id)) continue;
        ids.add(id);
        seen.add(id);
        for (const n of adj.get(id) || []) stack.push(n);
      }
      const atoms = g.atoms.filter(a => ids.has(a.id));
      groups.push({ ids: [...ids], charge: atoms.reduce((v, a) => v + (a.charge || 0), 0) });
    }
    return groups;
  }
  function invalidateStereo(g, ids) {
    for (const a of g.atoms)
      if (ids.includes(a.id)) {
        delete a.chiral;
        delete a.chiralPermutation;
        delete a.cip;
      }
  }
  function setKind(g, b, kind) {
    if (!kinds.includes(kind)) throw Error('Unbekannte Bindungsart.');
    b.kind = kind;
    if (kind !== 'covalent') {
      b.order = 1;
      delete b.stereo;
      delete b.stereoAtoms;
      if (contact(b)) b.style = 'plain';
    }
    invalidateStereo(g, [b.a, b.b]);
    for (const a of g.atoms) if ([b.a, b.b].includes(a.id)) delete a.displayHs;
  }
  const api = { kinds, contact, contribution, groups, setKind, invalidateStereo };
  root.StudioBonding = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
