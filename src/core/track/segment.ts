import { ANALYSIS, type AnalysisConfig } from '../../config/analysis';
import { TRACKER } from '../../config/tracker';
import { distanceM } from '../geo';
import type { Near } from '../lineIndex';
import type { SkiArea } from '../skiArea';
import type { CleanPoint, TrackEvent } from './types';
import { turningPoints } from './zigzag';

export type SegmentType = 'run' | 'lift' | 'rest' | 'other';
/** Part of the day between two fixes (indexes of the clean points). Neighbours share their border fix. */
export type Segment = {
  type: SegmentType;
  from: number;
  to: number;
  /** Not measured directly, for example a lift ride during lost signal. */
  uncertain: boolean;
  liftId?: string | null;
  liftName?: string | null;
  direction?: 'up' | 'down';
  /** Pieces of the same run share this number. */
  run?: number;
};

const seconds = (p: readonly CleanPoint[], a: number, b: number): number => (p[b]!.t - p[a]!.t) / 1000;
const between = (p: readonly CleanPoint[], a: number, b: number): number => distanceM(p[a]!.lon, p[a]!.lat, p[b]!.lon, p[b]!.lat);
const isGap = (p: readonly CleanPoint[], i: number): boolean => p[i]!.gapBefore || seconds(p, i - 1, i) > TRACKER.gapSeconds;

export function pathM(p: readonly CleanPoint[], a: number, b: number, skipGaps = false): number {
  let sum = 0;
  for (let i = a + 1; i <= b; i++) if (!skipGaps || !p[i]!.gapBefore) sum += between(p, i - 1, i);
  return sum;
}

/** Median of 5, then an average over time. Null if the phone gave no usable altitude. */
export function smoothAltitude(p: readonly CleanPoint[], cfg: AnalysisConfig = ANALYSIS): Float64Array | null {
  const known: number[] = [];
  p.forEach((q, i) => {
    if (q.alt !== null) known.push(i);
  });
  if (known.length < 2 || known.length < p.length * 0.3) return null;
  const raw = new Float64Array(p.length);
  let k = 0;
  for (let i = 0; i < p.length; i++) {
    while (k + 1 < known.length && known[k + 1]! <= i) k++;
    const [a, b] = [known[k]!, known[Math.min(k + 1, known.length - 1)]!];
    const f = b === a ? 0 : Math.max(0, Math.min(1, (p[i]!.t - p[a]!.t) / (p[b]!.t - p[a]!.t || 1)));
    raw[i] = p[a]!.alt! + f * (p[b]!.alt! - p[a]!.alt!);
  }
  const med = raw.map((_, i) => {
    const w = Array.from(raw.subarray(Math.max(0, i - 2), i + 3)).sort((x, y) => x - y);
    return i < 2 || i > raw.length - 3 ? raw[i]! : w[Math.floor(w.length / 2)]!;
  });
  const out = new Float64Array(p.length);
  let [lo, hi, sum] = [0, 0, 0];
  const w = cfg.altitudeSmoothS * 1000;
  for (let i = 0; i < p.length; i++) {
    while (hi < p.length && p[hi]!.t <= p[i]!.t + w) sum += med[hi++]!;
    while (p[lo]!.t < p[i]!.t - w) sum -= med[lo++]!;
    out[i] = sum / (hi - lo);
  }
  return out;
}

type Ride = { lift: number; from: number; to: number; direction: 'up' | 'down'; uncertain: boolean; score: number };

