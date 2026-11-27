type Point = [number, number];

/** Find the outermost point on a ray where the mark still touches the glyph. */
export function contourAnchor(
  atom: Point,
  outline: readonly Point[],
  degrees: number,
  halfSize: Point,
  gap: number,
  shape: 'circle' | 'box' = 'box',
  emptyRadius = 0,
): Point {
  const angle = (-degrees * Math.PI) / 180;
  const ux = Math.cos(angle),
    uy = Math.sin(angle);
  const hx = halfSize[0] + gap,
    hy = halfSize[1] + gap;
  const limit = (x: number, y: number) => {
    if (shape === 'circle') {
      const across = x * uy - y * ux;
      return Math.abs(across) > hx ? 0 : x * ux + y * uy + Math.sqrt(hx * hx - across * across);
    }
    if ((Math.abs(ux) < 1e-8 && Math.abs(x) > hx) || (Math.abs(uy) < 1e-8 && Math.abs(y) > hy)) return 0;
    const a = Math.abs(ux) < 1e-8 ? -Infinity : (x - Math.sign(ux) * hx) / ux;
    const b = Math.abs(uy) < 1e-8 ? -Infinity : (y - Math.sign(uy) * hy) / uy;
    const c = Math.abs(ux) < 1e-8 ? Infinity : (x + Math.sign(ux) * hx) / ux;
    const d = Math.abs(uy) < 1e-8 ? Infinity : (y + Math.sign(uy) * hy) / uy;
    const end = Math.min(c, d);
    return end >= Math.max(0, a, b) ? end : 0;
  };
  let radius = limit(0, 0) + (outline.length ? 0 : emptyRadius);
  for (const [x, y] of outline) radius = Math.max(radius, limit(x - atom[0], y - atom[1]));
  return [atom[0] + ux * radius, atom[1] + uy * radius];
}

/** Keep the previous direction when the pointer is over the centre of the atom. */
export function contourAngle(center: Point, point: Point, previous: number, step: number): number {
  const [x, y] = [point[0] - center[0], point[1] - center[1]];
  if (Math.hypot(x, y) < 1e-4) return previous;
  return Math.round((Math.atan2(y, x) * 180) / Math.PI / step) * step;
}
