import { distanceM, type LonLat } from './geo';

const CX = 0.0015;
const CY = 0.001;
const RAD = Math.PI / 180;
const M = 6371008.8 * RAD;

export type IndexedLine<T> = { info: T; line: readonly LonLat[]; length: number; startAt: number[] };
export type Near = { item: number; distance: number; along: number; index: number; fraction: number };

/** Finds the lines close to a place quickly, with a simple grid of about 110 m cells. */
export class LineIndex<T> {
  readonly items: IndexedLine<T>[];
  private readonly cells = new Map<number, [number, number][]>();

  constructor(lines: { info: T; line: readonly LonLat[] }[]) {
    this.items = lines.map(({ info, line }, item) => {
      const startAt = [0];
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b] = [line[i]!, line[i + 1]!];
        startAt.push(startAt[i]! + distanceM(a[0], a[1], b[0], b[1]));
        for (let x = Math.floor(Math.min(a[0], b[0]) / CX); x <= Math.floor(Math.max(a[0], b[0]) / CX); x++) {
          for (let y = Math.floor(Math.min(a[1], b[1]) / CY); y <= Math.floor(Math.max(a[1], b[1]) / CY); y++) {
            const key = x * 1e6 + y;
            const cell = this.cells.get(key);
            if (cell) cell.push([item, i]);
            else this.cells.set(key, [[item, i]]);
          }
        }
      }
      return { info, line, startAt, length: startAt[startAt.length - 1]! };
    });
  }

  /** The closest place on every line within the radius, closest line first. */
  near(lon: number, lat: number, radius: number): Near[] {
    const kx = Math.cos(lat * RAD) * M;
    const best = new Map<number, Near>();
    const [rx, ry] = [radius / kx, radius / M];
    for (let x = Math.floor((lon - rx) / CX); x <= Math.floor((lon + rx) / CX); x++) {
      for (let y = Math.floor((lat - ry) / CY); y <= Math.floor((lat + ry) / CY); y++) {
        for (const [item, i] of this.cells.get(x * 1e6 + y) ?? []) {
          const { line, startAt } = this.items[item]!;
          const [a, b] = [line[i]!, line[i + 1]!];
          const [ax, ay] = [(a[0] - lon) * kx, (a[1] - lat) * M];
          const [dx, dy] = [(b[0] - a[0]) * kx, (b[1] - a[1]) * M];
          const n = dx * dx + dy * dy;
          const f = n === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n));
          const distance = Math.hypot(ax + f * dx, ay + f * dy);
          if (distance <= radius && distance < (best.get(item)?.distance ?? Infinity)) {
            best.set(item, { item, distance, index: i, fraction: f, along: startAt[i]! + f * (startAt[i + 1]! - startAt[i]!) });
          }
        }
      }
    }
    return [...best.values()].sort((p, q) => p.distance - q.distance);
  }
}
