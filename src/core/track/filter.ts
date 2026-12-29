import { TRACKER, type TrackerConfig } from '../../config/tracker';
import { distanceM } from '../geo';
import type { CleanPoint, TrackEvent, TrackPoint } from './types';

/** Times when the recording was not running, from the pause, finish and interrupted events. */
export function pausedRanges(events: readonly TrackEvent[]): [number, number][] {
  const ranges: [number, number][] = [];
  let from: number | null = null;
  for (const e of events) {
    if (e.type === 'pause' || e.type === 'finish' || e.type === 'interrupted') from ??= e.t;
    else if ((e.type === 'resume' || e.type === 'start') && from !== null) {
      ranges.push([from, e.t]);
      from = null;
    }
  }
  return ranges;
}

function impliedSpeed(a: TrackPoint, b: TrackPoint): number {
  const slack = (a.acc + b.acc) / 2;
  const d = Math.max(0, distanceM(a.lon, a.lat, b.lon, b.lat) - slack);
  return d / Math.max(0.5, (b.t - a.t) / 1000);
}

/** Drops inaccurate fixes and impossible jumps, and marks the places where the track is not continuous. */
export function cleanPoints(raw: readonly TrackPoint[], events: readonly TrackEvent[] = [], cfg: TrackerConfig = TRACKER): CleanPoint[] {
  const pauses = pausedRanges(events);
  const out: CleanPoint[] = [];
  let rejected: TrackPoint[] = [];
  let pauseIndex = 0;

  const accept = (p: TrackPoint, forceGap: boolean): void => {
    const last = out[out.length - 1];
    let gap = forceGap;
    if (last) {
      while (pauseIndex < pauses.length && pauses[pauseIndex]![1] <= last.t) pauseIndex++;
      const pause = pauses[pauseIndex];
      if (pause && pause[0] >= last.t - 1000 && pause[1] <= p.t + 1000) gap = true;
      const moved = distanceM(last.lon, last.lat, p.lon, p.lat);
      if ((p.t - last.t) / 1000 > cfg.gapSeconds && moved > cfg.gapMinDistanceM) gap = true;
    } else gap = false;
    out.push({ ...p, gapBefore: gap });
  };

  for (const p of raw) {
    if (!(p.acc <= cfg.maxAccuracyM)) continue;
    const last = out[out.length - 1];
    if (!last) {
      accept(p, false);
      continue;
    }
    if (p.t <= last.t) continue;
    if (impliedSpeed(last, p) <= cfg.maxPlausibleSpeedMs) {
      rejected = [];
      accept(p, false);
      continue;
    }
    // A jump. Keep it aside: if the following fixes agree with it, the old place was the wrong one.
    const lastRejected = rejected[rejected.length - 1];
    if (lastRejected && impliedSpeed(lastRejected, p) > cfg.maxPlausibleSpeedMs) rejected = [];
    rejected.push(p);
    if (rejected.length >= cfg.jumpConfirmPoints) {
      rejected.forEach((q, i) => accept(q, i === 0));
      rejected = [];
    }
  }
  return out;
}

/** Splits the track into measured lines and the unmeasured gaps between them. */
export function splitAtGaps(points: readonly CleanPoint[]): { lines: CleanPoint[][]; gaps: [CleanPoint, CleanPoint][] } {
  const lines: CleanPoint[][] = [];
  const gaps: [CleanPoint, CleanPoint][] = [];
  points.forEach((p, i) => {
    if (i === 0 || p.gapBefore) {
      if (i > 0) gaps.push([points[i - 1]!, p]);
      lines.push([p]);
    } else lines[lines.length - 1]!.push(p);
  });
  return { lines, gaps };
}