/** Lift rides that follow the line of a known lift. */
function knownLiftRides(p: readonly CleanPoint[], alt: Float64Array | null, area: SkiArea, cfg: AnalysisConfig): Ride[] {
  const hits = new Map<number, { i: number; along: number; distance: number }[]>();
  p.forEach((q, i) => {
    for (const n of area.lifts.near(q.lon, q.lat, cfg.liftRadiusM + Math.min(q.acc, 20))) {
      const list = hits.get(n.item) ?? [];
      list.push({ i, along: n.along, distance: n.distance });
      hits.set(n.item, list);
    }
  });
  const rides: Ride[] = [];
  for (const [lift, all] of hits) {
    const { info, length, line } = area.lifts.items[lift]!;
    const rise = (line[line.length - 1]![2] ?? 0) - (line[0]![2] ?? 0);
    let start = 0;
    for (let k = 1; k <= all.length; k++) {
      const left = k < all.length && all[k]!.i - all[k - 1]!.i > 1 && seconds(p, all[k - 1]!.i, all[k]!.i) > cfg.liftBreakS;
      if (k < all.length && !left) continue;
      const seq = all.slice(start, k);
      start = k;
      const along = seq.map((h) => h.along);
      const pts = turningPoints(along, 0, seq.length - 1, cfg.liftRadiusM, cfg.liftRadiusM);
      for (let j = 1; j < pts.length; j++) {
        let [a, b] = [pts[j - 1]!, pts[j]!];
        const delta = along[b]! - along[a]!;
        const coverage = Math.abs(delta) / length;
        if (coverage < cfg.liftCoverage) continue;
        const sign = Math.sign(delta);
        const [from0, to0] = [along[a]!, along[b]!];
        // Waiting at the stations is not part of the ride.
        for (let i = a; i <= b; i++) if ((along[i]! - from0) * sign <= 15) a = i;
        for (let i = b; i >= a; i--) if ((to0 - along[i]!) * sign <= 15) b = i;
        if (b <= a) continue;
        let [lost, time, moved] = [0, 0, 0];
        const chunks: number[] = [];
        let [ct, ca] = [seq[a]!.i, along[a]!];
        for (let i = a + 1; i <= b; i++) {
          const dt = seconds(p, seq[i - 1]!.i, seq[i]!.i);
          const da = (along[i]! - along[i - 1]!) * sign;
          if (dt > TRACKER.gapSeconds) lost += da;
          else [time, moved] = [time + dt, moved + da];
          const cdt = seconds(p, ct, seq[i]!.i);
          if (cdt >= 10) {
            chunks.push(((along[i]! - ca) * sign) / cdt);
            [ct, ca] = [seq[i]!.i, along[i]!];
          }
        }
        const speed = Math.abs(delta) / Math.max(1, seconds(p, seq[a]!.i, seq[b]!.i));
        if (speed > cfg.liftMaxSpeedMs) continue;
        if (moved > 100 && moved / Math.max(1, time) < cfg.liftMinSpeedMs) continue;
        const [i0, i1] = [seq[a]!.i, seq[b]!.i];
        const mean = seq.slice(a, b + 1).reduce((s, h) => s + h.distance, 0) / (b - a + 1);
        const direction = sign > 0 ? 'up' : 'down';
        if (direction === 'up') {
          if (alt && rise > 30 && alt[i1]! - alt[i0]! < 0.4 * rise * coverage) continue;
        } else {
          const avg = chunks.reduce((s, v) => s + v, 0) / (chunks.length || 1);
          const spread = Math.sqrt(chunks.reduce((s, v) => s + (v - avg) ** 2, 0) / (chunks.length || 1)) / (avg || 1);
          const steady = chunks.length >= 5 && spread <= cfg.liftDownSpeedVariation && avg <= cfg.liftDownMaxSpeedMs;
          if (!steady || mean > cfg.liftDownMaxDistanceM || /bar|platter|carpet|tow/.test(info.type)) continue;
        }
        rides.push({ lift, from: i0, to: i1, direction, uncertain: lost > Math.abs(delta) / 2, score: mean + (1 - coverage) * 50 });
      }
    }
  }
  const picked: Ride[] = [];
  for (const r of rides.sort((x, y) => x.score - y.score)) {
    const overlaps = picked.some((q) => Math.min(q.to, r.to) - Math.max(q.from, r.from) > 0.2 * Math.min(r.to - r.from, q.to - q.from));
    if (!overlaps) picked.push(r);
  }
  picked.sort((x, y) => x.from - y.from);
  for (let i = 1; i < picked.length; i++) picked[i]!.from = Math.max(picked[i]!.from, picked[i - 1]!.to);
  return picked.filter((r) => r.to > r.from);
}

function restRanges(p: readonly CleanPoint[], from: number, to: number, cfg: AnalysisConfig): [number, number][] {
  const out: [number, number][] = [];
  let i = from;
  while (i < to) {
    let j = i;
    while (j < to && !p[j + 1]!.gapBefore && between(p, i, j + 1) <= cfg.restRadiusM) j++;
    if (seconds(p, i, j) >= cfg.restS) {
      out.push([i, j]);
      i = j;
    } else i++;
  }
  return out;
}

