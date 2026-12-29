import type { Segment } from './segment';
import type { CleanPoint } from './types';

/** Corrections made by hand. They refer to times, so they survive a new calculation from the raw fixes. */
export type Edit = { op: 'split'; t: number } | { op: 'merge'; a: number; b: number } | { op: 'delete'; t: number };

/** Gives every run its number. A new run starts only after a lift ride; stops and small climbs do not split it. */
export function numberRuns(segments: readonly Segment[], points: readonly CleanPoint[], edits: readonly Edit[] = []): Segment[] {
  let id = 0;
  let fresh = true;
  let list: Segment[] = segments.map((s) => {
    if (s.type === 'lift') fresh = true;
    if (s.type !== 'run') return { ...s };
    if (fresh) id++;
    fresh = false;
    return { ...s, run: id };
  });
  const time = (i: number): number => points[i]!.t;
  const bounds = (run: number): [number, number] => {
    const own = list.filter((s) => s.run === run);
    return [own[0]!.from, own[own.length - 1]!.to];
  };
  /** Also finds the run when the time falls on a stop in the middle of it. */
  const runAt = (t: number): number | null => {
    for (const run of new Set(list.map((s) => s.run))) {
      if (run === undefined) continue;
      const [a, b] = bounds(run);
      if (time(a) <= t && t <= time(b)) return run;
    }
    return null;
  };

  for (const e of edits) {
    if (e.op === 'delete') {
      const run = runAt(e.t);
      if (run !== null) list = list.map((s) => (s.run === run ? { type: 'other', from: s.from, to: s.to, uncertain: false } : s));
    } else if (e.op === 'split') {
      const run = runAt(e.t);
      if (run === null) continue;
      const next = ++id;
      list = list.flatMap((s) => {
        if (s.run !== run || time(s.to) <= e.t) return [s];
        if (time(s.from) >= e.t) return [{ ...s, run: next }];
        let at = s.from + 1;
        while (at < s.to - 1 && time(at) < e.t) at++;
        return [{ ...s, to: at }, { ...s, from: at, run: next }];
      });
    } else {
      const [a, b] = [runAt(Math.min(e.a, e.b)), runAt(Math.max(e.a, e.b))];
      if (a === null || b === null || a === b) continue;
      const [start, end] = [bounds(a)[1], bounds(b)[0]];
      list = list.map((s) => {
        if (s.run === b) return { ...s, run: a };
        // The user says it was one run, so there was no lift ride in between.
        if (s.type === 'lift' && s.from >= start && s.to <= end) return { type: 'other', from: s.from, to: s.to, uncertain: false };
        return s;
      });
    }
  }

  const order = new Map<number, number>();
  for (const s of list) if (s.run !== undefined && !order.has(s.run)) order.set(s.run, order.size + 1);
  return list.map((s) => (s.run === undefined ? s : { ...s, run: order.get(s.run)! }));
}
