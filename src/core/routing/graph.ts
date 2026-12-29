import { ROUTING } from '../../config/routing';
import { distanceM, type LonLat } from '../geo';
import type { IndexedLine } from '../lineIndex';
import { type Lift, type Piste, pisteLabel, type SkiArea } from '../skiArea';

export type EdgeKind = 'piste' | 'connection' | 'lift' | 'liftDown' | 'walk';
/** One-way connection. `a` and `b` are metres along the line; `a > b` means against the line. */
export type Edge = { from: number; to: number; kind: EdgeKind; item: number; a: number; b: number; length: number; climb: number };
export type GraphNode = { lon: number; lat: number; ele: number | null };
/** A connection that is not in the map data but was added by the app. */
export type Join = { what: string; distance: number; climb: number; suspicious: boolean };
export type SkiGraph = {
  area: SkiArea;
  nodes: GraphNode[];
  out: Edge[][];
  /** Edges of every slope in downhill order. */
  pieces: Edge[][];
  backwards: Map<Edge, Edge>;
  lifts: { bottom: number; top: number }[];
  joins: Join[];
  notes: string[];
};

export const eleAt = (l: Pick<IndexedLine<unknown>, 'line' | 'startAt'>, along: number): number | null => {
  let i = 0;
  while (i + 2 < l.line.length && l.startAt[i + 1]! < along) i++;
  const [p, q] = [l.line[i]![2], l.line[i + 1]![2]];
  if (p === undefined || q === undefined) return null;
  const len = l.startAt[i + 1]! - l.startAt[i]!;
  return p + (q - p) * (len ? Math.max(0, Math.min(1, (along - l.startAt[i]!) / len)) : 0);
};

