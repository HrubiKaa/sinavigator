import { describe, expect, it } from 'vitest';
import type { LonLat } from '../src/core/geo';
import { analyzeDay, seasonOf } from '../src/core/track/analyze';
import type { Edit } from '../src/core/track/runs';
import { LIFT, ll, realArea, Sim, SLOPE, testArea, type P } from './simulate';

const area = testArea();
const [lift, slope] = [LIFT.map(ll), SLOPE.map(ll)];
const day = (seed = 1) => new Sim(lift[0]!, { seed });
const analyze = (s: Sim, edits: Edit[] = [], a: typeof area | null = area) => analyzeDay(s.points, s.events, edits, a);
const types = (s: Sim) => analyze(s).segments.map((x) => x.type);

describe('run and lift counting', () => {
  it.each([1, 2, 3, 4, 5])('counts three runs with three lift rides (noise %i)', (seed) => {
    const s = day(seed);
    for (let i = 0; i < 3; i++) s.lift(lift).rest(20).ski(slope).rest(40);
    const r = analyze(s);
    expect(r.summary).toMatchObject({ runs: 3, lifts: 3 });
    expect(r.lifts.every((l) => l.name === 'Test lift' && l.direction === 'up')).toBe(true);
    expect(r.summary.dropM).toBeGreaterThan(1400);
    expect(r.summary.dropM).toBeLessThan(1650);
  });
  it('does not split a run at a short stop or a long break', () => {
    const s = day().lift(lift).ski(slope.slice(0, 3)).rest(60).ski(slope.slice(3, 5)).rest(1500).ski(slope.slice(5));
    const r = analyze(s);
    expect(r.summary.runs).toBe(1);
    expect(r.summary.restSeconds).toBeGreaterThan(1300);
    expect(r.runs[0]!.seconds).toBeLessThan(500);
  });
  it('does not split a run at a small climb', () => {
    const bumpy: P[] = [[0, 1500, 1800], [300, 1100, 1650], [320, 1000, 1668], [330, 940, 1672], [300, 350, 1410], [0, 0, 1300]];
    const r = analyze(day().lift(lift).ski(bumpy.map(ll)));
    expect(r.summary).toMatchObject({ runs: 1, lifts: 1 });
  });
  it('ignores a GPS jump', () => {
    const s = day().lift(lift).ski(slope.slice(0, 3)).jump(3000, 2000).ski(slope.slice(3));
    const r = analyze(s);
    expect(r.summary).toMatchObject({ runs: 1, lifts: 1 });
    expect(r.summary.distanceM).toBeLessThan(2600);
    expect(r.summary.topMs!).toBeLessThan(15);
  });
  it('recognises a lift ride with lost signal, and marks it as uncertain', () => {
    const s = day().lift(lift).ski(slope).rest(30).lift(lift, 5, true).ski(slope);
    const r = analyze(s);
    expect(r.summary).toMatchObject({ runs: 2, lifts: 2 });
    expect(r.lifts[1]).toMatchObject({ name: 'Test lift', uncertain: true });
    expect(r.lifts[0]!.uncertain).toBe(false);
  });
  it('does not count unmeasured metres when the signal is lost during a run', () => {
    const full = analyze(day().lift(lift).ski(slope)).summary;
    const r = analyze(day().lift(lift).ski(slope.slice(0, 3)).move(slope.slice(3, 5), 9, { silent: true }).ski(slope.slice(5)));
    expect(r.summary.runs).toBe(1);
    expect(r.runs[0]!.incomplete).toBe(true);
    expect(r.summary.distanceM).toBeLessThan(full.distanceM - 500);
    expect(r.summary.missingSeconds).toBeGreaterThan(50);
  });
  it('does not count riding a lift down as a run', () => {
    const r = analyze(day().lift(lift).rest(100).lift([...lift].reverse()));
    expect(r.summary).toMatchObject({ runs: 0, lifts: 2, distanceM: 0 });
    expect(r.lifts[1]!.direction).toBe('down');
  });
  it('does not count a ski bus as a run', () => {
    const road: P[] = [[0, 0, 1300], [600, -300, 1280], [1500, -200, 1240], [2600, -500, 1200], [4000, -300, 1150]];
    const r = analyze(day().lift(lift).ski(slope).rest(200).move(road.map(ll), 11, { wave: 0.3 }));
    expect(r.summary.runs).toBe(1);
    expect(r.summary.otherSeconds).toBeGreaterThan(250);
    expect(r.summary.distanceM).toBeLessThan(2600);
  });
  it('does not call a walk uphill a lift', () => {
    const path: P[] = [[0, 0, 1300], [-200, 100, 1330], [-150, 300, 1370], [-350, 400, 1400]];
    const r = analyze(day().lift(lift).ski(slope).move(path.map(ll), 1.1));
    expect(r.summary).toMatchObject({ runs: 1, lifts: 1 });
  });
  it('finds a lift that is not on the map', () => {
    const r = analyze(day().lift(lift).ski(slope).lift(lift).ski(slope), [], null);
    expect(r.summary).toMatchObject({ runs: 2, lifts: 2 });
    expect(r.lifts[0]).toMatchObject({ name: null, uncertain: true });
  });
  it('works without altitude if the lifts are known', () => {
    const s = day().lift(lift).ski(slope).lift(lift).ski(slope);
    const r = analyzeDay(s.points.map((p) => ({ ...p, alt: null })), [], [], area);
    expect(r.summary).toMatchObject({ runs: 2, lifts: 2 });
    expect(r.runs[0]!.dropM).toBeNull();
  });
  it('handles an empty day', () => {
    expect(analyzeDay([], [], [], area).summary.runs).toBe(0);
  });
});

