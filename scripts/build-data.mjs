// Builds the map data in public/data from OpenStreetMap (Overpass) and OpenSkiMap (elevations, ski areas).
// Development tool only: the app never calls these services.
// Usage: npm run data            uses the downloads in .data-cache if they exist
//        npm run data -- --fresh downloads everything again (the worldwide slope file takes a few minutes)
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const file = (p) => new URL(p, root);
const FRESH = process.argv.includes('--fresh');
const BOX = { south: 47.33, west: 13.55, north: 47.42, east: 13.82 };
const b = `${BOX.south},${BOX.west},${BOX.north},${BOX.east}`;

async function cached(name, load) {
  const path = file(`.data-cache/${name}`);
  if (FRESH || !existsSync(path)) {
    console.log(`Downloading ${name} ...`);
    mkdirSync(file('.data-cache/'), { recursive: true });
    writeFileSync(path, JSON.stringify(await load()));
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

async function loadOverpass() {
  const query = `[out:json][timeout:50];(way["piste:type"](${b});relation["piste:type"](${b});way["aerialway"](${b});node["aerialway"](${b});nwr["tourism"="alpine_hut"](${b});nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food)$"](${b}););out geom;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'ski-map-setup/0.1' }, body: new URLSearchParams({ data: query }) });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
  return res.json();
}

async function loadOpenSkiMap(name) {
  const res = await fetch(`https://tiles.openskimap.org/geojson/${name}.geojson`);
  if (!res.ok) throw new Error(`OpenSkiMap HTTP ${res.status}`);
  const inBox = (c) => (typeof c[0] === 'number' ? c[0] >= BOX.west && c[0] <= BOX.east && c[1] >= BOX.south && c[1] <= BOX.north : c.some(inBox));
  const keep = [];
  for await (const line of createInterface({ input: Readable.fromWeb(res.body), crlfDelay: Infinity })) {
    if (!/13\.[5-8]/.test(line)) continue;
    const text = line.trim().replace(/^[,\[]/, '').replace(/,$/, '');
    if (!text.startsWith('{"geometry"')) continue;
    const f = JSON.parse(text);
    if (f.geometry && inBox(f.geometry.coordinates)) keep.push(f);
  }
  return keep;
}

const osm = await cached('overpass.json', loadOverpass);
const oskLifts = await cached('openskimap-lifts.json', () => loadOpenSkiMap('lifts'));
const oskRuns = await cached('openskimap-runs.json', () => loadOpenSkiMap('runs'));

// ---------- geometry helpers ----------
const RAD = Math.PI / 180;
const KX = 111195 * Math.cos(47.38 * RAD);
const KY = 111195;
const dist = (p, q) => Math.hypot((p[0] - q[0]) * KX, (p[1] - q[1]) * KY);
const length = (l) => l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0);
function distToLine(p, line) {
  let best = line.length === 1 ? dist(p, line[0]) : Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = [(line[i][0] - p[0]) * KX, (line[i][1] - p[1]) * KY];
    const [dx, dy] = [(line[i + 1][0] - line[i][0]) * KX, (line[i + 1][1] - line[i][1]) * KY];
    const n = dx * dx + dy * dy;
    const f = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0;
    best = Math.min(best, Math.hypot(ax + f * dx, ay + f * dy));
  }
  return best;
}
const flat = (c) => (typeof c[0] === 'number' ? [c] : c.flatMap(flat));

// ---------- elevation and ski area from OpenSkiMap ----------
const key = (lon, lat) => `${lon.toFixed(6)},${lat.toFixed(6)}`;
const ele = new Map();
const areaOf = new Map();
for (const f of [...oskRuns, ...oskLifts]) {
  for (const c of flat(f.geometry.coordinates)) if (Number.isFinite(c[2])) ele.set(key(c[0], c[1]), c[2]);
  const names = (f.properties.skiAreas ?? []).map((a) => a.properties?.name ?? '');
  const m = names.find((n) => /^(Hauser Kaibling|Planai & Hochwurzen|Reiteralm)$/.test(n));
  for (const s of f.properties.sources ?? []) areaOf.set(String(s.id).replace(/^way\//, ''), m ?? (names.length ? `other: ${names.join('/')}` : null));
}
const elePoints = [...ele].map(([k, z]) => [...k.split(',').map(Number), z]);
let nearestUsed = 0;
let interpolated = 0;
function withElevation(geometry) {
  const line = geometry.map((g) => [g.lon, g.lat, ele.get(key(g.lon, g.lat)) ?? null]);
  for (const c of line) {
    if (c[2] !== null) continue;
    let best = null;
    let d = 25;
    for (const q of elePoints) if (Math.abs(q[1] - c[1]) < 0.0003 && dist(c, q) < d) [d, best] = [dist(c, q), q[2]];
    if (best !== null) [c[2], nearestUsed] = [best, nearestUsed + 1];
  }
  line.forEach((c, i) => {
    if (c[2] !== null) return;
    const a = line.slice(0, i).reverse().find((q) => q[2] !== null);
    const z = line.slice(i + 1).find((q) => q[2] !== null);
    if (!a && !z) return;
    interpolated++;
    c[2] = a && z ? a[2] + ((z[2] - a[2]) * dist(a, c)) / (dist(a, c) + dist(c, z) || 1) : (a ?? z)[2];
  });
  return line.map((c) => [Number(c[0].toFixed(7)), Number(c[1].toFixed(7)), ...(c[2] === null ? [] : [Math.round(c[2] * 10) / 10])]);
}

const report = [];
const log = (title, rows) => report.push(`\n## ${title} (${rows.length})\n`, ...(rows.length ? rows.map((r) => `- ${r}`) : ['- none']));
const label = (id, t) => `${t.ref ? `[${t.ref}] ` : ''}${t.name ?? t['piste:name'] ?? 'no name'} (way ${id})`;
const mountain = (id, line) => {
  const a = areaOf.get(String(id));
  if (!a) return null;
  if (a !== 'Planai & Hochwurzen') return a;
  return line.reduce((s, c) => s + c[0], 0) / line.length < 13.676 ? 'Hochwurzen' : 'Planai';
};

// ---------- lifts ----------
const ways = osm.elements.filter((e) => e.type === 'way');
const LIFT_TYPES = ['cable_car', 'gondola', 'mixed_lift', 'chair_lift', 't-bar', 'j-bar', 'platter', 'drag_lift', 'rope_tow', 'magic_carpet'];
const SPEED_RANGE = { magic_carpet: [0.2, 2] };
function parseDuration(text) {
  const m = /^(\d+):(\d{1,2})$/.exec(text ?? '');
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(text);
  return text && Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
}
const excluded = [];
const liftNotes = [];
const lifts = [];
for (const w of ways.filter((e) => e.tags?.aerialway)) {
  const t = w.tags;
  if (['station', 'pylon'].includes(t.aerialway)) continue;
  let line = withElevation(w.geometry);
  const what = `lift ${t.name ?? 'no name'} (${t.aerialway}, way ${w.id})`;
  let m = mountain(w.id, line);
  // Mitterhausalm I is new in OSM and has no ski area in OpenSkiMap yet, although it lies between Planai and Hauser Kaibling.
  if (w.id === 1381047520 && (!m || m.startsWith('other'))) m = 'Planai';
  if (!LIFT_TYPES.includes(t.aerialway)) { excluded.push(`${what}: not for passengers`); continue; }
  if (t.disused === 'yes' || t.abandoned === 'yes') { excluded.push(`${what}: marked as disused in OSM`); continue; }
  if (t.access === 'private' || t.access === 'no') { excluded.push(`${what}: marked as private in OSM`); continue; }
  if (!m || m.startsWith('other')) { excluded.push(`${what}: outside the four mountains`); continue; }
  const rise = line.at(-1)[2] - line[0][2];
  if (rise < 0) { line = line.reverse(); liftNotes.push(`${what}: drawn from top to bottom, turned around by elevation`); }
  let duration = parseDuration(t['aerialway:duration']);
  if (duration) {
    const v = length(line) / duration;
    const [lo, hi] = SPEED_RANGE[t.aerialway] ?? [1, 13];
    if (v < lo || v > hi) { liftNotes.push(`${what}: duration "${t['aerialway:duration']}" would mean ${v.toFixed(1)} m/s, ignored`); duration = null; }
  }
  if (!t.name) liftNotes.push(`${what}: no name`);
  lifts.push({ type: 'Feature', properties: { id: `way/${w.id}`, name: t.name ?? null, type: t.aerialway, mountain: m, oneway: t.oneway ?? null, duration }, geometry: { type: 'LineString', coordinates: line } });
}

// ---------- pistes and connections ----------
const nearestMountain = (line) => {
  let best = [350, null];
  for (const l of lifts) for (const p of [line[0], line[Math.floor(line.length / 2)], line.at(-1)]) { const d = distToLine(p, l.geometry.coordinates); if (d < best[0]) best = [d, l.properties.mountain]; }
  return best[1];
};
const pistes = [];
const notes = { reversed: [], uphill: [], flat: [], noDifficulty: [], noElevation: [], guessedArea: [], closed: [] };
for (const w of ways.filter((e) => e.tags?.['piste:type'])) {
  const t = w.tags;
  const types = t['piste:type'].split(';');
  const connection = types.includes('connection');
  if (!connection && !types.includes('downhill')) continue;
  let line = withElevation(w.geometry);
  const what = label(w.id, t);
  let m = mountain(w.id, line);
  const guessed = !m || m.startsWith('other');
  if (guessed) {
    m = nearestMountain(line);
    if (!m) { excluded.push(`piste ${what}: outside the four mountains`); continue; }
  }
  if (t['piste:difficulty'] === 'freeride' || t['piste:grooming'] === 'backcountry') { excluded.push(`piste ${what}: ungroomed ski route, left out for safety`); continue; }
  if (/^(no|private)$/.test(t['piste:access'] ?? '') || t['piste:abandoned'] === 'yes' || t['piste:status'] === 'closed') { excluded.push(`piste ${what}: closed or private in OSM`); continue; }
  if (guessed && !connection) notes.guessedArea.push(`${what}: ${m}`);
  const oneway = t['piste:oneway'] ?? t.oneway ?? null;
  const drop = line[0].length > 2 && line.at(-1).length > 2 ? line[0][2] - line.at(-1)[2] : null;
  let reversed = false;
  if (drop === null) notes.noElevation.push(what);
  else if (!connection && drop < -8) {
    if (oneway === 'yes') notes.uphill.push(`${what}: climbs ${Math.round(-drop)} m although marked one-way, kept`);
    else { line = line.reverse(); reversed = true; notes.reversed.push(`${what}: ${Math.round(-drop)} m`); }
  } else if (!connection && Math.abs(drop) <= 8 && length(line) > 60) notes.flat.push(`${what}: ${Math.round(length(line))} m long, ${drop.toFixed(1)} m drop`);
  if (!connection && !t['piste:difficulty']) notes.noDifficulty.push(what);
  if (w.geometry.length > 3 && dist(line[0], line.at(-1)) < 1) notes.closed.push(what);
  pistes.push({ type: 'Feature', properties: { id: `way/${w.id}`, name: t['piste:name'] ?? t.name ?? null, ref: t['piste:ref'] ?? t.ref ?? null, difficulty: t['piste:difficulty'] ?? null, kind: connection ? 'connection' : 'piste', oneway: oneway === 'yes', bridge: Boolean(t.bridge || t.tunnel || (t.layer && t.layer !== '0')), mountain: m, drop: drop === null ? null : Math.round(reversed ? -drop : drop) }, geometry: { type: 'LineString', coordinates: line } });
}

// ---------- huts and restaurants next to the slopes ----------
const places = [];
const farHuts = [];
const lines = [...pistes, ...lifts].map((f) => f.geometry.coordinates);
for (const e of osm.elements.filter((x) => x.tags && (x.tags.tourism === 'alpine_hut' || x.tags.amenity))) {
  const t = e.tags;
  const hut = t.tourism === 'alpine_hut';
  const p = e.type === 'node' ? [e.lon, e.lat] : e.bounds ? [(e.bounds.minlon + e.bounds.maxlon) / 2, (e.bounds.minlat + e.bounds.maxlat) / 2] : null;
  if (!p) continue;
  const d = Math.min(...lines.map((l) => distToLine(p, l)));
  if (d > (hut ? 200 : 100)) { if (hut) farHuts.push(`${t.name ?? 'no name'} (${e.type} ${e.id}): ${Math.round(d)} m from the nearest slope or lift`); continue; }
  if (!t.name) { excluded.push(`place without a name (${t.amenity ?? 'hut'}, ${e.type} ${e.id})`); continue; }
  places.push({ type: 'Feature', properties: { id: `${e.type}/${e.id}`, name: t.name, kind: hut ? 'hut' : t.amenity, distance: Math.round(d) }, geometry: { type: 'Point', coordinates: p.map((v) => Number(v.toFixed(7))) } });
}
const seen = new Map();
const uniquePlaces = places.filter((p) => {
  const twin = (seen.get(p.properties.name) ?? []).some((q) => dist(q, p.geometry.coordinates) < 80);
  seen.set(p.properties.name, [...(seen.get(p.properties.name) ?? []), p.geometry.coordinates]);
  return !twin;
});

// ---------- output ----------
const save = (name, features) => writeFileSync(file(`public/data/${name}.geojson`), JSON.stringify({ type: 'FeatureCollection', source: 'OpenStreetMap contributors, OpenSkiMap.org (ODbL)', timestamp: osm.osm3s.timestamp_osm_base, features }));
save('pistes', pistes);
save('lifts', lifts);
save('places', uniquePlaces);

const M = ['Hauser Kaibling', 'Planai', 'Hochwurzen', 'Reiteralm'];
const real = pistes.filter((p) => p.properties.kind === 'piste');
const count = (l, m, d) => l.filter((f) => f.properties.mountain === m && (d === undefined || (f.properties.difficulty ?? 'unknown') === d)).length;
const km = (l) => (l.reduce((s, f) => s + length(f.geometry.coordinates), 0) / 1000).toFixed(1);
const D = ['novice', 'easy', 'intermediate', 'advanced', 'unknown'];
report.unshift(
  '# Map data report', '', `Made by \`npm run data\`. OSM data from ${osm.osm3s.timestamp_osm_base}.`, '',
  'One slope is often several pieces in OSM, so the numbers below count pieces, not named slopes.', '',
  `| Mountain | ${D.join(' | ')} | slope km | lifts |`, `|---|${D.map(() => '---|').join('')}---|---|`,
  ...M.map((m) => `| ${m} | ${D.map((d) => count(real, m, d)).join(' | ')} | ${km(real.filter((p) => p.properties.mountain === m))} | ${count(lifts, m)} |`),
  '', `Total: ${real.length} slope pieces (${km(real)} km), ${pistes.length - real.length} connections, ${lifts.length} lifts, ${uniquePlaces.length} places (${uniquePlaces.filter((p) => p.properties.kind === 'hut').length} huts).`,
  `Slope pieces without a name: ${real.filter((p) => !p.properties.name).length}, without a number: ${real.filter((p) => !p.properties.ref).length}.`,
  `Lifts with a usable travel time in OSM: ${lifts.filter((l) => l.properties.duration).length} of ${lifts.length}.`,
  `Elevations: ${nearestUsed} points taken from a neighbour within 25 m, ${interpolated} interpolated.`,
);
log('Left out', excluded);
log('Huts too far from the slopes', farHuts);
log('Slopes without a difficulty (treated as black when routing)', notes.noDifficulty);
log('Slopes drawn uphill in OSM, turned around by elevation', notes.reversed);
log('One-way slopes that climb', notes.uphill);
log('Nearly flat slopes, direction not certain', notes.flat);
log('Slopes without elevation', notes.noElevation);
log('Closed loops', notes.closed);
log('Slopes without a ski area, mountain guessed from the nearest lift', notes.guessedArea);
log('Lift notes', liftNotes);
writeFileSync(file('docs/data-report.md'), `${report.join('\n')}\n`);
console.log(report.join('\n'));
