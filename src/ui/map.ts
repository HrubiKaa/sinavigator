import { type ExpressionSpecification, type GeoJSONSource, Map as MapLibreMap, type MapGeoJSONFeature, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AREA_BOUNDS } from '../config/area';
import { circleRing } from '../core/geo';
import type { CleanPoint, TrackPoint } from '../core/track/types';
import { splitAtGaps } from '../core/track/filter';
import type { Segment } from '../core/track/segment';
import type { Route } from '../core/routing/route';

// MapLibre cannot find its own worker file after bundling. Without this no GeoJSON is drawn.
setWorkerUrl(maplibreWorkerUrl);

export const COLORS = { easy: '#0067c5', intermediate: '#d8232a', advanced: '#111111', unknown: '#6b6b6b', lift: '#7a1fa2', track: '#ff6a00', ride: '#00897b', idle: '#8a8a8a', route: '#ffd21f' };

const empty = { type: 'FeatureCollection' as const, features: [] };
const data = (name: string): string => new URL(`data/${name}.geojson`, new URL(import.meta.env.BASE_URL, location.href)).href;
const byZoom = (near: number, far: number): ['interpolate', ['linear'], ['zoom'], number, number, number, number] => ['interpolate', ['linear'], ['zoom'], 11, near, 16, far];

function style(): StyleSpecification {
  const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
  const piste = ['==', ['get', 'kind'], 'piste'] as ['==', ['get', string], string];
  const halo = { 'text-halo-color': '#ffffff', 'text-halo-width': 2 };
  return {
    version: 8,
    sources: {
      pistes: { type: 'geojson', data: data('pistes') },
      lifts: { type: 'geojson', data: data('lifts') },
      places: { type: 'geojson', data: data('places') },
      trackDone: { type: 'geojson', data: empty },
      trackLive: { type: 'geojson', data: empty },
      me: { type: 'geojson', data: empty },
      route: { type: 'geojson', data: empty },
    },
    // Plain background on purpose: no third-party tiles, so it also works offline.
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#eef3f7' } },
      // The route is a wide yellow band under the slopes, so their colours stay visible.
      { id: 'route-edge', type: 'line', source: 'route', filter: ['==', ['geometry-type'], 'LineString'], layout: round, paint: { 'line-color': '#5c4700', 'line-width': byZoom(13, 30) } },
      { id: 'route', type: 'line', source: 'route', filter: ['==', ['geometry-type'], 'LineString'], layout: round, paint: { 'line-color': COLORS.route, 'line-width': byZoom(10, 25) } },
      { id: 'connections', type: 'line', source: 'pistes', filter: ['==', ['get', 'kind'], 'connection'], layout: round, paint: { 'line-color': COLORS.unknown, 'line-width': byZoom(1, 4), 'line-dasharray': [1, 2] } },
      { id: 'pistes-casing', type: 'line', source: 'pistes', filter: piste, layout: round, paint: { 'line-color': '#ffffff', 'line-width': byZoom(4, 13) } },
      {
        id: 'pistes', type: 'line', source: 'pistes', filter: piste, layout: round,
        paint: { 'line-color': ['match', ['get', 'difficulty'], ['novice', 'easy'], COLORS.easy, 'intermediate', COLORS.intermediate, ['advanced', 'expert'], COLORS.advanced, COLORS.unknown], 'line-width': byZoom(2.2, 8) },
      },
      { id: 'lifts', type: 'line', source: 'lifts', paint: { 'line-color': COLORS.lift, 'line-width': byZoom(1.6, 4) } },
      { id: 'track-gaps', type: 'line', source: 'trackDone', filter: ['==', ['get', 'kind'], 'gap'], paint: { 'line-color': '#444444', 'line-width': 2, 'line-dasharray': [1, 3] } },
      ...(['trackDone', 'trackLive'] as const).map((source) => ({ id: source, type: 'line' as const, source, filter: ['!=', ['get', 'kind'], 'gap'] as ['!=', ['get', string], string], layout: round, paint: { 'line-color': ['match', ['get', 'kind'], 'lift', COLORS.ride, ['rest', 'other'], COLORS.idle, COLORS.track] as ExpressionSpecification, 'line-width': byZoom(3, 6) } })),
      { id: 'route-arrows', type: 'symbol', source: 'route', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'text-field': '▶', 'text-size': 15, 'text-keep-upright': false, 'text-allow-overlap': true }, paint: { 'text-color': '#111111', 'text-halo-color': COLORS.route, 'text-halo-width': 2 } },
      { id: 'piste-labels', type: 'symbol', source: 'pistes', minzoom: 13, filter: piste, layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['concat', ['coalesce', ['get', 'ref'], ''], ' ', ['coalesce', ['get', 'name'], '']], 'text-size': 13 }, paint: { 'text-color': '#111111', ...halo } },
      { id: 'lift-labels', type: 'symbol', source: 'lifts', minzoom: 12, layout: { 'symbol-placement': 'line-center', 'text-field': ['coalesce', ['get', 'name'], ''], 'text-size': 13, 'text-offset': [0, -0.8] }, paint: { 'text-color': COLORS.lift, ...halo } },
      { id: 'places', type: 'circle', source: 'places', minzoom: 12, paint: { 'circle-radius': byZoom(3, 8), 'circle-color': '#b45309', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } },
      { id: 'place-labels', type: 'symbol', source: 'places', minzoom: 13.5, layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.6] }, paint: { 'text-color': '#7c3a00', ...halo } },
      { id: 'route-ends', type: 'circle', source: 'route', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 11, 'circle-color': ['match', ['get', 'end'], 'start', '#0a7a35', '#111111'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } },
      { id: 'me-accuracy', type: 'fill', source: 'me', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#00a884', 'fill-opacity': 0.18 } },
      { id: 'me', type: 'circle', source: 'me', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 9, 'circle-color': ['case', ['get', 'old'], '#8a8a8a', '#00a884'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 4 } },
    ],
  };
}

