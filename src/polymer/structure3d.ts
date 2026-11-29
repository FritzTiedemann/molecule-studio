// Working with the atoms of a stored structure (PDB or mmCIF text) for the polymer editor's 3D view (since the user's
// test of 28.11.2026): the representative atom of each residue of a chain (Cα for proteins, C1′ or P for nucleic
// acids), one chain written as a PDB file (for the structure search, which uploads it), and the superposition of two
// structures – residues paired by a sequence alignment, the best rigid fit (Kabsch, by Horn's quaternion method), the
// RMSD and the deviation of every residue, so that structurally different places can be marked.
import { AMINO3, NUC, fields } from './coordinates';
import { align } from './align';

export type Vec3 = [number, number, number];
export type Residue = { chain: string; resi: string; resn: string; code: string; at: Vec3 };
type Row = {
  hetero: boolean;
  atom: string;
  resn: string;
  chain: string;
  resi: string;
  icode: string;
  model: number;
  xyz: Vec3;
  b: number;
  element: string;
};

// ——— Models (NMR ensembles) ———
/** Where the _atom_site loop of an mmCIF is: its first row, the column of the model number, its end. */
function atomLoop(lines: string[]) {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== 'loop_' || !lines[i + 1]?.startsWith('_atom_site.')) continue;
    const cols: string[] = [];
    let k = i + 1;
    while (lines[k]?.startsWith('_atom_site.')) cols.push(lines[k++].trim().slice(11));
    let end = k;
    while (end < lines.length) {
      const l = lines[end];
      if (!l.trim() || l.startsWith('#') || l.startsWith('loop_') || l.startsWith('_')) break;
      end++;
    }
    return { start: k, end, model: cols.indexOf('pdbx_PDB_model_num') };
  }
  return null;
}
const isCif = (text: string) => /^data_/m.test(text.slice(0, 400));

/** The model numbers of a structure file, in file order (most files have one; NMR entries often 10–40). */
export function modelsOf(text: string): number[] {
  const out: number[] = [];
  const add = (n: number) => out[out.length - 1] !== n && !out.includes(n) && out.push(n);
  const lines = text.split(/\r?\n/);
  if (isCif(text)) {
    const loop = atomLoop(lines);
    if (!loop || loop.model < 0) return [1];
    for (let k = loop.start; k < loop.end; k++) add(Number(lines[k].trim().split(/\s+/)[loop.model]) || 1);
  } else for (const l of lines) if (l.startsWith('MODEL ')) add(Number(l.slice(10, 14)) || out.length + 1);
  return out.length ? out : [1];
}

/** The file with the atoms of one model only (all other lines kept), so that a view shows one structure and not the
 * whole ensemble on top of each other. Without a model number: the first. A file with one model stays as it is. */
export function oneModel(text: string, model?: number): { text: string; models: number[]; model: number } {
  const models = modelsOf(text);
  const chosen = model !== undefined && models.includes(model) ? model : models[0];
  if (models.length <= 1) return { text, models, model: chosen };
  const lines = text.split(/\r?\n/);
  let kept: string[];
  if (isCif(text)) {
    const loop = atomLoop(lines)!;
    kept = lines.filter(
      (l, k) => k < loop.start || k >= loop.end || (Number(l.trim().split(/\s+/)[loop.model]) || 1) === chosen,
    );
  } else {
    kept = [];
    let inside: number | null = null;
    for (const l of lines) {
      if (l.startsWith('MODEL ')) inside = Number(l.slice(10, 14)) || 0;
      if (inside === null || inside === chosen) kept.push(l);
      if (l.startsWith('ENDMDL')) inside = null;
    }
  }
  return { text: kept.join('\n'), models, model: chosen };
}

