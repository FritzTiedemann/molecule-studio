'use strict';
// A connection table (.ct, ChemDraw's and Octet's "Connection Table": a title line, "atoms bonds", one line
// "x y z element" for each atom, one line "i j order" for each bond) as a V2000 molfile, so Öffnen reads it as it reads
// any structure file. The limits are Octet's (octet/src/textformats.ts fromCt): at most 999 atoms and bonds, each atom
// an element within 100,000 of the origin, each bond between two of its atoms with an order from 1 to 4 (4 aromatic).

const ELEMENTS = new Set(
  (
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc ' +
    'Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi ' +
    'Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og D T'
  ).split(' '),
);

function ctToMolfile(text, notCt = 'Not a connection table.') {
  const lines = String(text).split(/\r\n?|\n/, 2000);
  const [na, nb] = (lines[1] ?? '').trim().split(/\s+/, 2).map(Number);
  if (
    !(Number.isInteger(na) && Number.isInteger(nb) && na >= 1 && na <= 999 && nb >= 0 && nb <= 999) ||
    lines.length < 2 + na + nb
  )
    throw Error(notCt);
  const number = v => v.toFixed(4).padStart(10);
  const atoms = lines.slice(2, 2 + na).map(line => {
    const [x, y, z, symbol = ''] = line.trim().split(/\s+/, 4),
      label = symbol.charAt(0).toUpperCase() + symbol.slice(1).toLowerCase(),
      at = [x, y, z].map(Number);
    if (!ELEMENTS.has(label) || !at.every(v => Number.isFinite(v) && Math.abs(v) < 1e5)) throw Error(notCt);
    return `${number(at[0])}${number(at[1])}${number(at[2])} ${label.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`;
  });
  const bonds = lines.slice(2 + na, 2 + na + nb).map(line => {
    const [i, j, order] = line.trim().split(/\s+/, 3).map(Number);
    if (![i, j].every(k => Number.isInteger(k) && k >= 1 && k <= na) || i === j || ![1, 2, 3, 4].includes(order))
      throw Error(notCt);
    return `${String(i).padStart(3)}${String(j).padStart(3)}${String(order).padStart(3)}  0  0  0  0`;
  });
  const title = (lines[0] ?? '').trim().slice(0, 80);
  return [
    title,
    '  MoleculeStudio',
    '',
    `${String(na).padStart(3)}${String(nb).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
    ...atoms,
    ...bonds,
    'M  END',
    '',
  ].join('\n');
}

module.exports = { ctToMolfile };
