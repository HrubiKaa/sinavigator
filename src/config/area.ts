export type Bounds = { west: number; south: number; east: number; north: number };

/** Search box for the Schladming 4-Berge area (Reiteralm to Hauser Kaibling), in degrees. */
export const AREA_BOUNDS: Bounds = { west: 13.55, south: 47.33, east: 13.82, north: 47.42 };

export function isInside(bounds: Bounds, lon: number, lat: number): boolean {
  return lon >= bounds.west && lon <= bounds.east && lat >= bounds.south && lat <= bounds.north;
}
