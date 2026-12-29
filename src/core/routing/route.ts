import { ALLOWED, type MaxDifficulty, ROUTING } from '../../config/routing';
import { distanceM } from '../geo';
import { pisteLabel } from '../skiArea';
import { type Edge, eleAt, pointAt, type SkiGraph } from './graph';
import { liftSeconds, slopeSeconds, walkSeconds } from './time';

export type Endpoint = { lon: number; lat: number } | { liftId: string };
export type Preferences = { level: number; max: MaxDifficulty; waitMin: number };

export type Leg = {
  kind: 'piste' | 'lift' | 'liftDown' | 'walk';
  name: string | null;
  difficulty: string | null;
  mountain: string | null;
  /** Travel time without waiting. */
  seconds: number;
  waitSeconds: number;
  distanceM: number;
  climbM: number;
  line: [number, number][];
};
export type Route = { seconds: number; distanceM: number; legs: Leg[]; /** Metres between the wanted places and the slopes, not checked and not drawn. */ startGapM: number; targetGapM: number };
export type RouteResult = { ok: true; route: Route } | { ok: false; reason: 'start' | 'target' } | { ok: false; reason: 'none'; easiest: { max: MaxDifficulty; seconds: number } | null };

/** A whole edge, or a part of it when the route starts or ends in the middle of a slope. */
type Step = { edge: Edge; a: number; b: number };
type Anchor = { node: number; step: Step | null; gap: number; seconds: number };
type Spot = { item: number; along: number; distance: number };

const whole = (edge: Edge): Step => ({ edge, a: edge.a, b: edge.b });

function stepSeconds(g: SkiGraph, { edge, a, b }: Step, prefs: Preferences): number {
  const length = Math.abs(b - a);
  if (edge.kind === 'walk') return walkSeconds(length);
  if (edge.kind === 'lift' || edge.kind === 'liftDown') {
    const lift = g.area.lifts.items[edge.item]!;
    return liftSeconds(lift.info, lift.length) + prefs.waitMin * 60;
  }
  if (edge.kind === 'connection') return walkSeconds(length);
  const s = g.area.pistes.items[edge.item]!;
  return slopeSeconds(length, (eleAt(s, b) ?? 0) - (eleAt(s, a) ?? 0), s.info.difficulty, prefs.level);
}

/** What the search compares: the time, plus a penalty for riding a lift down. */
const weight = (g: SkiGraph, step: Step, prefs: Preferences): number => stepSeconds(g, step, prefs) + (step.edge.kind === 'liftDown' ? ROUTING.liftDownPenaltyS : 0);

function usable(g: SkiGraph, edge: Edge, max: MaxDifficulty, down: boolean): boolean {
  if (edge.kind === 'liftDown') return down;
  if (edge.kind === 'lift' || edge.item < 0) return true;
  const { info } = g.area.pistes.items[edge.item]!;
  return info.kind === 'connection' || ALLOWED[max].includes(info.difficulty);
}

/** Slopes and lift stations next to a place. */
function spots(g: SkiGraph, p: { lon: number; lat: number }, radius: number, spread: number): { slopes: Spot[]; stations: { node: number; distance: number }[] } {
  const near = g.area.pistes.near(p.lon, p.lat, radius);
  const limit = Math.min(radius, (near[0]?.distance ?? 0) + spread);
  const stations = [...new Set(g.lifts.flatMap((l) => [l.bottom, l.top]))]
    .map((node) => ({ node, distance: distanceM(p.lon, p.lat, g.nodes[node]!.lon, g.nodes[node]!.lat) }))
    .filter((s) => s.distance <= Math.min(radius, near.length ? limit : radius));
  return { slopes: near.filter((n) => n.distance <= limit), stations };
}