export function pointAt(l: Pick<IndexedLine<unknown>, 'line' | 'startAt'>, along: number): [number, number] {
  let i = 0;
  while (i + 2 < l.line.length && l.startAt[i + 1]! < along) i++;
  const len = l.startAt[i + 1]! - l.startAt[i]!;
  const f = len ? Math.max(0, Math.min(1, (along - l.startAt[i]!) / len)) : 0;
  const [p, q] = [l.line[i]!, l.line[i + 1]!];
  return [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
}

const slopeName = (p: Piste): string => `${pisteLabel(p) ?? 'slope without a name'} (${p.id}, ${p.mountain})`;
const liftName = (l: Lift): string => `${l.name ?? 'lift without a name'} (${l.id}, ${l.mountain})`;

/** Crossing point of two line pieces, as positions 0..1 on both. */
function cross(a: LonLat, b: LonLat, c: LonLat, d: LonLat): [number, number] | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const den = rx * sy - ry * sx;
  if (den === 0) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

/** Builds the network: slopes only downhill, lifts only in their direction, and short joins where the map has small holes. */
export function buildGraph(area: SkiArea): SkiGraph {
  const slopes = area.pistes.items;
  const nodes: GraphNode[] = [];
  const cuts: { along: number; node: number }[][] = slopes.map(() => []);
  const joins: Join[] = [];
  const notes: string[] = [];
  const byKey = new Map<string, number>();
  const key = (c: LonLat): string => `${c[0].toFixed(7)},${c[1].toFixed(7)}`;
  const nodeFor = (c: LonLat, ele: number | null): number => {
    const k = key(c);
    let id = byKey.get(k);
    if (id === undefined) {
      id = nodes.push({ lon: c[0], lat: c[1], ele }) - 1;
      byKey.set(k, id);
    }
    return id;
  };

  // 1. Common points of the slopes, and their ends.
  const users = new Map<string, Set<number>>();
  slopes.forEach(({ line }, item) => line.forEach((c) => users.set(key(c), (users.get(key(c)) ?? new Set()).add(item))));
  slopes.forEach(({ line, startAt }, item) =>
    line.forEach((c, i) => {
      if (i === 0 || i === line.length - 1 || users.get(key(c))!.size > 1) cuts[item]!.push({ along: startAt[i]!, node: nodeFor(c, c[2] ?? null) });
    }),
  );

  /** Node on a slope, reusing one that is already there. */
  const cutAt = (item: number, along: number): number => {
    const near = cuts[item]!.find((c) => Math.abs(c.along - along) < 3);
    if (near) return near.node;
    const [lon, lat] = pointAt(slopes[item]!, along);
    const node = nodeFor([lon, lat], eleAt(slopes[item]!, along));
    cuts[item]!.push({ along, node });
    return node;
  };

  // 2. Slopes that cross without a common point.
  const box = slopes.map(({ line }) => [Math.min(...line.map((c) => c[0])), Math.min(...line.map((c) => c[1])), Math.max(...line.map((c) => c[0])), Math.max(...line.map((c) => c[1]))] as const);
  for (let p = 0; p < slopes.length; p++) {
    for (let q = p + 1; q < slopes.length; q++) {
      const [m, n] = [box[p]!, box[q]!];
      if (m[0] > n[2] || n[0] > m[2] || m[1] > n[3] || n[1] > m[3]) continue;
      const [s, r] = [slopes[p]!, slopes[q]!];
      for (let i = 0; i + 1 < s.line.length; i++) {
        for (let j = 0; j + 1 < r.line.length; j++) {
          const x = cross(s.line[i]!, s.line[i + 1]!, r.line[j]!, r.line[j + 1]!);
          if (!x) continue;
          const [a, b] = [s.startAt[i]! + x[0] * (s.startAt[i + 1]! - s.startAt[i]!), r.startAt[j]! + x[1] * (r.startAt[j + 1]! - r.startAt[j]!)];
          const shared = cuts[p]!.some((c) => Math.abs(c.along - a) < 5 && cuts[q]!.some((d) => d.node === c.node && Math.abs(d.along - b) < 5));
          if (shared) continue;
          const climb = (eleAt(r, b) ?? 0) - (eleAt(s, a) ?? 0);
          const what = `${slopeName(s.info)} x ${slopeName(r.info)}`;
          if (s.info.bridge || r.info.bridge || Math.abs(climb) > 8) {
            notes.push(`Crossing not connected (bridge, tunnel or height difference ${Math.round(climb)} m): ${what}`);
            continue;
          }
          const node = cutAt(p, a);
          // Both lines must use the very same node here.
          if (!cuts[q]!.some((c) => c.node === node)) cuts[q]!.push({ along: b, node });
          joins.push({ what: `crossing: ${what}`, distance: 0, climb, suspicious: false });
        }
      }
    }
  }

  const walks: [number, number, number][] = [];
  const link = (a: number, b: number, what: string, distance: number, suspicious: boolean): void => {
    if (a === b || walks.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return;
    walks.push([a, b, distance]);
    if (distance > 1) joins.push({ what, distance, climb: (nodes[b]!.ele ?? 0) - (nodes[a]!.ele ?? 0), suspicious });
  };
  const heightOk = (node: number, ele: number | null): boolean => Math.abs((nodes[node]!.ele ?? ele ?? 0) - (ele ?? nodes[node]!.ele ?? 0)) <= ROUTING.joinMaxHeightM;

  // 3. Lift stations.
  const lifts = area.lifts.items.map(({ line }) => ({ bottom: nodeFor(line[0]!, line[0]![2] ?? null), top: nodeFor(line[line.length - 1]!, line[line.length - 1]![2] ?? null) }));
  const stationNodes = new Set(lifts.flatMap((l) => [l.bottom, l.top]));
  lifts.forEach((l, i) => {
    for (const end of ['bottom', 'top'] as const) {
      const station = l[end];
      const { lon, lat } = nodes[station]!;
      const what = `${end} station of ${liftName(area.lifts.items[i]!.info)}`;
      const near = area.pistes.near(lon, lat, ROUTING.stationMaxM).filter((n) => heightOk(station, eleAt(slopes[n.item]!, n.along)));
      const close = near.filter((n) => n.distance <= ROUTING.stationM);
      let connected = users.has(key([lon, lat]));
      for (const n of close.length || connected ? close : near.slice(0, 1)) {
        link(station, cutAt(n.item, n.along), `${what} - ${slopeName(slopes[n.item]!.info)}`, n.distance, n.distance > ROUTING.stationM);
        connected = true;
      }
      lifts.forEach((other, j) => {
        if (j <= i) return;
        for (const o of ['bottom', 'top'] as const) {
          const d = distanceM(lon, lat, nodes[other[o]]!.lon, nodes[other[o]]!.lat);
          if (d > ROUTING.stationM || !heightOk(station, nodes[other[o]]!.ele)) continue;
          link(station, other[o], `${what} - ${o} station of ${liftName(area.lifts.items[j]!.info)}`, d, false);
          connected = true;
        }
      });
      if (!connected) notes.push(`Not connected to any slope within ${ROUTING.stationMaxM} m: ${what}`);
    }
  });

  // 4. Ends of slopes that stop just before another slope.
  slopes.forEach(({ line, info, length }, item) => {
    for (const end of ['top', 'bottom'] as const) {
      const c = end === 'top' ? line[0]! : line[line.length - 1]!;
      if (users.get(key(c))!.size > 1) continue;
      const node = byKey.get(key(c))!;
      if (stationNodes.has(node) || walks.some(([a, b]) => a === node || b === node)) continue;
      const others = area.pistes.near(c[0], c[1], ROUTING.joinM).filter((n) => n.item !== item && heightOk(node, eleAt(slopes[n.item]!, n.along)));
      const best = others[0];
      if (best) link(node, cutAt(best.item, best.along), `${end} end of ${slopeName(info)} - ${slopeName(slopes[best.item]!.info)}`, best.distance, best.distance > ROUTING.joinM / 2);
      else if (length > 100) notes.push(`Dead end at the ${end}: ${slopeName(info)}`);
    }
  });

  // 5. Edges.
  const out: Edge[][] = nodes.map(() => []);
  const pieces: Edge[][] = [];
  const backwards = new Map<Edge, Edge>();
  slopes.forEach((s, item) => {
    const list = cuts[item]!.sort((x, y) => x.along - y.along);
    const flat = Math.abs(s.info.drop ?? Infinity) <= 8;
    pieces.push([]);
    for (let i = 1; i < list.length; i++) {
      const [p, q] = [list[i - 1]!, list[i]!];
      const length = q.along - p.along;
      if (length <= 0) continue;
      const climb = (eleAt(s, q.along) ?? 0) - (eleAt(s, p.along) ?? 0);
      const kind = s.info.kind;
      const e: Edge = { from: p.node, to: q.node, kind, item, a: p.along, b: q.along, length, climb };
      out[p.node]!.push(e);
      pieces[item]!.push(e);
      if (kind === 'piste' && climb > 10) notes.push(`Climbs ${Math.round(climb)} m in the skiing direction: ${slopeName(s.info)}`);
      // Footways and nearly flat links can be walked in both directions, slopes never.
      if (!s.info.oneway && (kind === 'connection' || (flat && Math.abs(climb) / length <= ROUTING.flatGradient))) {
        const back: Edge = { from: q.node, to: p.node, kind: 'walk', item, a: q.along, b: p.along, length, climb: -climb };
        out[q.node]!.push(back);
        backwards.set(e, back);
      }
    }
  });
  lifts.forEach(({ bottom, top }, item) => {
    const { length, info } = area.lifts.items[item]!;
    const climb = (nodes[top]!.ele ?? 0) - (nodes[bottom]!.ele ?? 0);
    out[bottom]!.push({ from: bottom, to: top, kind: 'lift', item, a: 0, b: length, length, climb });
    // Down only if the map says so, or for cabins without any information. The search uses these only when there is no other way.
    if (info.oneway === 'no' || (info.oneway === null && ['gondola', 'cable_car'].includes(info.type))) out[top]!.push({ from: top, to: bottom, kind: 'liftDown', item, a: length, b: 0, length, climb: -climb });
  });
  for (const [a, b, d] of walks) {
    const climb = (nodes[b]!.ele ?? 0) - (nodes[a]!.ele ?? 0);
    out[a]!.push({ from: a, to: b, kind: 'walk', item: -1, a: 0, b: d, length: d, climb });
    out[b]!.push({ from: b, to: a, kind: 'walk', item: -1, a: d, b: 0, length: d, climb: -climb });
  }
  return { area, nodes, out, pieces, backwards, lifts, joins, notes };
}
