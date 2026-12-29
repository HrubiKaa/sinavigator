import { ANALYSIS, type AnalysisConfig } from '../../config/analysis';
import { pisteLabel, type SkiArea } from '../skiArea';
import { cleanPoints } from './filter';
import { type Edit, numberRuns } from './runs';
import { pathM, type PisteAt, pisteFinder, type Segment, segmentTrack, smoothAltitude } from './segment';
import { speedsMs, topSpeedMs } from './speed';
import type { CleanPoint, TrackEvent, TrackPoint } from './types';
import { descentM } from './zigzag';

export type RunStats = { number: number; start: number; end: number; seconds: number; distanceM: number; dropM: number | null; avgMs: number; topMs: number | null; pistes: string[]; incomplete: boolean; from: number; to: number };
export type LiftStats = { name: string | null; start: number; end: number; seconds: number; waitSeconds: number | null; direction: 'up' | 'down'; uncertain: boolean };
export type DaySummary = { runs: number; lifts: number; distanceM: number; dropM: number; topMs: number | null; skiSeconds: number; liftSeconds: number; restSeconds: number; otherSeconds: number; queueSeconds: number; missingSeconds: number };
export type DayAnalysis = { points: CleanPoint[]; segments: Segment[]; runs: RunStats[]; lifts: LiftStats[]; summary: DaySummary };

function pistesOf(points: readonly CleanPoint[], pieces: readonly Segment[], area: SkiArea, pisteAt: PisteAt, cfg: AnalysisConfig): string[] {
  const length = new Map<string, number>();
  for (const s of pieces) {
    for (let i = s.from + 1; i <= s.to; i++) {
      if (points[i]!.gapBefore) continue;
      const near = pisteAt(i);
      const label = near && near.distance <= cfg.slopeRadiusM ? pisteLabel(area.pistes.items[near.item]!.info) : null;
      if (label) length.set(label, (length.get(label) ?? 0) + pathM(points, i - 1, i));
    }
  }
  return [...length].filter(([, m]) => m >= cfg.slopeMinLengthM).map(([label]) => label);
}

/** Everything about a day, calculated from the raw fixes. Lift rides never count into the skiing numbers. */
export function analyzeDay(raw: readonly TrackPoint[], events: readonly TrackEvent[], edits: readonly Edit[], area: SkiArea | null, cfg: AnalysisConfig = ANALYSIS): DayAnalysis {
  const points = cleanPoints(raw, events);
  const alt = smoothAltitude(points, cfg);
  const pisteAt = area && pisteFinder(points, area, cfg);
  const segments = numberRuns(segmentTrack(points, alt, area, events, cfg, pisteAt), points, edits);
  const speeds = speedsMs(points);

  /** Seconds of a segment, split into measured time and gaps. */
  const time = (s: Segment): [number, number] => {
    let [measured, missing] = [0, 0];
    for (let i = s.from + 1; i <= s.to; i++) {
      const dt = (points[i]!.t - points[i - 1]!.t) / 1000;
      if (points[i]!.gapBefore) missing += dt;
      else measured += dt;
    }
    return [measured, missing];
  };

  const runs: RunStats[] = [];
  for (const number of new Set(segments.flatMap((s) => s.run ?? []))) {
    const pieces = segments.filter((s) => s.run === number);
    let [seconds, distance, drop, incomplete] = [0, 0, 0, false];
    let top: number | null = null;
    for (const s of pieces) {
      seconds += time(s)[0];
      distance += pathM(points, s.from, s.to, true);
      // Split at gaps, so that metres which were not measured are not counted.
      let a = s.from;
      for (let i = s.from + 1; i <= s.to + 1; i++) {
        if (i <= s.to && !points[i]!.gapBefore) continue;
        if (alt) drop += descentM(alt, a, i - 1, cfg.verticalNoiseM);
        if (i <= s.to) incomplete = true;
        a = i;
      }
      const t = topSpeedMs(points, speeds, s.from, s.to);
      if (t !== null && (top === null || t > top)) top = t;
    }
    const [from, to] = [pieces[0]!.from, pieces[pieces.length - 1]!.to];
    runs.push({ number, start: points[from]!.t, end: points[to]!.t, seconds, distanceM: distance, dropM: alt ? drop : null, avgMs: seconds ? distance / seconds : 0, topMs: top, pistes: area && pisteAt ? pistesOf(points, pieces, area, pisteAt, cfg) : [], incomplete, from, to });
  }

  const lifts: LiftStats[] = segments.filter((s) => s.type === 'lift').map((s) => {
    const [start, end] = [points[s.from]!.t, points[s.to]!.t];
    // The last "At the lift" before the ride started, if no other ride came in between.
    const on = events.filter((e) => e.type === 'onLift' && e.t <= end && e.t >= start - cfg.maxQueueS * 1000).at(-1);
    const boarded = on ? Math.min(on.t, start) : start;
    const at = events.filter((e) => e.type === 'atLift' && e.t <= boarded).at(-1);
    const other = at && segments.some((q) => q.type === 'lift' && q !== s && points[q.from]!.t > at.t && q.to <= s.from);
    const wait = at && !other ? (boarded - at.t) / 1000 : null;
    return { name: s.liftName ?? null, start, end, seconds: (end - start) / 1000, waitSeconds: wait !== null && wait <= cfg.maxQueueS ? wait : null, direction: s.direction ?? 'up', uncertain: s.uncertain };
  });

  const sum = (type: Segment['type'], part: 0 | 1 = 0): number => segments.filter((s) => s.type === type).reduce((n, s) => n + time(s)[part], 0);
  const summary: DaySummary = {
    runs: runs.length,
    lifts: lifts.length,
    distanceM: runs.reduce((n, r) => n + r.distanceM, 0),
    dropM: runs.reduce((n, r) => n + (r.dropM ?? 0), 0),
    topMs: runs.reduce<number | null>((m, r) => (r.topMs !== null && (m === null || r.topMs > m) ? r.topMs : m), null),
    skiSeconds: sum('run'),
    liftSeconds: lifts.reduce((n, l) => n + l.seconds, 0),
    restSeconds: sum('rest'),
    otherSeconds: sum('other'),
    queueSeconds: lifts.reduce((n, l) => n + (l.waitSeconds ?? 0), 0),
    missingSeconds: sum('run', 1) + sum('rest', 1) + sum('other', 1),
  };
  return { points, segments, runs, lifts, summary };
}

/** Ski seasons run from September to August: 2026-12-30 belongs to 2026/27. */
export function seasonOf(dayId: string): string {
  const [y, m] = dayId.split('-').map(Number) as [number, number];
  const start = m >= 9 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}
