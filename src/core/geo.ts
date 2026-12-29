export type LonLat = readonly [number, number, ...number[]];

const R = 6371008.8;
const RAD = Math.PI / 180;

export function distanceM(aLon: number, aLat: number, bLon: number, bLat: number): number {
  const dLat = (bLat - aLat) * RAD;
  const dLon = (bLon - aLon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthM(line: readonly LonLat[]): number {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distanceM(line[i - 1]![0], line[i - 1]![1], line[i]![0], line[i]![1]);
  return sum;
}

export type Projection = {
  /** Distance from the line in metres. */
  distance: number;
  /** Index of the line piece and position on it (0..1). */
  index: number;
  fraction: number;
  /** Metres from the start of the line. */
  along: number;
  lon: number;
  lat: number;
};

/** Closest place on a line. Flat-earth maths, fine for distances of a few kilometres. */
export function projectToLine(lon: number, lat: number, line: readonly LonLat[]): Projection {
  const kx = Math.cos(lat * RAD) * R * RAD;
  const ky = R * RAD;
  let best: Projection = { distance: Infinity, index: 0, fraction: 0, along: 0, lon, lat };
  let along = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const ax = (a[0] - lon) * kx;
    const ay = (a[1] - lat) * ky;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * ky;
    const len2 = dx * dx + dy * dy;
    const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const d = Math.hypot(ax + f * dx, ay + f * dy);
    const len = Math.sqrt(len2);
    if (d < best.distance) {
      best = { distance: d, index: i, fraction: f, along: along + f * len, lon: a[0] + f * (b[0] - a[0]), lat: a[1] + f * (b[1] - a[1]) };
    }
    along += len;
  }
  return best;
}

/** Ring of a circle, used for the GPS accuracy area. */
export function circleRing(lon: number, lat: number, radiusM: number, steps = 40): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lon + (radiusM * Math.cos(a)) / (R * RAD * Math.cos(lat * RAD)), lat + (radiusM * Math.sin(a)) / (R * RAD)]);
  }
  return ring;
}
