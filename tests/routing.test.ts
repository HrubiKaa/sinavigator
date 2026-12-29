import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROUTING } from '../src/config/routing';
import { distanceM } from '../src/core/geo';
import { buildGraph } from '../src/core/routing/graph';
import { type Endpoint, findRoute, type Preferences, type Route } from '../src/core/routing/route';
import { liftSeconds, slopeSeconds } from '../src/core/routing/time';
import { SkiArea } from '../src/core/skiArea';
import { ll, type P, realArea } from './simulate';

const prefs: Preferences = { level: 3, max: 'black', waitMin: 5 };
type Slope = [id: string, difficulty: string | null, line: P[], extra?: object];
const make = (slopes: Slope[], lifts: [string, P[], object?][] = []): SkiArea =>
  new SkiArea(
    { features: slopes.map(([id, difficulty, line, extra]) => ({ properties: { id, name: id, ref: null, difficulty, kind: 'piste', oneway: false, mountain: 'Test', drop: line[0]![2] - line.at(-1)![2], ...extra }, geometry: { coordinates: line.map(ll) } })) },
    { features: lifts.map(([id, line, extra]) => ({ properties: { id, name: id, type: 'chair_lift', mountain: 'Test', oneway: null, duration: null, ...extra }, geometry: { coordinates: line.map(ll) } })) },
  );
const at = (e: number, n: number): Endpoint => { const [lon, lat] = ll([e, n, 0]); return { lon, lat }; };
const names = (r: Route) => r.legs.filter((l) => l.kind !== 'walk').map((l) => l.name);
const route = (area: SkiArea, a: Endpoint, b: Endpoint, p: Partial<Preferences> = {}): Route => {
  const r = findRoute(buildGraph(area), a, b, { ...prefs, ...p });
  if (!r.ok) throw new Error(`no route: ${JSON.stringify(r)}`);
  return r.route;
};

describe('travel time', () => {
  it('uses length and level', () => {
    expect(slopeSeconds(2000, -400, 'easy', 3)).toBeCloseTo(360, 0);
    expect(slopeSeconds(2000, -400, 'easy', 1)).toBeCloseTo(900, 0);
  });
  it('is slower on flat parts and at walking speed uphill', () => {
    expect(slopeSeconds(1000, 0, 'easy', 3)).toBeCloseTo(270, 0);
    expect(slopeSeconds(100, 10, 'easy', 5)).toBeCloseTo(120, 0);
  });
  it('prefers the lift time from OSM', () => {
    expect(liftSeconds({ type: 'gondola', duration: 480 }, 2600)).toBe(480);
    expect(liftSeconds({ type: 'gondola', duration: null }, 2500)).toBe(500);
  });
});

