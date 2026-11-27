type Point = { x: number; y: number; z: number };
type Volume = {
  origin: Point;
  unit: Point;
  size: Point;
  matrix?: unknown;
  data: Float32Array;
  getVal: (x: number, y: number, z: number) => number;
};

export function interpolatePotential(volume: Volume) {
  if (volume.matrix) return;
  const { origin, unit, size, data } = volume;
  const xy = size.y * size.z;
  volume.getVal = (x, y, z) => {
    const i = (x - origin.x) / unit.x,
      j = (y - origin.y) / unit.y,
      k = (z - origin.z) / unit.z;
    const a = Math.floor(i),
      b = Math.floor(j),
      c = Math.floor(k);
    if (a < 0 || b < 0 || c < 0 || a >= size.x - 1 || b >= size.y - 1 || c >= size.z - 1) return 0;
    const u = i - a,
      v = j - b,
      w = k - c,
      p = a * xy + b * size.z + c;
    const mix = (index: number) => data[index] * (1 - w) + data[index + 1] * w;
    return (1 - u) * ((1 - v) * mix(p) + v * mix(p + size.z)) + u * ((1 - v) * mix(p + xy) + v * mix(p + xy + size.z));
  };
}

export function potentialPalette(limits: number[], colors: string[], zeroAtWhite: boolean) {
  const [low, high] = limits;
  const stops = colors.map((hex, index) => {
    const offset = zeroAtWhite && index === 1 ? -low / (high - low) : index / (colors.length - 1);
    return { hex, offset, rgb: [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)) };
  });
  return {
    css: 'linear-gradient(90deg,' + stops.map(({ hex, offset }) => hex + ' ' + offset * 100 + '%').join(',') + ')',
    range: () => [low, high],
    valueToHex: (value: number) => {
      if (!Number.isFinite(value)) return 0xffffff;
      const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
      const end = stops.findIndex((stop, index) => index > 0 && t <= stop.offset);
      const a = stops[end - 1],
        b = stops[end],
        fraction = (t - a.offset) / (b.offset - a.offset);
      return a.rgb.reduce((hex, channel, i) => (hex << 8) + Math.round(channel + (b.rgb[i] - channel) * fraction), 0);
    },
  };
}
