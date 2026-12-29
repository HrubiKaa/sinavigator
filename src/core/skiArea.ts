import type { LonLat } from './geo';
import { LineIndex } from './lineIndex';

export type Lift = { id: string; name: string | null; type: string; mountain: string; oneway: string | null; duration: number | null };
export type Piste = { id: string; name: string | null; ref: string | null; difficulty: string | null; kind: 'piste' | 'connection'; oneway: boolean; bridge?: boolean; mountain: string; drop: number | null };
export type Place = { id: string; name: string; kind: string; distance: number; lon: number; lat: number };

type Feature = { properties: unknown; geometry: { coordinates: unknown } };
export type FeatureFile = { features: Feature[] };

/** Slopes run downhill and lifts run uphill: scripts/build-data.mjs orders the lines this way. */
export class SkiArea {
  readonly lifts: LineIndex<Lift>;
  readonly pistes: LineIndex<Piste>;
  readonly places: Place[];

  constructor(pistes: FeatureFile, lifts: FeatureFile, places: FeatureFile = { features: [] }) {
    const lines = <T>(f: FeatureFile) => f.features.map((x) => ({ info: x.properties as T, line: x.geometry.coordinates as LonLat[] }));
    this.lifts = new LineIndex(lines<Lift>(lifts));
    this.pistes = new LineIndex(lines<Piste>(pistes));
    this.places = places.features.map((x) => {
      const [lon, lat] = x.geometry.coordinates as [number, number];
      return { ...(x.properties as Omit<Place, 'lon' | 'lat'>), lon, lat };
    });
  }
}

export const pisteLabel = (p: Pick<Piste, 'name' | 'ref'>): string | null => [p.ref, p.name].filter(Boolean).join(' ') || null;
