import { readFileSync } from 'node:fs';
import { distanceM, type LonLat } from '../src/core/geo';
import { type FeatureFile, SkiArea } from '../src/core/skiArea';
import type { TrackEvent, TrackPoint } from '../src/core/track/types';
import { fix, T0 } from './helpers';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../public/data/${name}.geojson`, import.meta.url), 'utf8')) as FeatureFile;
export const realArea = (): SkiArea => new SkiArea(load('pistes'), load('lifts'), load('places'));

/** Place on a flat test hill: metres east, metres north, altitude. */
export type P = [number, number, number];
export const ll = ([e, n, z]: P): LonLat => {
  const f = fix(0, e, n);
  return [f.lon, f.lat, z];
};

/** One straight lift of 1500 m with 500 m rise, and a winding slope next to it. */
export const LIFT: P[] = [[0, 0, 1300], [0, 1500, 1800]];
export const SLOPE: P[] = [[0, 1500, 1800], [250, 1400, 1760], [300, 1000, 1630], [150, 700, 1530], [300, 350, 1410], [80, 60, 1318], [0, 0, 1300]];
export const testArea = (): SkiArea => {
  const feature = (properties: object, line: P[]) => ({ properties, geometry: { coordinates: line.map(ll) } });
  return new SkiArea(
    { features: [feature({ id: 's1', name: 'Test slope', ref: '1', difficulty: 'easy', kind: 'piste' }, SLOPE)] },
    { features: [feature({ id: 'l1', name: 'Test lift', type: 'chair_lift', duration: null }, LIFT)] },
  );
};

/** Produces one GPS fix per second with realistic noise. The noise is always the same, so tests are repeatable. */
export class Sim {
  readonly points: TrackPoint[] = [];
  readonly events: TrackEvent[] = [];
  t = T0;
  private at: LonLat;
  private seed: number;
  private drift: [number, number, number] = [0, 0, 0];
  private readonly noise: number;

  constructor(start: LonLat, { seed = 1, noise = 1 } = {}) {
    this.at = start;
    this.seed = seed;
    this.noise = noise;
  }

  private random(): number {
    this.seed = (this.seed * 1103515245 + 12345) % 2147483648;
    return this.seed / 2147483648 - 0.5;
  }

  private emit(speed: number | null): void {
    // GPS errors change slowly: position a few metres, altitude more.
    this.drift = [this.drift[0] * 0.95 + this.random() * 2, this.drift[1] * 0.95 + this.random() * 2, this.drift[2] * 0.97 + this.random() * 3];
    const [x, y, z] = this.drift.map((d) => d * this.noise) as [number, number, number];
    this.points.push({ t: this.t, lon: this.at[0] + x / 75300, lat: this.at[1] + y / 111195, alt: (this.at[2] ?? 1500) + z, acc: 5 + Math.abs(x), speed: speed === null ? null : Math.max(0, speed + this.random() * 0.6 * this.noise) });
  }

  event(type: TrackEvent['type']): this {
    this.events.push({ t: this.t, type });
    return this;
  }

  /** Moves along a line. `speed` in m/s, `wave` makes it uneven like real skiing. */
  move(line: readonly LonLat[], speed: number, { wave = 0, silent = false } = {}): this {
    let i = 0;
    let [a, b] = [this.at, line[0]!];
    let done = 0;
    for (let s = 0; i < line.length; s++) {
      const v = speed * (1 + wave * Math.sin(s / 7));
      done += v;
      let len = distanceM(a[0], a[1], b[0], b[1]);
      while (done >= len && i < line.length) {
        done -= len;
        i++;
        [a, b] = [b, line[Math.min(i, line.length - 1)]!];
        len = distanceM(a[0], a[1], b[0], b[1]);
      }
      const f = len ? Math.min(1, done / len) : 0;
      const z = (k: LonLat): number => k[2] ?? 1500;
      this.at = i >= line.length ? line[line.length - 1]! : [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), z(a) + f * (z(b) - z(a))];
      this.t += 1000;
      if (!silent) this.emit(v);
    }
    return this;
  }
  lift = (line: readonly LonLat[], speed = 5, silent = false): this => this.move(line, speed, { silent });
  ski = (line: readonly LonLat[], speed = 9): this => this.move(line, speed, { wave: 0.4 });
  rest(s: number): this {
    for (let i = 0; i < s; i++) {
      this.t += 1000;
      this.emit(0.1);
    }
    return this;
  }
  /** One wrong fix far away. */
  jump(east: number, north: number): this {
    this.t += 1000;
    const p = this.points.at(-1)!;
    this.points.push({ ...p, t: this.t, lon: p.lon + east / 75300, lat: p.lat + north / 111195, speed: 40 });
    return this;
  }
}
