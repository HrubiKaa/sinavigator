// Steps of the browser check. Every step gets the helpers from e2e.mjs.
import { readFileSync } from 'node:fs';

const liftLine = (name) => JSON.parse(readFileSync(new URL('../public/data/lifts.geojson', import.meta.url), 'utf8')).features.find((f) => f.properties.name === name).geometry.coordinates;

/** Yesterday with three rides on real lifts and three runs beside them, one fix per second. */
function simulatedDay() {
  const start = new Date();
  start.setDate(start.getDate() - 1);
  start.setHours(9, 0, 0, 0);
  const id = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  let t = start.getTime();
  const points = [];
  const move = (line, ms) => {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const n = Math.max(1, Math.round(Math.hypot((b[0] - a[0]) * 75300, (b[1] - a[1]) * 111195) / ms));
      for (let k = 1; k <= n; k++) { t += 1000; points.push({ t, lon: a[0] + ((b[0] - a[0]) * k) / n, lat: a[1] + ((b[1] - a[1]) * k) / n, alt: a[2] + ((b[2] - a[2]) * k) / n + Math.sin(t / 9000) * 2, acc: 5, speed: ms + Math.sin(t / 5000) }); }
    }
  };
  const lift = liftLine('Burgstallalmbahn');
  const down = [...lift].reverse().map((c, i, all) => (i === 0 || i === all.length - 1 ? c : [c[0] + 0.0014, c[1] + 0.0004, c[2]]));
  for (let i = 0; i < 3; i++) { move(lift, 5); t += 30_000; move(down, 11); t += 60_000; }
  return { day: { id, startedAt: start.getTime(), state: 'finished', events: [{ t: start.getTime(), type: 'start' }, { t, type: 'finish' }] }, points };
}
export default [
  ['map', async ({ open, rendered, check, shot, sleep, js, until }) => {
    await open();
    await sleep(1500);
    check('slopes are drawn', (await rendered('pistes')) > 150, await rendered('pistes'));
    check('lifts are drawn', (await rendered('lifts')) > 30, await rendered('lifts'));
    check('attribution is visible', await js(`(()=>{const a=document.querySelector('.maplibregl-ctrl-attrib');return a.offsetHeight>0&&/OpenStreetMap contributors/.test(a.textContent)&&/OpenSkiMap/.test(a.textContent)})()`));
    check('all buttons are at least 56 px', await js(`[...document.querySelectorAll('button')].filter(b=>b.offsetParent).every(b=>b.offsetHeight>=56&&b.offsetWidth>=56)`));
    check('app is saved for offline use', await until(`navigator.serviceWorker.ready.then(r=>r.active?.state==='activated')`));
    await shot('02-map');
  }],
  ['position', async ({ js, until, check, shot, sleep, rendered }) => {
    check('own position is received', await until(`sinavigator.gps.last !== null`));
    await js(`document.querySelector('#locate').click()`);
    await sleep(1200);
    const c = await js(`(()=>{const c=sinavigator.map.getCenter();return [c.lng,c.lat]})()`);
    check('map centers on the position', Math.abs(c[0] - 13.72) < 0.002 && Math.abs(c[1] - 47.37) < 0.002, c.join(', '));
    check('position dot is drawn', (await js(`sinavigator.map.queryRenderedFeatures({layers:['me']}).length`)) > 0);
    check('labels are drawn', (await js(`sinavigator.map.queryRenderedFeatures({layers:['piste-labels','lift-labels']}).length`)) > 0);
    await shot('03-position');
  }],
  ['recording', async ({ js, until, check, shot, sleep, click, text, gps, send, open }) => {
    await click('Start recording');
    const at = (i) => [13.72 + i * 0.00004, 47.37];
    for (let i = 0; i < 65; i++) {
      if (i === 40) { await gps(13.9, 47.5, { speed: 44 }); await sleep(200); } // one impossible jump
      await gps(...at(i), { speed: 10 + i / 13, altitude: 1500 - i * 2 });
      await sleep(180);
    }
    await gps(...at(66), { speed: 15, altitude: 1368 });
    check('current speed is shown', await until(`document.querySelector('#speed').textContent === '54'`), await text('#speed'));
    await click('At the lift');
    check('waiting time is shown after "At the lift"', await until(`[...document.querySelectorAll('button')].some(b=>/^Waiting/.test(b.textContent))`));
    await click('On the lift');
    check('a run is counted', await until(`document.querySelector('#runs').textContent === '1'`), await text('#runs'));
    const top = parseInt(await text('#max-speed'), 10);
    check('top speed ignores the jump', top >= 46 && top <= 54, await text('#max-speed'));
    const before = await js(`sinavigator.recorder.points.length`);
    check('fixes are recorded', before >= 20, before);
    check('track is drawn', await until(`sinavigator.map.queryRenderedFeatures({layers:['trackDone','trackLive']}).length > 0`));
    await shot('04-recording');
    await send('Page.reload');
    await sleep(500);
    await open();
    check('recording continues after a reload', await until(`sinavigator.recorder.state === 'recording' && sinavigator.recorder.points.length >= ${before}`), `${before} -> ${await js(`sinavigator.recorder.points.length`)}`);
    check('the interruption is announced', /was closed during the recording/.test(await text('#banners')));
    await shot('05-after-reload');
    await click('Pause');
    check('pause works', await until(`sinavigator.recorder.state === 'paused'`));
    await click('Resume');
    await until(`sinavigator.recorder.state === 'recording'`);
    await click('Finish');
    check('finish works', await until(`sinavigator.recorder.state === 'finished'`));
    await js(`(()=>{window.__gpx=null;const o=URL.createObjectURL;URL.createObjectURL=(b)=>{if(b.name?.endsWith('.gpx'))b.text().then(t=>window.__gpx=[b.name,t]);return o(b)};Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true})})()`);
    await click('Export GPX');
    check('GPX export contains every raw fix', await until(`window.__gpx && window.__gpx[1].match(/<trkpt /g).length === sinavigator.recorder.points.length`), await js(`window.__gpx?.[0]`));
    check('GPX is valid XML', await js(`!new DOMParser().parseFromString(window.__gpx[1],'application/xml').querySelector('parsererror')`));
    await shot('06-finished');
  }],
  ['route', async ({ js, until, check, shot, click, text, gps, sleep, send }) => {
    const [lon, lat] = liftLine('Planaibahn I')[0];
    await gps(lon, lat, { speed: 0, altitude: 740 });
    await until(`Math.abs(sinavigator.gps.last.lon - ${lon}) < 1e-6`);
    await click('Route');
    await click('Choose hut or lift');
    await js(`(()=>{const i=document.querySelector('#chooser input');i.value='schladminger hutte';i.dispatchEvent(new Event('input'))})()`);
    check('search finds a hut without typing the umlaut', (await js(`document.querySelectorAll('#chooser .day').length`)) === 1);
    await shot('11-choose');
    await js(`document.querySelector('#chooser .day').click()`);
    check('a route with an estimated time is shown', await until(`/^approx\\. \\d+ min$/.test(document.querySelector('#route-time')?.textContent)`), await text('#route-time'));
    check('the route uses both Planai gondolas', /Planaibahn I.*Planaibahn II/.test(await text('#route-steps')));
    await sleep(1500);
    check('the route is drawn', (await js(`sinavigator.map.queryRenderedFeatures({layers:['route']}).length`)) > 0);
    check('all buttons on the route page are at least 56 px', await js(`[...document.querySelectorAll('#route button,#route select,#tabs button')].filter(b=>b.offsetParent).every(b=>b.offsetHeight>=56&&b.offsetWidth>=56)`));
    await shot('12-route');
    const before = await text('#route-time');
    await click('Change');
    for (let i = 0; i < 5; i++) await click('+');
    check('longer waiting makes the route longer', (await text('#route-time')) !== before, `${before} -> ${await text('#route-time')}`);
    for (let i = 0; i < 5; i++) await click('−');
    await click('Blue');
    await shot('13-route-form');
    await js(`document.querySelector('[aria-label="Pick the start on the map"]').click()`);
    const at = await js(`(()=>{const l=sinavigator.area.pistes.items.find(p=>p.info.name==='Weitmoosabfahrt').line[3];sinavigator.map.jumpTo({center:[l[0],l[1]],zoom:15});const p=sinavigator.map.project([l[0],l[1]]);const r=document.querySelector('#map').getBoundingClientRect();return [r.x+p.x,r.y+p.y]})()`);
    await sleep(600);
    const tap = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    await tap(at);
    check('the start can be picked on the map', await until(`!document.querySelector('.banner[data-id="pick"]') && !!sinavigator.route().from`));
    await shot('14-picked-start');
    // From a lift on the map: tap it, then "Route here".
    const hut = await js(`(()=>{const p=sinavigator.area.places.find(p=>p.name==='Krummholzhütte');sinavigator.map.jumpTo({center:[p.lon,p.lat],zoom:16});const q=sinavigator.map.project([p.lon,p.lat]);const r=document.querySelector('#map').getBoundingClientRect();return [r.x+q.x,r.y+q.y]})()`);
    await until(`sinavigator.map.queryRenderedFeatures({layers:['places']}).length > 0`);
    await sleep(500);
    await tap(hut);
    check('tapping a hut opens its card', await until(`/Krummholzhütte/.test(document.querySelector('#info').textContent) && !document.querySelector('#info').hidden`));
    await shot('15-hut-card');
    await click('Route here');
    check('a route or a clear answer follows', await until(`!!(document.querySelector('#route-time') || document.querySelector('#route-message'))`), (await text('#route-time')) || (await text('#route-message')));
    await sleep(800);
    await shot('16-route-to-hut');
    await click('Track');
  }],
  ['days', async ({ js, until, check, shot, click, text, sleep }) => {
    const { day, points } = simulatedDay();
    await js(`new Promise((ok,no)=>{const o=indexedDB.open('sinavigator');o.onsuccess=()=>{const tx=o.result.transaction(['days','points'],'readwrite');tx.objectStore('days').put(${JSON.stringify(day)});const s=tx.objectStore('points');for(const p of ${JSON.stringify(points)})s.add({day:'${day.id}',...p});tx.oncomplete=()=>{o.result.close();ok(true)};tx.onerror=()=>no(tx.error)}})`);
    await click('Days');
    check('days are listed with a season total', await until(`document.querySelectorAll('#days .day').length === 2 && /Season/.test(document.querySelector('#days').textContent)`));
    await shot('07-days');
    await js(`document.querySelectorAll('#days .day')[1].click()`);
    const counts = `[document.querySelectorAll('#days .run').length, document.querySelectorAll('#days .lift').length].join()`;
    check('three runs and three lift rides are found', await until(`${counts} === '3,3'`), await js(counts));
    check('the lift is named', /Burgstallalmbahn/.test(await text('#days .lift')));
    await shot('08-day');
    await js(`document.querySelector('#days .run .head button').click()`);
    await shot('09-edit');
    check('all buttons on the day page are at least 56 px', await js(`[...document.querySelectorAll('#days button,#tabs button')].filter(b=>b.offsetParent).every(b=>b.offsetHeight>=56&&b.offsetWidth>=56)`));
    await click('Merge with run 2');
    check('merging two runs works', await until(`${counts} === '2,2'`), await js(counts));
    await click('Undo last change');
    check('undo works', await until(`${counts} === '3,3'`), await js(counts));
    await js(`document.querySelector('#days .run .head button').click()`);
    await click('Split here');
    check('splitting a run works', await until(`${counts} === '4,3'`), await js(counts));
    await js(`document.querySelector('#days .run .head button').click()`);
    await click('Delete this run');
    check('deleting a run works', await until(`${counts} === '3,3'`), await js(counts));
    const kept = await js(`new Promise((ok)=>{const o=indexedDB.open('sinavigator');o.onsuccess=()=>{const r=o.result.transaction('points').objectStore('points').index('day').count('${day.id}');r.onsuccess=()=>{o.result.close();ok(r.result)}}})`);
    check('corrections keep every raw fix', kept === points.length, kept);
    await click('Show on map');
    await sleep(1200);
    const kinds = await js(`[...new Set(sinavigator.map.queryRenderedFeatures({layers:['trackDone']}).map(f=>f.properties.kind))].sort().join()`);
    check('runs and lift rides are drawn differently', /lift/.test(kinds) && /run/.test(kinds), kinds);
    await shot('10-day-on-map');
    await click('Back to today');
    check('back to today works', await until(`![...document.querySelectorAll('.banner')].some(b=>/Showing/.test(b.textContent))`));
  }],
];