function search(g: SkiGraph, from: Endpoint, to: Endpoint, prefs: Preferences, down: boolean, spread: number = ROUTING.spreadM): Route | 'start' | 'target' | null {
  const ok = (e: Edge): boolean => usable(g, e, prefs.max, down);
  const place = (e: Endpoint, radius: number): { slopes: Spot[]; stations: { node: number; distance: number }[] } => {
    if (!('liftId' in e)) return spots(g, e, radius, spread);
    const i = g.area.lifts.items.findIndex((l) => l.info.id === e.liftId);
    return { slopes: [], stations: i < 0 ? [] : [{ node: g.lifts[i]!.bottom, distance: 0 }] };
  };
  const [s, t] = [place(from, ROUTING.startRadiusM), place(to, ROUTING.targetRadiusM)];
  if (!s.slopes.length && !s.stations.length) return 'start';
  if (!t.slopes.length && !t.stations.length) return 'target';

  const anchors = (list: typeof s, start: boolean): Anchor[] => [
    ...list.stations.map((x) => ({ node: x.node, step: null, gap: x.distance, seconds: walkSeconds(x.distance) })),
    ...list.slopes.flatMap((x) =>
      (g.pieces[x.item] ?? [])
        .filter((e) => e.a <= x.along + 0.01 && e.b >= x.along - 0.01)
        .flatMap((e) => [e, g.backwards.get(e)].filter((k): k is Edge => k !== undefined && ok(k)))
        .map((edge) => {
          const step = start ? { edge, a: x.along, b: edge.b } : { edge, a: edge.a, b: x.along };
          return { node: start ? edge.to : edge.from, step, gap: x.distance, seconds: walkSeconds(x.distance) + stepSeconds(g, step, prefs) };
        }),
    ),
  ];
  const [starts, targets] = [anchors(s, true), anchors(t, false)];

  // Dijkstra. The network has about a thousand nodes, so a simple search for the minimum is fast enough.
  const cost = new Float64Array(g.nodes.length).fill(Infinity);
  const via: (Edge | null)[] = new Array(g.nodes.length).fill(null);
  const origin: (Anchor | null)[] = new Array(g.nodes.length).fill(null);
  const open = new Set<number>();
  for (const a of starts) {
    if (a.seconds >= cost[a.node]!) continue;
    cost[a.node] = a.seconds;
    origin[a.node] = a;
    open.add(a.node);
  }
  while (open.size) {
    let node = -1;
    for (const n of open) if (node < 0 || cost[n]! < cost[node]!) node = n;
    open.delete(node);
    for (const e of g.out[node]!) {
      if (!ok(e)) continue;
      const c = cost[node]! + weight(g, whole(e), prefs);
      if (c >= cost[e.to]!) continue;
      cost[e.to] = c;
      via[e.to] = e;
      origin[e.to] = null;
      open.add(e.to);
    }
  }

  let best: { seconds: number; steps: Step[]; startGap: number; targetGap: number } | null = null;
  for (const target of targets) {
    const seconds = cost[target.node]! + target.seconds;
    if (!Number.isFinite(seconds) || (best && seconds >= best.seconds)) continue;
    const steps: Step[] = target.step ? [target.step] : [];
    let node = target.node;
    while (!origin[node]) {
      steps.unshift(whole(via[node]!));
      node = via[node]!.from;
    }
    const first = origin[node]!;
    if (first.step) steps.unshift(first.step);
    best = { seconds, steps, startGap: first.gap, targetGap: target.gap };
  }
  // Start and destination on the same piece of a slope.
  for (const a of s.slopes) {
    for (const b of t.slopes) {
      if (a.item !== b.item || a.along > b.along) continue;
      const edge = g.pieces[a.item]!.find((e) => e.a <= a.along && e.b >= b.along);
      if (!edge || !ok(edge)) continue;
      const step = { edge, a: a.along, b: b.along };
      const seconds = walkSeconds(a.distance + b.distance) + stepSeconds(g, step, prefs);
      if (!best || seconds < best.seconds) best = { seconds, steps: [step], startGap: a.distance, targetGap: b.distance };
    }
  }
  if (!best) return null;
  const seconds = best.steps.reduce((n, x) => n + stepSeconds(g, x, prefs), walkSeconds(best.startGap + best.targetGap));
  return { seconds, legs: toLegs(g, best.steps, prefs), distanceM: best.steps.reduce((n, x) => n + Math.abs(x.b - x.a), 0), startGapM: best.startGap, targetGapM: best.targetGap };
}

function toLegs(g: SkiGraph, steps: readonly Step[], prefs: Preferences): Leg[] {
  const legs: Leg[] = [];
  for (const step of steps) {
    const { edge, a, b } = step;
    const length = Math.abs(b - a);
    if (length < 0.5) continue;
    const lift = edge.kind === 'lift' || edge.kind === 'liftDown';
    const source = lift ? g.area.lifts.items[edge.item]! : edge.item >= 0 ? g.area.pistes.items[edge.item]! : null;
    let line: [number, number][];
    if (!source) line = [edge.from, edge.to].map((n) => [g.nodes[n]!.lon, g.nodes[n]!.lat]);
    else {
      const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
      line = [pointAt(source, lo), ...source.line.filter((_, i) => source.startAt[i]! > lo + 0.01 && source.startAt[i]! < hi - 0.01).map((c): [number, number] => [c[0], c[1]]), pointAt(source, hi)];
      if (a > b) line.reverse();
    }
    const piste = !lift && edge.item >= 0 ? g.area.pistes.items[edge.item]!.info : null;
    const kind = edge.kind === 'connection' ? 'walk' : edge.kind;
    const waitSeconds = lift ? prefs.waitMin * 60 : 0;
    const climb = source ? (eleAt(source, b) ?? 0) - (eleAt(source, a) ?? 0) : edge.climb;
    const leg: Leg = {
      kind,
      name: lift ? g.area.lifts.items[edge.item]!.info.name : kind === 'piste' && piste ? pisteLabel(piste) : null,
      difficulty: kind === 'piste' ? (piste?.difficulty ?? null) : null,
      mountain: source?.info.mountain ?? null,
      seconds: stepSeconds(g, step, prefs) - waitSeconds,
      waitSeconds,
      distanceM: length,
      climbM: climb,
      line,
    };
    const last = legs[legs.length - 1];
    if (last && !lift && last.kind === kind && last.name === leg.name && last.difficulty === leg.difficulty) {
      last.seconds += leg.seconds;
      last.distanceM += leg.distanceM;
      last.climbM += leg.climbM;
      last.line.push(...line.slice(1));
    } else legs.push(leg);
  }
  return legs;
}

/** Fastest way by estimated time. Riding a lift down is only suggested when there is no other way. */
export function findRoute(g: SkiGraph, from: Endpoint, to: Endpoint, prefs: Preferences): RouteResult {
  for (const down of [false, true]) {
    for (const spread of [ROUTING.spreadM, Infinity]) {
      const r = search(g, from, to, prefs, down, spread);
      if (r === 'start' || r === 'target') return { ok: false, reason: r };
      if (r) return { ok: true, route: r };
    }
  }
  for (const max of ['red', 'black'] as const) {
    if (max === prefs.max || prefs.max === 'black') continue;
    const r = search(g, from, to, { ...prefs, max }, true, Infinity);
    if (r && typeof r === 'object') return { ok: false, reason: 'none', easiest: { max, seconds: r.seconds } };
  }
  return { ok: false, reason: 'none', easiest: null };
}
