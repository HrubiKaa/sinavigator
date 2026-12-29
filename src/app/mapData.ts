import { type FeatureFile, SkiArea } from '../core/skiArea';

const load = async (name: string): Promise<FeatureFile> => {
  const res = await fetch(new URL(`data/${name}.geojson`, new URL(import.meta.env.BASE_URL, location.href)));
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return (await res.json()) as FeatureFile;
};

export async function loadSkiArea(): Promise<SkiArea> {
  const [pistes, lifts, places] = await Promise.all([load('pistes'), load('lifts'), load('places')]);
  return new SkiArea(pistes, lifts, places);
}
