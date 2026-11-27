'use strict';
// ¹H shifts of hydrogens on O, N and S (octet/src/nmr.ts, exchangeClass) and of a few C–H as a check that the table
// lookup is untouched. Reference values: common textbook spectra in CDCl₃ (Pretsch; SDBS). Exchangeable hydrogens
// vary with concentration, so they get a wider tolerance than C–H.
// Before 5.6.2: aspirin COOH 7.1 (should be about 11), phenol OH 9.1 (about 5), mean error of OH/NH 1.3 ppm.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
// nmr.ts is TypeScript: compiled on the fly with the esbuild that Vite brings along.
function loadNmr() {
  const pnpm = path.join(root, 'node_modules', '.pnpm');
  const dir = fs.readdirSync(pnpm).find(n => /^esbuild@\d/.test(n));
  const esbuild = require(path.join(pnpm, dir, 'node_modules', 'esbuild'));
  const out = esbuild.buildSync({
    entryPoints: [path.join(root, 'octet', 'src', 'nmr.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    logLevel: 'error',
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, require);
  module.exports.readTables(zlib.gunzipSync(fs.readFileSync(path.join(root, 'octet', 'data', 'nmr', 'shifts.bin.gz'))));
  return module.exports;
}
const nmr = loadNmr();

// A heavy-atom graph from SMILES-like lists: elements (lower case = aromatic) and bonds [a, b, order] (order 4 = aromatic).
const VALENCE = { C: 4, N: 3, O: 2, S: 2 };
function graph(els, bonds) {
  const used = els.map(() => 0);
  for (const [a, b, o] of bonds) {
    const v = o === 4 ? 1.5 : o;
    used[a] += v;
    used[b] += v;
  }
  return {
    atoms: els.map((el, i) => ({ el, charge: 0, h: Math.max(0, Math.round(VALENCE[el] - used[i])) })),
    bonds: bonds.map(([a, b, order]) => ({
      a,
      b,
      order: order === 4 ? 1 : order,
      ...(order === 4 ? { aromatic: true } : {}),
    })),
  };
}
// A benzene ring on atoms start..start+5, Kekulé, so the program sees it as aromatic.
const ring = s => [
  [s, s + 1, 2],
  [s + 1, s + 2, 1],
  [s + 2, s + 3, 2],
  [s + 3, s + 4, 1],
  [s + 4, s + 5, 2],
  [s + 5, s, 1],
];
const shiftOf = (g, atom, solvent) => {
  const p = nmr.predict(g, '1H', solvent);
  const signal = p.signals.find(s => s.atoms.includes(atom));
  assert.ok(signal, 'kein Signal für Atom ' + atom);
  return signal;
};

const CASES = [
  // name, graph, atom with the H, CDCl₃ reference, tolerance
  [
    'Essigsäure COOH',
    graph(
      ['C', 'C', 'O', 'O'],
      [
        [0, 1, 1],
        [1, 2, 2],
        [1, 3, 1],
      ],
    ),
    3,
    11.4,
    1.0,
  ],
  [
    'Aspirin COOH',
    graph(
      ['C', 'C', 'O', 'O', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'O', 'O'],
      [[0, 1, 1], [1, 2, 2], [1, 3, 1], [3, 4, 1], ...ring(4), [9, 10, 1], [10, 11, 2], [10, 12, 1]],
    ),
    12,
    11.0,
    1.0,
  ],
  ['Phenol OH', graph(['O', 'C', 'C', 'C', 'C', 'C', 'C'], [[0, 1, 1], ...ring(1)]), 0, 5.3, 0.8],
  [
    'Salicylaldehyd OH (Wasserstoffbrücke)',
    graph(['O', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'O'], [[0, 1, 1], ...ring(1), [6, 7, 1], [7, 8, 2]]),
    0,
    11.0,
    0.8,
  ],
  [
    'Ethanol OH',
    graph(
      ['C', 'C', 'O'],
      [
        [0, 1, 1],
        [1, 2, 1],
      ],
    ),
    2,
    2.6,
    1.0,
  ],
  ['Anilin NH₂', graph(['N', 'C', 'C', 'C', 'C', 'C', 'C'], [[0, 1, 1], ...ring(1)]), 0, 3.6, 0.6],
  [
    'Acetamid NH₂',
    graph(
      ['C', 'C', 'O', 'N'],
      [
        [0, 1, 1],
        [1, 2, 2],
        [1, 3, 1],
      ],
    ),
    3,
    5.9,
    0.8,
  ],
  [
    'Acetanilid NH',
    graph(['C', 'C', 'O', 'N', 'C', 'C', 'C', 'C', 'C', 'C'], [[0, 1, 1], [1, 2, 2], [1, 3, 1], [3, 4, 1], ...ring(4)]),
    3,
    7.4,
    0.8,
  ],
  [
    'Diethylamin NH',
    graph(
      ['C', 'C', 'N', 'C', 'C'],
      [
        [0, 1, 1],
        [1, 2, 1],
        [2, 3, 1],
        [3, 4, 1],
      ],
    ),
    2,
    0.9,
    0.6,
  ],
  [
    'Pyrrol NH',
    graph(
      ['N', 'C', 'C', 'C', 'C'],
      [
        [0, 1, 1],
        [1, 2, 2],
        [2, 3, 1],
        [3, 4, 2],
        [4, 0, 1],
      ],
    ),
    0,
    8.0,
    0.8,
  ],
  [
    'Ethanthiol SH',
    graph(
      ['C', 'C', 'S'],
      [
        [0, 1, 1],
        [1, 2, 1],
      ],
    ),
    2,
    1.3,
    0.5,
  ],
];

test('OH, NH und SH: Lehrbuchwerte in CDCl₃', () => {
  const misses = [];
  for (const [name, g, atom, expected, tolerance] of CASES) {
    const s = shiftOf(g, atom, 'CDCl₃');
    if (Math.abs(s.shift - expected) > tolerance)
      misses.push(`${name}: ${s.shift.toFixed(2)} statt ${expected} ± ${tolerance}`);
    assert.equal(s.broad, true, name + ' ist nicht als breit markiert');
    assert.ok(s.estimate, name + ' ohne Angabe der Stoffklasse');
  }
  assert.deepEqual(misses, []);
});

test('DMSO-d₆ verschiebt austauschbare Protonen nach tiefem Feld', () => {
  const phenol = CASES.find(c => c[0] === 'Phenol OH');
  const dmso = shiftOf(phenol[1], 0, 'DMSO-d₆').shift,
    chloroform = shiftOf(phenol[1], 0, 'CDCl₃').shift;
  assert.ok(dmso > 9 && dmso < 9.8, 'Phenol in DMSO: ' + dmso);
  assert.ok(dmso - chloroform > 3, 'kein Lösungsmitteleinfluss');
});

test('In D₂O und CD₃OD fehlen OH-Signale (Austausch mit Deuterium)', () => {
  const ethanol = CASES.find(c => c[0] === 'Ethanol OH')[1];
  for (const solvent of ['D₂O', 'CD₃OD'])
    assert.ok(!nmr.predict(ethanol, '1H', solvent).signals.some(s => s.atoms.includes(2)), solvent);
});

test('C–H-Verschiebungen kommen weiter aus der Tabelle', () => {
  const ethanol = CASES.find(c => c[0] === 'Ethanol OH')[1];
  const ch3 = shiftOf(ethanol, 0, 'CDCl₃'),
    ch2 = shiftOf(ethanol, 1, 'CDCl₃');
  assert.ok(
    Math.abs(ch3.shift - 1.22) < 0.15 && Math.abs(ch2.shift - 3.69) < 0.15,
    `CH3 ${ch3.shift}, CH2 ${ch2.shift}`,
  );
  assert.equal(ch3.estimate, undefined);
});