describe('statistics', () => {
  it('keeps lift metres and lift speed out of the skiing numbers', () => {
    const s = day().lift(lift, 12).ski(slope, 6);
    const r = analyze(s);
    expect(r.summary.topMs!).toBeLessThan(9.5);
    expect(r.summary.distanceM).toBeLessThan(2600);
    expect(r.summary.liftSeconds).toBeGreaterThan(100);
  });
  it('lists the slopes of a run', () => {
    expect(analyze(day().lift(lift).ski(slope)).runs[0]!.pistes).toEqual(['1 Test slope']);
  });
  it('measures the queue with the lift buttons', () => {
    const s = day().rest(10).event('atLift').rest(240).event('onLift').rest(5).lift(lift).ski(slope);
    expect(analyze(s).lifts[0]!.waitSeconds).toBeCloseTo(240, -1);
  });
  it('covers the whole day without holes', () => {
    const s = day().rest(100).lift(lift).ski(slope).rest(200).lift(lift).ski(slope);
    const { segments, points } = analyze(s);
    expect(segments[0]!.from).toBe(0);
    expect(segments.at(-1)!.to).toBe(points.length - 1);
    segments.slice(1).forEach((x, i) => expect(x.from).toBe(segments[i]!.to));
    expect(types(s)).toContain('rest');
  });
  it('does not change the raw fixes', () => {
    const s = day().lift(lift).jump(5000, 0).ski(slope);
    const copy = structuredClone(s.points);
    analyze(s);
    expect(s.points).toEqual(copy);
  });
  it('knows the season', () => {
    expect(seasonOf('2026-12-30')).toBe('2026/27');
    expect(seasonOf('2027-03-01')).toBe('2026/27');
    expect(seasonOf('2027-10-01')).toBe('2027/28');
  });
});

describe('corrections by hand', () => {
  const s = day().lift(lift).ski(slope).rest(30).lift(lift).ski(slope).rest(30).lift(lift).ski(slope);
  const base = analyze(s);
  const mid = (i: number) => (base.runs[i]!.start + base.runs[i]!.end) / 2;
  it('merges two runs and drops the wrong lift ride', () => {
    expect(analyze(s, [{ op: 'merge', a: mid(0), b: mid(1) }]).summary).toMatchObject({ runs: 2, lifts: 2 });
  });
  it('splits a run', () => {
    const r = analyze(s, [{ op: 'split', t: mid(1) }]);
    expect(r.summary.runs).toBe(4);
    expect(r.summary.distanceM).toBeCloseTo(base.summary.distanceM, -1);
  });
  it('deletes a run', () => {
    const r = analyze(s, [{ op: 'delete', t: mid(2) }]);
    expect(r.summary.runs).toBe(2);
    expect(r.runs.map((x) => x.number)).toEqual([1, 2]);
  });
  it('can combine corrections, and undo gives the original back', () => {
    const edits: Edit[] = [{ op: 'split', t: mid(0) }, { op: 'delete', t: base.runs[0]!.start + 5000 }];
    expect(analyze(s, edits).summary.runs).toBe(3);
    expect(analyze(s, edits.slice(0, 0)).summary).toEqual(base.summary);
  });
  it('ignores a correction for a time without a run', () => {
    expect(analyze(s, [{ op: 'delete', t: 0 }]).summary).toEqual(base.summary);
  });
});

describe('real map', () => {
  const real = realArea();
  const line = (name: string): readonly LonLat[] => real.lifts.items.find((l) => l.info.name === name)!.line;
  /** Way down beside the lift, 120 m to the side. */
  const beside = (l: readonly LonLat[]): LonLat[] => [...l].reverse().map((c, i, all) => (i === 0 || i === all.length - 1 ? c : [c[0] + 0.0016, c[1], c[2] ?? 0]));
  it('names every real lift correctly, or a parallel neighbour', () => {
    const wrong: string[] = [];
    for (const { info, line: l, length } of real.lifts.items) {
      if (length < 200) continue;
      const s = new Sim(l[0]!, { seed: 7 }).lift(l, info.type === 'cable_car' ? 8 : 4);
      const r = analyzeDay(s.points, [], [], real);
      if (r.lifts.length !== 1 || r.summary.runs !== 0 || r.lifts[0]!.name !== info.name) wrong.push(`${info.name}: ${r.lifts.map((x) => x.name).join(', ') || 'none'}, ${r.summary.runs} runs`);
    }
    expect(wrong).toEqual([]);
  });
  it('counts a full simulated day, fast enough for a phone', () => {
    const names = ['Planaibahn I', 'Planaibahn II', 'Burgstallalmbahn', 'Lärchkogelbahn', 'Märchenwiesebahn', 'Mitterhausalm II'];
    const s = new Sim(line(names[0]!)[0]!, { seed: 3 });
    for (let k = 0; k < 5; k++) for (const n of names) s.move([line(n)[0]!], 25, { silent: true }).rest(60).lift(line(n)).rest(20).ski(beside(line(n)));
    const t = performance.now();
    const r = analyzeDay(s.points, [], [], real);
    const ms = performance.now() - t;
    expect(s.points.length).toBeGreaterThan(9000);
    expect(ms).toBeLessThan(500);
    expect(r.lifts.filter((l) => l.name && !l.uncertain)).toHaveLength(30);
    // The 15 transfers uphill without any signal can only be lift rides, so they are listed as uncertain ones.
    expect(r.lifts.filter((l) => l.uncertain)).toHaveLength(15);
    expect(r.summary.runs).toBe(30);
  });
});
