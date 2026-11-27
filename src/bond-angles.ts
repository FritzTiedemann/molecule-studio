export type Angle = { a: number; vertex: number; b: number; degrees: number };
type Point = readonly number[];
type Geometry = { atoms: readonly { location: Point }[]; bonds: readonly { atoms: readonly number[] }[] };
const rad = Math.PI / 180;

export function signedAngle(a: Point, vertex: Point, b: Point) {
  const ux = a[0] - vertex[0],
    uy = a[1] - vertex[1],
    vx = b[0] - vertex[0],
    vy = b[1] - vertex[1];
  if (Math.hypot(ux, uy) < 1e-6 || Math.hypot(vx, vy) < 1e-6) return NaN;
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) / rad;
}

export function bondAngle(m: Geometry, first: number, second: number): Angle | undefined {
  const left = m.bonds[first]?.atoms,
    right = m.bonds[second]?.atoms;
  if (!left || !right || first === second) return;
  const vertex = left.find(i => right.includes(i)),
    a = left.find(i => i !== vertex),
    b = right.find(i => i !== vertex);
  if (vertex === undefined || a === undefined || b === undefined || a === b) return;
  const degrees = Math.abs(signedAngle(m.atoms[a].location, m.atoms[vertex].location, m.atoms[b].location));
  if (Number.isFinite(degrees)) return { a, vertex, b, degrees };
}

function adjacency(m: Geometry) {
  const links = new Map<number, number[]>();
  for (const {
    atoms: [a, b],
  } of m.bonds) {
    const x = links.get(a) ?? [],
      y = links.get(b) ?? [];
    x.push(b);
    y.push(a);
    links.set(a, x);
    links.set(b, y);
  }
  return links;
}

function rotatePoint(m: Geometry, { a, vertex, b }: Angle, degrees: number) {
  const center = m.atoms[vertex].location,
    original = signedAngle(m.atoms[a].location, center, m.atoms[b].location);
  const delta = ((original < 0 ? -degrees : degrees) - original) * rad;
  const cos = Math.cos(delta),
    sin = Math.sin(delta);
  return (p: Point): [number, number, number] => {
    const x = p[0] - center[0],
      y = p[1] - center[1];
    return [center[0] + x * cos - y * sin, center[1] + x * sin + y * cos, p[2] ?? 0];
  };
}

export function rotationFor(m: Geometry, angle: Angle, degrees: number) {
  const links = adjacency(m),
    { a, vertex, b } = angle,
    branch = new Set([b]);
  for (const i of branch)
    for (const j of links.get(i) ?? []) {
      if (j === vertex) {
        if (i !== b) return;
        continue;
      }
      if (j === a) return;
      branch.add(j);
    }
  return { branch, location: rotatePoint(m, angle, degrees) };
}

const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const area = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function crosses(a: Point, b: Point, c: Point, d: Point) {
  return area(a, b, c) * area(a, b, d) < -1e-9 && area(c, d, a) * area(c, d, b) < -1e-9;
}