describe('route search', () => {
  const hill = make(
    [
      ['blue', 'easy', [[0, 1000, 1500], [800, 500, 1250], [0, 0, 1000]]],
      ['black', 'advanced', [[0, 1000, 1500], [-10, 500, 1200], [0, 0, 1000]]],
    ],
    [['lift', [[0, 0, 1000], [0, 1000, 1500]]]],
  );
  it('takes the fastest slope that is allowed', () => {
    expect(names(route(hill, at(0, 1000), { liftId: 'lift' }))).toEqual(['black']);
    expect(names(route(hill, at(0, 1000), { liftId: 'lift' }, { max: 'blue' }))).toEqual(['blue']);
  });
  it('never skis uphill: it takes the lift', () => {
    const r = route(hill, at(800, 500), at(-10, 500));
    expect(names(r)).toEqual(['blue', 'lift', 'black']);
    expect(r.legs.find((l) => l.kind === 'lift')!.waitSeconds).toBe(300);
  });
  it('adds the waiting time that was set', () => {
    const t = (waitMin: number) => route(hill, at(800, 500), at(-10, 500), { waitMin }).seconds;
    expect(t(10) - t(0)).toBeCloseTo(600, 0);
  });
  it('starts and ends in the middle of a slope', () => {
    const r = route(hill, at(400, 750), at(600, 625));
    expect(names(r)).toEqual(['blue']);
    expect(r.distanceM).toBeCloseTo(236, -1);
  });
  it('says so when the start or the destination is far from every slope', () => {
    const g = buildGraph(hill);
    expect(findRoute(g, at(5000, 0), at(0, 0), prefs)).toEqual({ ok: false, reason: 'start' });
    expect(findRoute(g, at(0, 0), at(5000, 0), prefs)).toEqual({ ok: false, reason: 'target' });
  });
  it('says so when only a harder slope leads there', () => {
    const a = make([['red', 'intermediate', [[0, 1000, 1500], [0, 0, 1000]]]]);
    expect(findRoute(buildGraph(a), at(0, 1000), at(0, 5), { ...prefs, max: 'blue' })).toMatchObject({ ok: false, reason: 'none', easiest: { max: 'red' } });
  });
  it('does not invent a way between separate slopes', () => {
    const a = make([['one', 'easy', [[0, 1000, 1500], [0, 0, 1000]]], ['two', 'easy', [[900, 1000, 1500], [900, 0, 1000]]]]);
    expect(findRoute(buildGraph(a), at(0, 1000), at(900, 0), prefs)).toEqual({ ok: false, reason: 'none', easiest: null });
  });
  it('uses slopes of unknown difficulty only when black is allowed', () => {
    const a = make([['secret', null, [[0, 1000, 1500], [0, 0, 1000]]]]);
    expect(findRoute(buildGraph(a), at(0, 1000), at(0, 5), { ...prefs, max: 'red' }).ok).toBe(false);
    expect(findRoute(buildGraph(a), at(0, 1000), at(0, 5), prefs).ok).toBe(true);
  });
  it('joins slopes that cross or nearly touch, and lists these places', () => {
    const a = make([
      ['a', 'easy', [[0, 1000, 1500], [0, 0, 1000]]],
      ['cross', 'easy', [[-500, 520, 1262], [500, 480, 1238]]],
      ['near', 'easy', [[525, 478, 1236], [900, 0, 1000]]],
    ]);
    expect(names(route(a, at(0, 1000), at(900, 0)))).toEqual(['a', 'cross', 'near']);
    const { joins } = buildGraph(a);
    expect(joins.some((j) => j.what.startsWith('crossing'))).toBe(true);
    expect(joins.some((j) => j.distance > 20 && j.suspicious)).toBe(true);
  });
  it('does not join a bridge with the slope below', () => {
    const a = make([['a', 'easy', [[0, 1000, 1500], [0, 0, 1000]]], ['bridge', 'easy', [[-500, 520, 1262], [500, 480, 1238]], { bridge: true }]]);
    expect(findRoute(buildGraph(a), at(0, 1000), at(500, 480), prefs).ok).toBe(false);
  });
  it('never rides a chairlift down unless the map allows it', () => {
    const a = make([['top', 'easy', [[0, 1000, 1500], [600, 1000, 1400]]], ['base', 'easy', [[0, 0, 1000], [600, -50, 950]]]], [['up', [[0, 0, 1000], [0, 1000, 1500]]]]);
    expect(findRoute(buildGraph(a), at(0, 1000), at(600, -50), prefs).ok).toBe(false);
  });
  it('rides a lift down only if there is no other way', () => {
    const a = make([['top', 'easy', [[0, 1000, 1500], [600, 1000, 1400]]], ['base', 'easy', [[0, 0, 1000], [600, -50, 950]]]], [['up', [[0, 0, 1000], [0, 1000, 1500]], { oneway: 'no' }]]);
    expect(route(a, at(0, 1000), at(600, -50)).legs[0]!.kind).toBe('liftDown');
    expect(names(route(hill, at(0, 1000), at(0, 0)))).not.toContain('lift');
  });
});

