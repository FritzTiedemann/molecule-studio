(function (root) {
  'use strict';
  // Labels may move; scientific peak/energy coordinates must never be displaced.
  function labels(points, left, right, gap = 30) {
    const placed = [],
      lanes = [];
    for (const p of [...points].sort((a, b) => a.x - b.x || a.index - b.index)) {
      let lane = lanes.findIndex(x => x + gap <= Math.min(right, Math.max(left, p.x)));
      if (lane < 0) lane = lanes.length;
      const x = Math.min(right, Math.max(left, p.x));
      lanes[lane] = x;
      placed.push({ ...p, labelX: x, lane });
    }
    return placed;
  }
  function energy(rows, homo, current, scope = 'frontier') {
    const valid = rows.filter(r => Number.isFinite(r.energyEV)),
      center = scope === 'selection' ? current : homo;
    const subset = valid
      .filter(r => r.index >= Math.max(0, center - 2) && r.index <= Math.max(0, center - 2) + 5)
      .sort((a, b) => b.energyEV - a.energyEV || a.index - b.index);
    if (!subset.length) return { rows: [], ticks: [], min: 0, max: 1 };
    const low = Math.min(...subset.map(r => r.energyEV)),
      high = Math.max(...subset.map(r => r.energyEV)),
      pad = Math.max(0.08, (high - low) * 0.1),
      min = low - pad,
      max = high + pad,
      y = e => 294 - ((e - min) / (max - min)) * 256,
      lanes = [];
    const values = subset.map((r, i) => {
      const actualY = y(r.energyEV);
      let lane = lanes.findIndex(v => Math.abs(v - actualY) >= 22);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = actualY;
      return { ...r, y: actualY, x: 76 + lane * 44, labelY: 48 + i * 46 };
    });
    return {
      rows: values,
      min,
      max,
      zeroY: y(0),
      ticks: Array.from({ length: 5 }, (_, i) => {
        const e = min + ((max - min) * i) / 4;
        return { energy: e, y: y(e) };
      }),
    };
  }
  const api = { labels, energy };
  root.StudioSpectra = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
