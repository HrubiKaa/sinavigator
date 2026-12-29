import type { TrackPoint } from '../src/core/track/types';
import type { Day } from '../src/core/track/types';
import type { TrackStore } from '../src/storage/db';

export const T0 = Date.UTC(2026, 11, 30, 8, 0, 0);
export const LAT0 = 47.37;
export const LON0 = 13.72;
const M_LAT = 1 / 111195;
const M_LON = M_LAT / Math.cos((LAT0 * Math.PI) / 180);

/** A fix at metres east/north of a fixed place, `s` seconds after the start. */
export function fix(s: number, east: number, north: number, extra: Partial<TrackPoint> = {}): TrackPoint {
  return { t: T0 + s * 1000, lat: LAT0 + north * M_LAT, lon: LON0 + east * M_LON, alt: null, acc: 5, speed: null, ...extra };
}

export function memoryStore(): TrackStore & { days: Map<string, Day>; points: Map<string, TrackPoint[]> } {
  const days = new Map<string, Day>();
  const points = new Map<string, TrackPoint[]>();
  return {
    days,
    points,
    saveDay: async (d) => void days.set(d.id, structuredClone(d)),
    getDay: async (id) => structuredClone(days.get(id)),
    listDays: async () => [...days.values()].map((d) => structuredClone(d)),
    addPoint: async (id, p) => void points.set(id, [...(points.get(id) ?? []), p]),
    getPoints: async (id) => [...(points.get(id) ?? [])],
  };
}