describe('real network', () => {
  const area = realArea();
  const t0 = performance.now();
  const graph = buildGraph(area);
  const buildMs = performance.now() - t0;
  const place = (name: string): Endpoint => { const p = area.places.find((x) => x.name === name); if (!p) throw new Error(`no place ${name}`); return p; };
  const lift = (name: string): Endpoint => { const l = area.lifts.items.find((x) => x.info.name === name); if (!l) throw new Error(`no lift ${name}`); return { liftId: l.info.id }; };

  const ROUTES: { title: string; from: Endpoint; to: Endpoint; p?: Partial<Preferences>; mountains: string[] }[] = [
    { title: 'Planai: valley station Planaibahn I -> Schladminger Hütte', from: lift('Planaibahn I'), to: place('Schladminger Hütte'), mountains: ['Planai'] },
    { title: 'Hauser Kaibling: valley station in Haus -> Krummholzhütte, blue only', from: lift('Hauser Kaiblingbahn'), to: place('Krummholzhütte'), p: { max: 'blue' }, mountains: ['Hauser Kaibling'] },
    { title: 'Reiteralm: valley station Silver Jet -> Gasselhöhe Hütte, red', from: lift('Silver Jet'), to: place('Gasselhöhe Hütte'), p: { max: 'red' }, mountains: ['Reiteralm'] },
    { title: 'Between mountains: Krummholzhütte (Hauser Kaibling) -> Schladminger Hütte (Planai), red', from: place('Krummholzhütte'), to: place('Schladminger Hütte'), p: { max: 'red' }, mountains: ['Hauser Kaibling', 'Planai'] },
    { title: 'Between mountains: Hochwurzenhütte (Hochwurzen) -> Eiskarhütte (Reiteralm), red', from: place('Hochwurzenhütte'), to: place('Eiskarhütte'), p: { max: 'red' }, mountains: ['Hochwurzen', 'Reiteralm'] },
    { title: 'Between mountains: Schladminger Hütte (Planai) -> Hochwurzenhütte (Hochwurzen), red', from: place('Schladminger Hütte'), to: place('Hochwurzenhütte'), p: { max: 'red' }, mountains: ['Planai', 'Hochwurzen'] },
    { title: 'Between mountains: Eiskarhütte (Reiteralm) -> Krummholzhütte (Hauser Kaibling), red', from: place('Eiskarhütte'), to: place('Krummholzhütte'), p: { max: 'red' }, mountains: ['Reiteralm', 'Hauser Kaibling'] },
  ];
  const lines: string[] = [];

  it.each(ROUTES)('$title', ({ title, from, to, p, mountains }) => {
    const r = findRoute(graph, from, to, { ...prefs, ...p });
    lines.push(`\n### ${title}\n`);
    if (!r.ok) { lines.push(`No route: ${JSON.stringify(r)}`); expect(r).toMatchObject({ ok: true }); return; }
    lines.push(`approx. ${Math.round(r.route.seconds / 60)} min, ${(r.route.distanceM / 1000).toFixed(1)} km\n`, ...r.route.legs.map((l, i) => `${i + 1}. ${l.kind} ${l.name ?? '(no name)'} ${l.difficulty ?? ''} [${l.mountain ?? '-'}] ${Math.round(l.distanceM)} m, ${Math.round(l.climbM)} m height, ${(l.seconds / 60).toFixed(1)} min`));
    // The route is one unbroken line, slopes go down, and nothing harder than allowed is used.
    const pts = r.route.legs.flatMap((l) => l.line);
    for (let i = 1; i < r.route.legs.length; i++) {
      const [a, b] = [r.route.legs[i - 1]!.line.at(-1)!, r.route.legs[i]!.line[0]!];
      expect(distanceM(a[0], a[1], b[0], b[1])).toBeLessThan(5);
    }
    expect(pts.length).toBeGreaterThan(5);
    for (const l of r.route.legs) {
      if (l.kind === 'piste') expect(l.climbM).toBeLessThan(12);
      if (l.kind === 'piste' && p?.max === 'blue') expect(['novice', 'easy']).toContain(l.difficulty);
      if (l.kind === 'piste' && p?.max === 'red') expect(l.difficulty).not.toBe('advanced');
      if (l.kind === 'walk') expect(l.distanceM).toBeLessThan(400);
    }
    // Riding down is a last resort and has to be asked for on site, so it must stay this known case.
    expect(r.route.legs.filter((l) => l.kind === 'liftDown').map((l) => l.name)).toEqual(title.startsWith('Between mountains: Schladminger') ? ['Planai West II', 'Planai West I'] : []);
    const seen = new Set(r.route.legs.map((l) => l.mountain));
    for (const m of mountains) expect(seen).toContain(m);
  });

  it('is built and searched fast', () => {
    const t = performance.now();
    findRoute(graph, place('Krummholzhütte'), place('Eiskarhütte'), prefs);
    expect(performance.now() - t).toBeLessThan(200);
    expect(buildMs).toBeLessThan(500);
  });

  it('lists what should be checked', () => {
    const ends = area.lifts.items.map((l) => l.info);
    const reach = ends.map((a) => ends.filter((b) => findRoute(graph, { liftId: a.id }, { liftId: b.id }, prefs).ok).length);
    const typical = Math.max(...reach);
    const cutOff = ends.flatMap((l, i) => (reach[i]! < typical ? [`${l.name} (${l.mountain}): only ${reach[i]! - 1} of ${ends.length - 1} other lifts can be reached`] : []));
    const unreachable = ends.flatMap((l) => { const n = ends.filter((a) => a !== l && findRoute(graph, { liftId: a.id }, { liftId: l.id }, prefs).ok).length; return n < typical - 1 ? [`${l.name} (${l.mountain}): can be reached from ${n} of ${ends.length - 1} lifts`] : []; });
    const noHut = area.places.filter((p) => !findRoute(graph, { liftId: ends.find((l) => l.name === 'Planaibahn I')!.id }, p, prefs).ok).map((p) => `${p.name} (${p.kind})`);
    if (process.env.WRITE_REPORT) {
      const section = (title: string, rows: string[]) => ['', `## ${title} (${rows.length})`, '', ...(rows.length ? rows.map((r) => `- ${r}`) : ['- none'])];
      const join = (j: (typeof graph.joins)[number]) => `${j.what}: ${Math.round(j.distance)} m, height difference ${Math.round(j.climb)} m`;
      writeFileSync(new URL('../docs/routing-report.md', import.meta.url), [
        '# Routing report', '', 'Made by `npm run report:routes`. Times are assumptions, not measured.', '', `Network: ${graph.nodes.length} nodes, ${graph.out.flat().length} one-way connections.`,
        '', '## Test routes (level 3, 5 min waiting per lift)', ...lines,
        ...section('Suspicious joins, please check', graph.joins.filter((j) => j.suspicious).map(join)),
        ...section('Lifts from which parts of the area cannot be reached', cutOff),
        ...section('Lifts that cannot be reached from everywhere', unreachable),
        ...section('Places without a route from Planaibahn I', noHut),
        ...section('Notes', graph.notes),
        ...section('Slopes joined where they cross without a common point', graph.joins.filter((j) => j.what.startsWith('crossing')).map((j) => j.what.slice(10))),
        ...section('Other small joins', graph.joins.filter((j) => !j.suspicious && !j.what.startsWith('crossing')).map(join)), '',
      ].join('\n'));
    }
    expect(typical).toBeGreaterThan(ends.length * 0.7);
    expect(ROUTING.levels.map((l) => l.kmh)).toEqual([8, 13, 20, 28, 35]);
  });
});
