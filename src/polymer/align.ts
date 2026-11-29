// A global alignment of two sequences (Needleman–Wunsch, linear gap cost) – enough to lay a structure found for a
// similar sequence onto the user's chain: which residue of the structure each residue of the chain is, or none.
// Memory: one byte per cell (directions), so chains of a few thousand residues stay quick.

/** For each index of `a` the index in `b` it is aligned with, or −1 (a gap). */
export function align(a: string, b: string): number[] {
  const n = a.length,
    m = b.length;
  if (!n) return [];
  if (!m) return Array(n).fill(-1);
  const MATCH = 2,
    MISMATCH = -1,
    GAP = -2;
  const dir = new Uint8Array((n + 1) * (m + 1)); // 1 diagonal, 2 up (gap in b), 3 left (gap in a)
  let prev = new Int32Array(m + 1),
    cur = new Int32Array(m + 1);
  for (let j = 1; j <= m; j++) {
    prev[j] = j * GAP;
    dir[j] = 3;
  }
  for (let i = 1; i <= n; i++) {
    cur[0] = i * GAP;
    dir[i * (m + 1)] = 2;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const d = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? MATCH : MISMATCH),
        u = prev[j] + GAP,
        l = cur[j - 1] + GAP;
      if (d >= u && d >= l) {
        cur[j] = d;
        dir[i * (m + 1) + j] = 1;
      } else if (u >= l) {
        cur[j] = u;
        dir[i * (m + 1) + j] = 2;
      } else {
        cur[j] = l;
        dir[i * (m + 1) + j] = 3;
      }
    }
    [prev, cur] = [cur, prev];
  }
  const out = Array(n).fill(-1);
  let i = n,
    j = m;
  while (i > 0 && j > 0) {
    const d = dir[i * (m + 1) + j];
    if (d === 1) {
      out[i - 1] = j - 1;
      i--;
      j--;
    } else if (d === 2) i--;
    else j--;
  }
  return out;
}

/** Share of a's residues aligned with the same residue in b. */
export function identity(a: string, b: string, map: number[]): number {
  if (!a.length) return 0;
  let same = 0;
  map.forEach((j, i) => {
    if (j >= 0 && a[i] === b[j]) same++;
  });
  return same / a.length;
}