export type Picked = { layer: string; properties: Record<string, string | number | boolean | null> };

export class SkiMap {
  readonly map: MapLibreMap;
  /** Keep the own position in the middle until the user moves the map. */
  follow = false;
  onFollowChange: () => void = () => {};

  constructor(container: string, onPick: (picked: Picked | null, lon: number, lat: number) => void) {
    const { west, south, east, north } = AREA_BOUNDS;
    this.map = new MapLibreMap({
      container,
      style: style(),
      bounds: [west, south, east, north],
      minZoom: 8,
      maxZoom: 18,
      pitchWithRotate: false,
      attributionControl: { compact: false, customAttribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, © <a href="https://openskimap.org">OpenSkiMap</a>' },
    });
    this.map.touchPitch.disable();
    this.map.on('dragstart', () => this.setFollow(false));
    this.map.on('click', (e) => {
      const r = 14;
      const hits = this.map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['places', 'lifts', 'pistes'] });
      const order = ['places', 'lifts', 'pistes'];
      const best = hits.sort((a: MapGeoJSONFeature, b: MapGeoJSONFeature) => order.indexOf(a.layer.id) - order.indexOf(b.layer.id))[0];
      onPick(best ? { layer: best.layer.id, properties: best.properties } : null, e.lngLat.lng, e.lngLat.lat);
    });
  }

  protected source(id: string): GeoJSONSource | undefined {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  setFollow(on: boolean): void {
    if (this.follow === on) return;
    this.follow = on;
    this.onFollowChange();
  }

  setPosition(p: TrackPoint, old = false): void {
    const properties = { old };
    this.source('me')?.setData({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [circleRing(p.lon, p.lat, p.acc)] } },
        { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } },
      ],
    });
    if (this.follow) this.map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(this.map.getZoom(), 14.5), duration: 400 });
  }

  /** The analysed track, coloured by runs and lift rides. Redrawn rarely, to save battery. */
  setTrack(points: readonly CleanPoint[], segments: readonly Segment[]): void {
    const feature = (kind: string, line: readonly CleanPoint[]) => ({ type: 'Feature' as const, properties: { kind }, geometry: { type: 'LineString' as const, coordinates: line.map((p) => [p.lon, p.lat]) } });
    const features = segments.flatMap((s) => {
      const { lines, gaps } = splitAtGaps(points.slice(s.from, s.to + 1));
      return [...lines.filter((l) => l.length > 1).map((l) => feature(s.type, l)), ...gaps.map((g) => feature('gap', g))];
    });
    this.source('trackDone')?.setData({ type: 'FeatureCollection', features });
    this.setTail([]);
  }

  /** The newest fixes, which are not analysed yet. */
  setTail(points: readonly CleanPoint[]): void {
    const lines = splitAtGaps(points).lines.filter((l) => l.length > 1);
    this.source('trackLive')?.setData({ type: 'Feature', properties: { kind: 'run' }, geometry: { type: 'MultiLineString', coordinates: lines.map((l) => l.map((p) => [p.lon, p.lat])) } });
  }

  setRoute(route: Route | null): void {
    const lines = route?.legs.map((l) => l.line) ?? [];
    const [first, last] = [lines[0]?.[0], lines[lines.length - 1]?.at(-1)];
    const end = (name: string, c: [number, number]) => ({ type: 'Feature' as const, properties: { end: name }, geometry: { type: 'Point' as const, coordinates: c } });
    this.source('route')?.setData({
      type: 'FeatureCollection',
      features: [...lines.map((l) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: l } })), ...(first && last ? [end('start', first), end('target', last)] : [])],
    });
    if (route) this.fitTo(lines.flat().map(([lon, lat]) => ({ lon, lat })));
  }

  fitTo(points: readonly { lon: number; lat: number }[]): void {
    if (!points.length) return;
    const [lons, lats] = [points.map((p) => p.lon), points.map((p) => p.lat)];
    const min = (l: number[]): number => l.reduce((a, b) => Math.min(a, b));
    const max = (l: number[]): number => l.reduce((a, b) => Math.max(a, b));
    this.setFollow(false);
    this.map.fitBounds([min(lons), min(lats), max(lons), max(lats)], { padding: 40, maxZoom: 16, duration: 0 });
  }
}