/** Every atom of one model (the first unless named; 'all': of every model; PDB or mmCIF). */
export function atomsOf(text: string, model?: number | 'all'): Row[] {
  const out: Row[] = [];
  if (/^data_/m.test(text.slice(0, 400))) {
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== 'loop_' || !lines[i + 1]?.startsWith('_atom_site.')) continue;
      const cols: string[] = [];
      let k = i + 1;
      while (lines[k]?.startsWith('_atom_site.')) cols.push(lines[k++].trim().slice(11));
      const c = (n: string) => cols.indexOf(n);
      const idx = {
        group: c('group_PDB'),
        atom: c('auth_atom_id') >= 0 ? c('auth_atom_id') : c('label_atom_id'),
        resn: c('label_comp_id'),
        chain: c('auth_asym_id') >= 0 ? c('auth_asym_id') : c('label_asym_id'),
        resi: c('auth_seq_id') >= 0 ? c('auth_seq_id') : c('label_seq_id'),
        icode: c('pdbx_PDB_ins_code'),
        model: c('pdbx_PDB_model_num'),
        x: c('Cartn_x'),
        y: c('Cartn_y'),
        z: c('Cartn_z'),
        b: c('B_iso_or_equiv'),
        el: c('type_symbol'),
      };
      for (; k < lines.length; k++) {
        const line = lines[k];
        if (!line.trim() || line.startsWith('#') || line.startsWith('loop_') || line.startsWith('_')) break;
        const f = fields(line);
        const v = (j: number) => (j >= 0 && f[j] !== '?' && f[j] !== '.' ? f[j] : '');
        out.push({
          hetero: v(idx.group) === 'HETATM',
          atom: v(idx.atom).replace(/"/g, ''),
          resn: v(idx.resn),
          chain: v(idx.chain) || '_',
          resi: v(idx.resi),
          icode: v(idx.icode),
          model: Number(v(idx.model)) || 1,
          xyz: [Number(v(idx.x)), Number(v(idx.y)), Number(v(idx.z))],
          b: Number(v(idx.b)) || 0,
          element: v(idx.el),
        });
      }
      break;
    }
  } else {
    let model = 1;
    for (const line of text.split(/\r?\n/)) {
      const rec = line.slice(0, 6);
      if (rec === 'MODEL ') model = Number(line.slice(10, 14)) || model;
      else if (rec === 'ATOM  ' || rec === 'HETATM')
        out.push({
          hetero: rec === 'HETATM',
          atom: line.slice(12, 16).trim(),
          resn: line.slice(17, 20).trim(),
          chain: line.slice(21, 22).trim() || '_',
          resi: line.slice(22, 26).trim(),
          icode: line.slice(26, 27).trim(),
          model,
          xyz: [Number(line.slice(30, 38)), Number(line.slice(38, 46)), Number(line.slice(46, 54))],
          b: Number(line.slice(60, 66)) || 0,
          element: line.slice(76, 78).trim(),
        });
    }
  }
  if (model === 'all') return out;
  const wanted = model ?? out[0]?.model ?? 1;
  return out.filter(a => a.model === wanted);
}

/** The residues of a chain (or of the first polymer chain), one representative atom each. */
export function residuesOf(text: string, chain?: string, model?: number): Residue[] {
  return residuesFrom(atomsOf(text, model), chain);
}
/** The residues of a chain in every model of the file (read once): for comparing the models of an NMR entry. */
export function residuesByModel(text: string, chain?: string): Map<number, Residue[]> {
  const byModel = new Map<number, Row[]>();
  for (const a of atomsOf(text, 'all')) {
    let list = byModel.get(a.model);
    if (!list) byModel.set(a.model, (list = []));
    list.push(a);
  }
  return new Map([...byModel].map(([m, atoms]) => [m, residuesFrom(atoms, chain)]));
}
function residuesFrom(all: Row[], chain?: string): Residue[] {
  const atoms = all.filter(a => !a.hetero || a.resn === 'MSE');
  const wanted = chain ?? atoms.find(a => AMINO3[a.resn] || NUC[a.resn])?.chain;
  const out: Residue[] = [];
  const seen = new Map<string, number>();
  for (const a of atoms) {
    if (a.chain !== wanted) continue;
    const code = AMINO3[a.resn] ?? NUC[a.resn]?.[1];
    if (!code) continue;
    const key = a.resi + a.icode;
    // Cα for amino acids; C1′ (else P) for nucleotides.
    const rank = a.atom === 'CA' && AMINO3[a.resn] ? 0 : a.atom === "C1'" ? 0 : a.atom === 'P' ? 1 : 9;
    if (rank === 9) continue;
    const at = seen.get(key);
    if (at === undefined) {
      seen.set(key, out.length);
      out.push({ chain: a.chain, resi: key, resn: a.resn, code, at: a.xyz });
    } else if (rank === 0) out[at].at = a.xyz;
  }
  return out;
}

/** One chain as a PDB file (ATOM and its HETATM records, one model) – what the structure search uploads. */
export function chainPdb(text: string, chain: string, model?: number): string {
  const lines: string[] = [];
  let n = 0;
  for (const a of atomsOf(text, model)) {
    if (a.chain !== chain) continue;
    n++;
    const name = a.atom.length < 4 ? ' ' + a.atom.padEnd(3) : a.atom.slice(0, 4);
    lines.push(
      (a.hetero ? 'HETATM' : 'ATOM  ') +
        String(n % 100000).padStart(5) +
        ' ' +
        name +
        ' ' +
        a.resn.slice(0, 3).padStart(3) +
        ' ' +
        chain.slice(0, 1) +
        a.resi.replace(/\D+$/, '').slice(-4).padStart(4) +
        (a.icode || ' ').slice(0, 1) +
        '   ' +
        a.xyz.map(v => v.toFixed(3).padStart(8)).join('') +
        '  1.00' +
        a.b.toFixed(2).padStart(6) +
        '          ' +
        (a.element || a.atom.replace(/[^A-Z]/g, '')[0] || 'C').padStart(2),
    );
  }
  lines.push('END');
  return lines.join('\n');
}

