const fs = require('fs'),
  path = require('path'),
  G = require('../src/vendor/octet-geometry.js');
const all = JSON.parse(fs.readFileSync(path.join(__dirname, '../octet/src/library.json'), 'utf8')).find(
  g => g.name === 'Lab',
).items;
const names = [
  'Lampe',
  'LED',
  'Rundkolben',
  'Becherglas',
  'Erlenmeyerkolben',
  'Rückflusskühler',
  'Scheidetrichter',
  'Reagenzglas',
  'Schlenkkolben',
  'Probenfläschchen',
  'Spritze',
  'Chromatographiesäule',
  'Heizmantel',
  'Magnetrührer',
  'Rührfisch',
  'DC-Platte',
];
const assets = all.slice(0, 15).map((a, i) => {
  const paths = a.arrows.map(b => ({ points: G.arrowPath(b, 40), fill: b.fill === 'solid' })),
    pts = paths.flatMap(p => p.points),
    minX = Math.min(...pts.map(p => p[0])),
    minY = Math.min(...pts.map(p => p[1])),
    w = Math.max(...pts.map(p => p[0])) - minX,
    h = Math.max(...pts.map(p => p[1])) - minY;
  return {
    id: 'lab' + i,
    name: names[i],
    also: a.name + ', ' + (a.also || ''),
    width: w,
    height: h,
    paths: paths.map(p => ({
      ...p,
      points: p.points.map(([x, y]) => [+((x - minX) / w).toFixed(6), +((y - minY) / h).toFixed(6)]),
    })),
  };
});
fs.writeFileSync(path.join(__dirname, '../src/vendor/octet-lab.json'), JSON.stringify(assets));
console.log(assets.length + ' lab assets');
