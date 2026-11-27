type Point = [number, number];
type Box = readonly [number, number, number, number];
type Target = { kind: 'atom' | 'rim' | 'bond' | 'electron'; point: Point };

export function arrowDock(
  pointer: Point,
  atoms: readonly { point: Point; box?: Box }[],
  bonds: readonly { ends: [Point, Point] }[],
  electrons: readonly Point[],
  padding: number,
  hit: number,
  free = false,
): Target | undefined {
  if (free) return;
  const [x, y] = pointer;
  const distance = ([a, b]: Point) => Math.hypot(a - x, b - y);
  const closeElectron = electrons.map(point => ({ point, d: distance(point) })).sort((a, b) => a.d - b.d)[0];
  if (closeElectron && closeElectron.d <= hit * 0.65) return { kind: 'electron', point: closeElectron.point };
  const closeAtom = atoms.map(atom => ({ atom, d: distance(atom.point) })).sort((a, b) => a.d - b.d)[0];
  if (closeAtom && closeAtom.d <= hit * 0.65) return { kind: 'atom', point: closeAtom.atom.point };
  let rim: { point: Point; distance: number } | undefined;
  for (const {
    point: [a, b],
    box,
  } of atoms) {
    if (!box) continue;
    const dx = x - a,
      dy = y - b,
      dist = Math.hypot(dx, dy);
    if (!dist) continue;
    const sx = dx >= 0 ? box[2] + padding - a : a - box[0] + padding;
    const sy = dy >= 0 ? box[3] + padding - b : b - box[1] + padding;
    const factor = Math.min(
      dx ? Math.max(padding, sx) / Math.abs(dx) : Infinity,
      dy ? Math.max(padding, sy) / Math.abs(dy) : Infinity,
    );
    const point: Point = [a + dx * factor, b + dy * factor];
    const d = distance(point);
    if (d <= hit && (!rim || d < rim.distance)) rim = { point, distance: d };
  }
  let bond: { point: Point; distance: number } | undefined;
  for (const {
    ends: [[a, b], [c, d]],
  } of bonds) {
    const ux = c - a,
      uy = d - b,
      square = ux * ux + uy * uy;
    if (square < 1e-8) continue;
    const t = ((x - a) * ux + (y - b) * uy) / square;
    if (t < 0.2 || t > 0.8) continue;
    const dist = Math.hypot(x - a - t * ux, y - b - t * uy);
    if (dist <= hit && (!bond || dist < bond.distance)) bond = { point: [(a + c) / 2, (b + d) / 2], distance: dist };
  }
  if (bond && (!rim || bond.distance + hit * 0.2 < rim.distance)) return { kind: 'bond', point: bond.point };
  if (rim) return { kind: 'rim', point: rim.point };
}
