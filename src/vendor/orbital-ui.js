(function (root) {
  'use strict';
  function label(index, homo) {
    return index === homo
      ? 'HOMO'
      : index === homo + 1
        ? 'LUMO'
        : index < homo
          ? 'HOMO−' + (homo - index)
          : 'LUMO+' + (index - homo - 1);
  }
  const palettes = [
    { id: 'rwb', name: 'Rot – Weiß – Blau', en: 'Red – white – blue', colors: ['#c12937', '#ffffff', '#225ab7'] },
    { id: 'jet', name: 'Jet', colors: ['#000080', '#0000ff', '#00ffff', '#80ff80', '#ffff00', '#ff0000', '#800000'] },
    { id: 'viridis', name: 'Viridis', colors: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
    {
      id: 'purplegreen',
      name: 'Violett – Weiß – Grün',
      en: 'Purple – white – green',
      colors: ['#762a83', '#f7f7f7', '#1b7837'],
    },
  ];
  function palette(id) {
    return palettes.find(p => p.id === id) || palettes[0];
  }
  function color(id, fraction) {
    const colors = palette(id).colors,
      t = Math.max(0, Math.min(1, fraction)) * (colors.length - 1),
      i = Math.min(colors.length - 2, Math.floor(t)),
      f = t - i;
    const a = parseInt(colors[i].slice(1), 16),
      b = parseInt(colors[i + 1].slice(1), 16);
    return (
      '#' +
      [16, 8, 0]
        .map(s =>
          Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    );
  }
  const api = { label, palettes, palette, color };
  root.StudioOrbitalUI = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
