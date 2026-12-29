import { TRACKER, type TrackerConfig } from '../../config/tracker';
import { distanceM } from '../geo';
import type { CleanPoint } from './types';

/** Speed at every fix in m/s: the GPS value if there is one, otherwise from the positions. */
export function speedsMs(points: readonly CleanPoint[], cfg: TrackerConfig = TRACKER): (number | null)[] {
  return points.map((p, i) => {
    if (p.speed !== null && p.speed >= 0 && p.speed <= cfg.maxPlausibleSpeedMs) return p.speed;
    let path = 0;
    for (let j = i; j > 0 && !points[j]!.gapBefore; j--) {
      const a = points[j - 1]!;
      const b = points[j]!;
      path += distanceM(a.lon, a.lat, b.lon, b.lat);
      const dt = (p.t - a.t) / 1000;
      if (dt >= cfg.derivedSpeedSeconds) return path / dt <= cfg.maxPlausibleSpeedMs ? path / dt : null;
    }
    return null;
  });
}

/** Highest speed held over several fixes in a row, so that one bad fix cannot set the record. */
export function topSpeedMs(points: readonly CleanPoint[], speeds: readonly (number | null)[], from = 0, to = points.length - 1, cfg: TrackerConfig = TRACKER): number | null {
  const n = cfg.topSpeedPoints;
  let best: number | null = null;
  for (let i = from + n - 1; i <= to; i++) {
    if ((points[i]!.t - points[i - n + 1]!.t) / 1000 > cfg.topSpeedWindowS) continue;
    let held = Infinity;
    for (let j = i - n + 1; j <= i; j++) {
      const s = speeds[j];
      if (s === null || s === undefined || (j > i - n + 1 && points[j]!.gapBefore)) {
        held = -1;
        break;
      }
      held = Math.min(held, s);
    }
    if (held >= 0 && (best === null || held > best)) best = held;
  }
  return best;
}