// ——— Superposition ———
/** Eigenvector of the largest eigenvalue of a symmetric 4×4 matrix (Jacobi rotations). */
function topEigenvector(m: number[][]): number[] {
  const a = m.map(r => [...r]),
    v: number[][] = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] ** 2;
    if (off < 1e-18) break;
    for (let p = 0; p < 4; p++)
      for (let q = p + 1; q < 4; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1),
          s = t * c;
        for (let k = 0; k < 4; k++) {
          const akp = a[k][p],
            akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 4; k++) {
          const apk = a[p][k],
            aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 4; k++) {
          const vkp = v[k][p],
            vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [0, 1, 2, 3].map(k => v[k][best]);
}

export type Fit = { rotate: number[][]; from: Vec3; to: Vec3 };
/** The rotation and shift that lay points `b` best onto points `a` (least squares). */
export function kabsch(a: Vec3[], b: Vec3[]): Fit {
  const n = a.length,
    ca: Vec3 = [0, 0, 0],
    cb: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) ((ca[k] += a[i][k] / n), (cb[k] += b[i][k] / n));
  const S = [0, 1, 2].map(() => [0, 0, 0]);
  for (let i = 0; i < n; i++)
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) S[x][y] += (b[i][x] - cb[x]) * (a[i][y] - ca[y]);
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ];
  const [q0, q1, q2, q3] = topEigenvector(N);
  const rotate = [
    [q0 * q0 + q1 * q1 - q2 * q2 - q3 * q3, 2 * (q1 * q2 - q0 * q3), 2 * (q1 * q3 + q0 * q2)],
    [2 * (q1 * q2 + q0 * q3), q0 * q0 - q1 * q1 + q2 * q2 - q3 * q3, 2 * (q2 * q3 - q0 * q1)],
    [2 * (q1 * q3 - q0 * q2), 2 * (q2 * q3 + q0 * q1), q0 * q0 - q1 * q1 - q2 * q2 + q3 * q3],
  ];
  return { rotate, from: cb, to: ca };
}
export const apply = (f: Fit, p: Vec3): Vec3 => {
  const d = [p[0] - f.from[0], p[1] - f.from[1], p[2] - f.from[2]];
  return [0, 1, 2].map(k => f.rotate[k][0] * d[0] + f.rotate[k][1] * d[1] + f.rotate[k][2] * d[2] + f.to[k]) as Vec3;
};
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export type Comparison = {
  fit: Fit;
  /** Pairs of residues (index in A, index in B) with their distance after the fit. */
  pairs: { a: number; b: number; d: number }[];
  rmsd: number;
  /** Share of identical residues among the paired ones, and paired residues per residue of A. */
  identity: number;
  coverage: number;
  /** Residues of A and of B whose partner lies further than `limit` Å away, or that have no partner. */
  differentA: Set<number>;
  differentB: Set<number>;
  limit: number;
};
/** Superposes B onto A: pairs by sequence alignment, fits on all pairs, then once more on the pairs closer than 4 Å
 * (so that a moving loop does not tilt the whole fit). */
export function compare(A: Residue[], B: Residue[], limit = 2): Comparison | null {
  const map = align(A.map(r => r.code).join(''), B.map(r => r.code).join(''));
  let pairs = map.flatMap((j, i) => (j >= 0 ? [{ a: i, b: j, d: 0 }] : []));
  if (pairs.length < 3) return null;
  let fit = kabsch(
    pairs.map(p => A[p.a].at),
    pairs.map(p => B[p.b].at),
  );
  const measure = () => pairs.forEach(p => (p.d = dist(A[p.a].at, apply(fit, B[p.b].at))));
  measure();
  const core = pairs.filter(p => p.d < 4);
  if (core.length >= 3 && core.length < pairs.length) {
    fit = kabsch(
      core.map(p => A[p.a].at),
      core.map(p => B[p.b].at),
    );
    measure();
  }
  const rmsd = Math.sqrt(pairs.reduce((s, p) => s + p.d * p.d, 0) / pairs.length);
  const differentA = new Set<number>(),
    differentB = new Set<number>();
  const pairedA = new Set(pairs.map(p => p.a)),
    pairedB = new Set(pairs.map(p => p.b));
  pairs.forEach(p => {
    if (p.d > limit) {
      differentA.add(p.a);
      differentB.add(p.b);
    }
  });
  A.forEach((_, i) => !pairedA.has(i) && differentA.add(i));
  B.forEach((_, i) => !pairedB.has(i) && differentB.add(i));
  const same = pairs.filter(p => A[p.a].code === B[p.b].code).length;
  return {
    fit,
    pairs,
    rmsd,
    identity: same / pairs.length,
    coverage: pairs.length / A.length,
    differentA,
    differentB,
    limit,
  };
}