export function ringAnglePositions(
  m: Geometry,
  angle: Angle,
  degrees: number,
): Map<number, [number, number, number]> | undefined {
  const { a, vertex, b } = angle,
    links = adjacency(m);
  const c = links.get(b)?.find(i => i !== vertex),
    d = c === undefined ? undefined : links.get(c)?.find(i => i !== b);
  // Moving these two vertices leaves every other atom and every other bond length fixed.
  if (
    c === undefined ||
    d === undefined ||
    c === a ||
    d === vertex ||
    links.get(b)?.length !== 2 ||
    links.get(c)?.length !== 2
  )
    return;
  const old = m.atoms.map(atom => atom.location);
  const next = rotatePoint(m, angle, degrees)(old[b]),
    anchor = old[d];
  const r = length(old[b], old[c]),
    s = length(old[c], anchor),
    distance = length(next, anchor);
  if (distance < 1e-6 || distance > r + s || distance < Math.abs(r - s)) return;
  const along = (r * r - s * s + distance * distance) / (2 * distance),
    height = Math.sqrt(Math.max(0, r * r - along * along));
  const ux = (anchor[0] - next[0]) / distance,
    uy = (anchor[1] - next[1]) / distance;
  const positions = [height, -height]
    .map((normal): [number, number, number] => [
      next[0] + ux * along - uy * normal,
      next[1] + uy * along + ux * normal,
      old[c][2] ?? 0,
    ])
    .sort((x, y) => length(x, old[c]) - length(y, old[c]));
  const moved = new Set([b, c]);
  for (const p of positions) {
    if (area(old[b], old[c], anchor) * area(next, p, anchor) <= 0) continue;
    const changes = new Map([
      [b, next],
      [c, p],
    ]);
    const at = (i: number) => changes.get(i) ?? old[i];
    const clashes = m.bonds.some(
      ({ atoms: [i, j] }) =>
        (moved.has(i) || moved.has(j)) &&
        m.bonds.some(
          ({ atoms: [k, l] }) =>
            i !== k &&
            i !== l &&
            j !== k &&
            j !== l &&
            crosses(at(i), at(j), at(k), at(l)) &&
            !crosses(old[i], old[j], old[k], old[l]),
        ),
    );
    if (!clashes) return changes;
  }
}

export function changedAngle(m: Geometry, locks: readonly Angle[]) {
  return locks.some(({ a, vertex, b, degrees }) => {
    if (![a, vertex, b].every(i => m.atoms[i])) return false;
    const actual = Math.abs(signedAngle(m.atoms[a].location, m.atoms[vertex].location, m.atoms[b].location));
    return !Number.isFinite(actual) || Math.abs(actual - degrees) > 0.1;
  });
}

export type LengthLock = { bond: number; length: number };
type Location = [number, number, number];

export function changeBondLength(m: Geometry, index: number, target: number) {
  const ends = m.bonds[index]?.atoms;
  if (!ends || !Number.isFinite(target) || target <= 0) return;
  const [a, b] = ends,
    branch = new Set([b]),
    links = adjacency(m);
  for (const i of branch)
    for (const j of links.get(i) ?? []) {
      if (i === b && j === a) continue;
      branch.add(j);
    }
  if (branch.has(a)) return;
  const p = m.atoms[a].location,
    q = m.atoms[b].location,
    d = length(p, q);
  if (d < 1e-6) return;
  const factor = target / d - 1;
  return m.atoms.map((atom, i): Location | undefined =>
    branch.has(i)
      ? [atom.location[0] + (q[0] - p[0]) * factor, atom.location[1] + (q[1] - p[1]) * factor, atom.location[2] ?? 0]
      : undefined,
  );
}