/** Long gentle parts away from every slope, for example a ski bus in the valley. */
function offSlopeRanges(p: readonly CleanPoint[], alt: Float64Array | null, from: number, to: number, pisteAt: PisteAt, cfg: AnalysisConfig): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  let last = -1;
  const close = (): void => {
    if (start >= 0 && last > start && seconds(p, start, last) >= cfg.offSlopeS) {
      const length = pathM(p, start, last);
      const gradient = alt ? (alt[start]! - alt[last]!) / (length || 1) : 0;
      if (length >= cfg.offSlopeLengthM && gradient < cfg.offSlopeMaxGradient) out.push([start, last]);
    }
    start = last = -1;
  };
  for (let i = from; i <= to; i++) {
    const off = pisteAt(i) === null;
    if (off) {
      if (start < 0) start = i;
      last = i;
    } else if (start >= 0 && seconds(p, last, i) > 10) close();
  }
  close();
  return out;
}

function insideMap(p: readonly CleanPoint[], from: number, to: number, area: SkiArea): boolean {
  for (let i = from; i <= to; i += Math.max(1, Math.floor((to - from) / 20))) if (area.pistes.near(p[i]!.lon, p[i]!.lat, 1500).length) return true;
  return false;
}

/** A climb that did not match a whole known lift: a lift caught halfway, lost signal, an unknown lift, or walking. */
function classifyClimb(p: readonly CleanPoint[], alt: Float64Array, from: number, to: number, area: SkiArea | null, events: readonly TrackEvent[], cfg: AnalysisConfig): Omit<Segment, 'from' | 'to'> {
  const gain = alt[to]! - alt[from]!;
  let gapGain = 0;
  for (let i = from + 1; i <= to; i++) if (isGap(p, i)) gapGain += alt[i]! - alt[i - 1]!;
  const lift = (item: number | null, uncertain: boolean): Omit<Segment, 'from' | 'to'> => {
    const info = item === null ? null : area!.lifts.items[item]!.info;
    return { type: 'lift', direction: 'up', uncertain, liftId: info?.id ?? null, liftName: info?.name ?? null };
  };
  const pressed = events.some((e) => e.type === 'onLift' && e.t >= p[from]!.t - cfg.liftButtonS * 1000 && e.t <= p[to]!.t);
  if (gapGain >= 0.6 * gain) {
    let best: number | null = null;
    let score = Infinity;
    area?.lifts.items.forEach(({ line }, k) => {
      const [b, t] = [line[0]!, line[line.length - 1]!];
      const d0 = distanceM(p[from]!.lon, p[from]!.lat, b[0], b[1]);
      const d1 = distanceM(p[to]!.lon, p[to]!.lat, t[0], t[1]);
      if (d0 <= cfg.gapLiftRadiusM && d1 <= cfg.gapLiftRadiusM && d0 + d1 < score) [best, score] = [k, d0 + d1];
    });
    return lift(best, true);
  }
  const path = pathM(p, from, to);
  const time = Math.max(1, seconds(p, from, to));
  const counts = new Map<number, number>();
  if (area) for (let i = from; i <= to; i++) for (const n of area.lifts.near(p[i]!.lon, p[i]!.lat, cfg.liftRadiusM)) counts.set(n.item, (counts.get(n.item) ?? 0) + 1);
  const [item, hits] = [...counts].sort((x, y) => y[1] - x[1])[0] ?? [null, 0];
  const share = hits / (to - from + 1);
  if (pressed) return lift(share >= 0.5 ? item : null, share < 0.7);
  if (share >= 0.7 && path / time >= 1.5) return lift(item, share < 0.9);
  const [slow, fast] = cfg.unknownLiftSpeedMs;
  const straight = between(p, from, to) / (path || 1);
  if (straight >= cfg.unknownLiftStraightness && path / time >= slow && path / time <= fast && gain / time >= cfg.unknownLiftClimbMs) return lift(null, true);
  return { type: 'other', uncertain: false };
}

