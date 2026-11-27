/* Positionable atom annotations. Positions affect depiction only. */
(function (root) {
  'use strict';
  const finite = v => Number.isFinite(v) && Math.abs(v) <= 1000;
  function position(g, id, key) {
    const p = g.presentation?.markPositions?.[id]?.[key];
    return p && finite(p.dx) && finite(p.dy) ? p : null;
  }
  function set(g, id, key, dx, dy) {
    if (!g.atoms.some(a => a.id === id)) return false;
    if (!finite(dx) || !finite(dy)) return false;
    g.presentation ??= {};
    g.presentation.markPositions ??= {};
    g.presentation.markPositions[id] ??= {};
    g.presentation.markPositions[id][key] = { dx, dy };
    return true;
  }
  function wrap(atom, key, box, svg, interactive) {
    return (
      '<g class="atom-mark" data-mark-atom="' +
      atom +
      '" data-mark-key="' +
      key +
      '" data-mark-x="' +
      (box.x + box.w / 2) +
      '" data-mark-y="' +
      (box.y + box.h / 2) +
      '">' +
      svg +
      (interactive
        ? '<rect class="mark-hit" x="' +
          (box.x - 4) +
          '" y="' +
          (box.y - 4) +
          '" width="' +
          (box.w + 8) +
          '" height="' +
          (box.h + 8) +
          '" fill="transparent"/>'
        : '') +
      '</g>'
    );
  }
  function reset(g, ids) {
    const p = g.presentation?.markPositions;
    if (!p) return;
    for (const id of ids || Object.keys(p)) delete p[id];
  }
  function transform(g, ids, degrees, scale = 1) {
    const angle = (degrees * Math.PI) / 180,
      c = Math.cos(angle),
      s = Math.sin(angle);
    for (const [id, marks] of Object.entries(g.presentation?.markPositions || {}))
      if (!ids || ids.includes(id))
        for (const p of Object.values(marks)) {
          const x = p.dx,
            y = p.dy;
          p.dx = (x * c - y * s) * scale;
          p.dy = (x * s + y * c) * scale;
        }
  }
  const api = { position, set, wrap, reset, transform };
  root.StudioMarks = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