export function applyLayoutLocks<T extends Geometry>(
  original: T,
  laid: T,
  angles: readonly Angle[],
  lengths: readonly LengthLock[],
): T {
  if (!angles.length && !lengths.length) return laid;
  const points = laid.atoms.map(({ location: p }): Location => [p[0], p[1], p[2] ?? 0]);
  const old = original.atoms.map(a => a.location);
  const links = adjacency(original),
    seen = new Set<number>();
  for (const anchor of points.keys()) {
    if (seen.has(anchor)) continue;
    const group = new Set([anchor]);
    for (const i of group) {
      seen.add(i);
      for (const j of links.get(i) ?? []) group.add(j);
    }
    const lockedAngles = angles.filter(
      a => group.has(a.vertex) && links.get(a.vertex)?.includes(a.a) && links.get(a.vertex)?.includes(a.b),
    );
    const lockedLengths = lengths.filter(b => group.has(original.bonds[b.bond]?.atoms[0]));
    if (!lockedAngles.length && !lockedLengths.length) continue;
    const edges = original.bonds.flatMap(({ atoms: [a, b] }, index) =>
      group.has(a)
        ? [
            {
              a,
              b,
              value: lockedLengths.find(l => l.bond === index)?.length ?? length(points[a], points[b]),
              locked: lockedLengths.some(l => l.bond === index),
            },
          ]
        : [],
    );
    const values = lockedAngles.map(a => ({ ...a, sign: signedAngle(old[a.a], old[a.vertex], old[a.b]) < 0 ? -1 : 1 }));
    for (let round = 0; round < 100; round++) {
      for (const { a, b, value, locked } of edges) {
        const p = points[a],
          q = points[b],
          d = length(p, q);
        if (d < 1e-8) continue;
        const s = ((d - value) / d) * (locked ? 0.5 : 0.18),
          dx = (q[0] - p[0]) * s,
          dy = (q[1] - p[1]) * s;
        p[0] += dx;
        p[1] += dy;
        q[0] -= dx;
        q[1] -= dy;
      }
      for (const { a, vertex, b, degrees, sign } of values) {
        const p = points[a],
          o = points[vertex],
          q = points[b],
          ux = p[0] - o[0],
          uy = p[1] - o[1],
          vx = q[0] - o[0],
          vy = q[1] - o[1];
        const u = ux * ux + uy * uy,
          v = vx * vx + vy * vy;
        if (u < 1e-9 || v < 1e-9) continue;
        const left = [uy / u, -ux / u],
          right = [-vy / v, vx / v],
          middle = [-left[0] - right[0], -left[1] - right[1]];
        const actual = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const delta = Math.atan2(Math.sin(sign * degrees * rad - actual), Math.cos(sign * degrees * rad - actual));
        const gradient = [left, middle, right],
          factor = delta / gradient.flat().reduce((sum, x) => sum + x * x, 0);
        [p, o, q].forEach((point, i) => {
          point[0] += factor * gradient[i][0];
          point[1] += factor * gradient[i][1];
        });
      }
    }
    const invalid =
      values.some(({ a, vertex, b, degrees }) => {
        const actual = signedAngle(points[a], points[vertex], points[b]);
        return !Number.isFinite(actual) || Math.abs(Math.abs(actual) - degrees) > 0.15;
      }) || edges.some(({ a, b, value, locked }) => locked && Math.abs(length(points[a], points[b]) - value) > 0.002);
    const collided = edges.some(({ a, b }, i) =>
      edges
        .slice(i + 1)
        .some(
          ({ a: c, b: d }) =>
            a !== c &&
            a !== d &&
            b !== c &&
            b !== d &&
            crosses(points[a], points[b], points[c], points[d]) &&
            !crosses(old[a], old[b], old[c], old[d]),
        ),
    );
    if (invalid || collided) for (const i of group) points[i] = [old[i][0], old[i][1], old[i][2] ?? 0];
  }
  return { ...laid, atoms: laid.atoms.map((a, i) => ({ ...a, location: points[i] })) };
}

export function angleArc(m: Geometry, angle: Angle, scale: number) {
  const { a, vertex, b, degrees } = angle,
    p = m.atoms[a]?.location,
    c = m.atoms[vertex]?.location,
    q = m.atoms[b]?.location;
  if (!p || !c || !q) return;
  const start = Math.atan2(p[1] - c[1], p[0] - c[0]),
    sweep = signedAngle(p, c, q) * rad;
  if (!Number.isFinite(sweep) || Math.abs(sweep) < 0.001) return;
  const radius = Math.min(length(p, c), length(q, c)) * 0.34;
  const at = (t: number, d = 1) => [
    (c[0] + Math.cos(start + sweep * t) * radius * d) * scale,
    -(c[1] + Math.sin(start + sweep * t) * radius * d) * scale,
  ];
  return {
    path:
      'M' +
      at(0).join(' ') +
      ' A' +
      radius * scale +
      ' ' +
      radius * scale +
      ' 0 0 ' +
      (sweep < 0 ? 1 : 0) +
      ' ' +
      at(1).join(' '),
    text: at(0.5, 1.6),
    degrees,
  };
}

export function continuousTurn(previous: number, accumulated: number, next: number) {
  return accumulated + ((next - previous + 540) % 360) - 180;
}
