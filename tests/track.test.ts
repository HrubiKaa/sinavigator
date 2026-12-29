import { describe, expect, it } from 'vitest';
import { distanceM, projectToLine } from '../src/core/geo';
import { cleanPoints, splitAtGaps } from '../src/core/track/filter';
import { toGpx } from '../src/core/track/gpx';
import { speedsMs, topSpeedMs } from '../src/core/track/speed';
import { fix, T0 } from './helpers';

const steady = (n: number, ms: number, extra = {}) => Array.from({ length: n }, (_, i) => fix(i, i * ms, 0, extra));

describe('geo', () => {
  it('measures distances in metres', () => {
    const [a, b] = [fix(0, 0, 0), fix(1, 300, 400)];
    expect(distanceM(a.lon, a.lat, b.lon, b.lat)).toBeCloseTo(500, 0);
  });
  it('projects to the closest place on a line', () => {
    const [a, b, p] = [fix(0, 0, 0), fix(0, 100, 0), fix(0, 40, 30)];
    const r = projectToLine(p.lon, p.lat, [[a.lon, a.lat], [b.lon, b.lat]]);
    expect(r.distance).toBeCloseTo(30, 0);
    expect(r.along).toBeCloseTo(40, 0);
  });
});

describe('cleanPoints', () => {
  it('keeps a normal track in one piece', () => {
    expect(splitAtGaps(cleanPoints(steady(60, 10))).lines).toHaveLength(1);
  });
  it('drops inaccurate fixes', () => {
    const raw = steady(10, 10);
    raw[5] = fix(5, 55, 0, { acc: 200 });
    expect(cleanPoints(raw)).toHaveLength(9);
  });
  it('drops a single impossible jump without breaking the track', () => {
    const raw = steady(20, 10);
    raw[10] = fix(10, 5000, 3000);
    const clean = cleanPoints(raw);
    expect(clean).toHaveLength(19);
    expect(clean.some((p) => p.gapBefore)).toBe(false);
  });
  it('accepts a new place when many fixes confirm it, but marks a gap', () => {
    const raw = [...steady(10, 10), ...Array.from({ length: 10 }, (_, i) => fix(10 + i, 5000 + i * 10, 0))];
    const clean = cleanPoints(raw);
    expect(clean).toHaveLength(20);
    expect(clean.filter((p) => p.gapBefore)).toHaveLength(1);
  });
  it('marks a lost signal as a gap and does not join it as a measured line', () => {
    const raw = [...steady(10, 10), ...Array.from({ length: 10 }, (_, i) => fix(200 + i, 900 + i * 10, 0))];
    const { lines, gaps } = splitAtGaps(cleanPoints(raw));
    expect(lines).toHaveLength(2);
    expect(gaps).toHaveLength(1);
  });
  it('does not call it a gap when the phone was silent but did not move', () => {
    expect(splitAtGaps(cleanPoints([fix(0, 0, 0), fix(300, 5, 0)])).gaps).toHaveLength(0);
  });
  it('marks a pause as a gap even if the skier stayed close', () => {
    const events = [{ t: T0 + 2000, type: 'pause' as const }, { t: T0 + 10000, type: 'resume' as const }];
    expect(splitAtGaps(cleanPoints([fix(0, 0, 0), fix(1, 5, 0), fix(11, 10, 0), fix(12, 15, 0)], events)).gaps).toHaveLength(1);
  });
});

describe('speed', () => {
  it('uses the GPS speed first', () => {
    const c = cleanPoints(steady(10, 10, { speed: 12 }));
    expect(speedsMs(c)[5]).toBe(12);
  });
  it('falls back to positions', () => {
    expect(speedsMs(cleanPoints(steady(10, 10)))[8]).toBeCloseTo(10, 1);
  });
  it('ignores a single speed spike for the top speed', () => {
    const raw = steady(30, 10, { speed: 10 });
    raw[15] = { ...raw[15]!, speed: 38 };
    const c = cleanPoints(raw);
    expect(topSpeedMs(c, speedsMs(c))).toBe(10);
  });
  it('accepts a top speed that is held', () => {
    const raw = steady(30, 10, { speed: 10 });
    for (const i of [15, 16, 17]) raw[i] = { ...raw[i]!, speed: 20 + i / 10 };
    const c = cleanPoints(raw);
    expect(topSpeedMs(c, speedsMs(c))).toBeCloseTo(21.5, 5);
  });
  it('has no top speed without enough fixes', () => {
    const c = cleanPoints(steady(2, 10, { speed: 10 }));
    expect(topSpeedMs(c, speedsMs(c))).toBeNull();
  });
});

describe('GPX', () => {
  it('exports every raw fix and splits segments at gaps', () => {
    const raw = [...steady(5, 10, { alt: 1500, speed: 10 }), fix(5, 9000, 0, { acc: 300 }), ...Array.from({ length: 5 }, (_, i) => fix(200 + i, 900 + i * 10, 0))];
    const gpx = toGpx({ id: '2026-12-30', events: [] }, raw);
    expect(gpx.match(/<trkpt /g)).toHaveLength(11);
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
    expect(gpx).toContain('<ele>1500.0</ele>');
    expect(gpx).toContain('<time>2026-12-30T08:00:00.000Z</time>');
  });
});
