// Where an orbital's nodal surfaces (ψ = 0) are worth drawing (src/ThreeD.tsx, "Knotenflächen zeigen"): between its
// lobes, not where ψ is tiny everywhere. A nodal plane runs on without end – far from the molecule ψ only changes sign
// at the level of rounding. Before 5.6.3 the surface was cut at 1.6 Å around the nuclei, which left ragged sheets
// as large as the molecule (a π orbital's molecular plane) that hid the lobes.
//
// Returns grid points on the node (ψ changes sign to a neighbour) that have, within REACH grid steps, a value of at
// least SHARE of the surface's isovalue: the node between two lobes. Used as 3Dmol's `coords` with `seldist`, which
// keeps the parts of the zero surface near these points. For a π orbital the molecular plane, itself a node, is left
// out (within PLANE Å of it): seen from above it covered the whole molecule, and "π" already says it is there.

const REACH = 3,
  SHARE = 0.3,
  MAX_POINTS = 6000,
  PLANE = 0.35,
  BOHR = 0.529177210903;

export type Point = { x: number; y: number; z: number };

/** The node points of a Gaussian cube (Psi4's orbital cube) and the distance (Å) around them to keep. */
export function nodeRegion(
  cube: string,
  level: number,
  plane?: { centre: number[]; normal: number[] } | null,
): { coords: Point[]; seldist: number } {
  const lines = cube.split('\n'),
    head = lines[2].trim().split(/\s+/).map(Number),
    atoms = head[0],
    origin = head.slice(1, 4),
    axes = [3, 4, 5].map(k => lines[k].trim().split(/\s+/).map(Number)),
    [nx, ny, nz] = axes.map(a => Math.abs(a[0])),
    values = new Float32Array(nx * ny * nz);
  // Data follow the atom lines; a negative atom count adds a line of orbital numbers.
  let k = 0;
  for (let l = 6 + Math.abs(atoms) + (atoms < 0 ? 1 : 0); l < lines.length && k < values.length; l++)
    for (const s of lines[l].trim().split(/\s+/)) if (s) values[k++] = Number(s);
  const at = (i: number, j: number, m: number) => values[(i * ny + j) * nz + m],
    need = level * SHARE,
    near = (i: number, j: number, m: number) => {
      for (const [a, b, c] of [
        [REACH, 0, 0],
        [0, REACH, 0],
        [0, 0, REACH],
      ])
        for (const s of [1, -1]) {
          const p = i + s * a,
            q = j + s * b,
            r = m + s * c;
          if (p >= 0 && q >= 0 && r >= 0 && p < nx && q < ny && r < nz && Math.abs(at(p, q, r)) >= need) return true;
        }
      return false;
    };
  const found: [number, number, number][] = [];
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++)
      for (let m = 0; m < nz - 1; m++) {
        const v = at(i, j, m);
        if (v > 0 === at(i + 1, j, m) > 0 && v > 0 === at(i, j + 1, m) > 0 && v > 0 === at(i, j, m + 1) > 0) continue;
        if (near(i, j, m)) found.push([i, j, m]);
      }
  // Thinned evenly to keep 3Dmol's distance test quick; the kept distance covers the gaps.
  const stride = Math.max(1, Math.ceil(found.length / MAX_POINTS)),
    step = Math.hypot(...axes[0].slice(1)) * BOHR;
  const coords = found
    .filter((_, n) => n % stride === 0)
    .map(([i, j, m]) => {
      const p = [0, 1, 2].map(d => origin[d] + i * axes[0][d + 1] + j * axes[1][d + 1] + m * axes[2][d + 1]);
      return { x: p[0] * BOHR, y: p[1] * BOHR, z: p[2] * BOHR };
    })
    .filter(
      p =>
        !plane ||
        Math.abs(
          (p.x - plane.centre[0]) * plane.normal[0] +
            (p.y - plane.centre[1]) * plane.normal[1] +
            (p.z - plane.centre[2]) * plane.normal[2],
        ) > PLANE,
    );
  return { coords, seldist: step * (2 + Math.cbrt(stride)) };
}
