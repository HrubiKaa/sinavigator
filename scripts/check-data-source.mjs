// Checks that the map data sources answer. Development tool only: the app never calls these.
const BBOX = '47.33,13.55,47.42,13.82';
const QUERY = `[out:json][timeout:60];
(way["piste:type"="downhill"](${BBOX});relation["piste:type"="downhill"](${BBOX});way["aerialway"](${BBOX}););
out tags bb;`;

async function checkOverpass() {
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'ski-map-setup/0.1' },
    body: new URLSearchParams({ data: QUERY }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
  const { elements, osm3s } = await res.json();
  const count = (list, key) =>
    Object.entries(Object.groupBy(list, (e) => e.tags[key] ?? '(missing)')).map(([k, v]) => `${k}: ${v.length}`).join(', ');
  const pistes = elements.filter((e) => e.tags['piste:type']);
  const lifts = elements.filter((e) => e.tags.aerialway);
  console.log(`Overpass OK, data from ${osm3s.timestamp_osm_base}`);
  console.log(`  downhill pistes: ${pistes.length} (${count(pistes, 'piste:difficulty')})`);
  console.log(`  aerialways: ${lifts.length} (${count(lifts, 'aerialway')})`);
  console.log(`  named lifts: ${lifts.map((e) => e.tags.name).filter(Boolean).sort().join('; ')}`);
  if (!pistes.length || !lifts.length) throw new Error('Overpass returned no pistes or no lifts');
}

async function checkOpenSkiMap() {
  for (const file of ['runs', 'lifts', 'ski_areas']) {
    const res = await fetch(`https://tiles.openskimap.org/geojson/${file}.geojson`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`OpenSkiMap ${file} HTTP ${res.status}`);
    console.log(`OpenSkiMap ${file} OK, updated ${res.headers.get('last-modified')}`);
  }
}

const results = await Promise.allSettled([checkOverpass(), checkOpenSkiMap()]);
for (const r of results) if (r.status === 'rejected') console.error('FAILED:', r.reason.message);
process.exitCode = results.some((r) => r.status === 'rejected') ? 1 : 0;