/** Cuts pieces of another type out of a segment. */
function carve(s: Segment, ranges: [number, number][], type: SegmentType): Segment[] {
  const out: Segment[] = [];
  let at = s.from;
  for (const [a0, b0] of ranges) {
    const [a, b] = [Math.max(a0, at), Math.min(b0, s.to)];
    if (b <= a) continue;
    if (a > at) out.push({ ...s, from: at, to: a });
    out.push({ type, from: a, to: b, uncertain: false });
    at = b;
  }
  if (at < s.to) out.push({ ...s, from: at });
  return out;
}

/** Closest slope to a fix, or null if there is none within `offSlopeM`. */
export type PisteAt = (i: number) => Near | null;

/** Remembers the answers, because several steps ask for the same fixes. */
export function pisteFinder(p: readonly CleanPoint[], area: SkiArea, cfg: AnalysisConfig): PisteAt {
  const known: (Near | null | undefined)[] = new Array(p.length);
  return (i) => (known[i] === undefined ? (known[i] = area.pistes.near(p[i]!.lon, p[i]!.lat, cfg.offSlopeM)[0] ?? null) : known[i]);
}

/** Splits a day into runs, lift rides, stops and other movement. */
export function segmentTrack(p: readonly CleanPoint[], alt: Float64Array | null, area: SkiArea | null, events: readonly TrackEvent[] = [], cfg: AnalysisConfig = ANALYSIS, pisteAt: PisteAt | null = area && pisteFinder(p, area, cfg)): Segment[] {
  if (p.length < 2) return [];
  const rides = area ? knownLiftRides(p, alt, area, cfg) : [];
  const out: Segment[] = [];

  const addMoving = (type: 'run' | 'other', from: number, to: number, uncertain: boolean): void => {
    if (to <= from) return;
    let parts: Segment[] = [{ type, from, to, uncertain }];
    if (type === 'run' && area && pisteAt && insideMap(p, from, to, area)) parts = carve(parts[0]!, offSlopeRanges(p, alt, from, to, pisteAt, cfg), 'other');
    out.push(...parts.flatMap((s) => carve(s, restRanges(p, s.from, s.to, cfg), 'rest')));
  };

  const addInterval = (from: number, to: number): void => {
    if (to <= from) return;
    if (!alt) {
      const length = pathM(p, from, to, true);
      const ski = length >= 2 * cfg.minRunLengthM && length / Math.max(1, seconds(p, from, to)) >= 1.5;
      addMoving(ski ? 'run' : 'other', from, to, true);
      return;
    }
    const pts = turningPoints(alt, from, to, cfg.climbM, cfg.dropM);
    for (let k = 1; k < pts.length; k++) {
      let [a, b] = [pts[k - 1]!, pts[k]!];
      const change = alt[b]! - alt[a]!;
      if (change >= cfg.climbM * 0.9) {
        const [low, high] = [alt[a]!, alt[b]!];
        const [a0, b0] = [a, b];
        for (let i = a0; i <= b0; i++) if (alt[i]! <= low + 5) a = i;
        for (let i = b0; i >= a; i--) if (alt[i]! >= high - 5) b = i;
        addMoving('other', a0, a, false);
        const kind = classifyClimb(p, alt, a, b, area, events, cfg);
        if (kind.type === 'lift') out.push({ ...kind, from: a, to: b });
        else addMoving('other', a, b, kind.uncertain);
        addMoving('other', b, b0, false);
      } else addMoving(-change >= cfg.minRunDropM && pathM(p, a, b) >= cfg.minRunLengthM ? 'run' : 'other', a, b, false);
    }
  };

  let at = 0;
  for (const r of rides) {
    addInterval(at, r.from);
    const { info } = area!.lifts.items[r.lift]!;
    out.push({ type: 'lift', from: r.from, to: r.to, uncertain: r.uncertain, liftId: info.id, liftName: info.name, direction: r.direction });
    at = r.to;
  }
  addInterval(at, p.length - 1);

  // The same lift found in two parts, for example around a short loss of signal, is one ride.
  const merged: Segment[] = [];
  for (const s of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === s.type && (s.type !== 'lift' || (prev.direction === s.direction && (prev.liftId === s.liftId || !prev.liftId || !s.liftId) && !(prev.liftId && prev.liftId !== s.liftId && s.liftId)))) {
      prev.to = s.to;
      prev.uncertain ||= s.uncertain;
      prev.liftId ??= s.liftId;
      prev.liftName ??= s.liftName;
    } else merged.push({ ...s });
  }
  return merged;
}
