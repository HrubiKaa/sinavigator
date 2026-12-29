// Steps of the browser check. Every step gets the helpers from e2e.mjs.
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
    for (let i = 0; i < 25; i++) { await gps(13.72 + i * 0.00008, 47.37, { speed: 10 + i / 5, altitude: 1500 - i * 2 }); await sleep(200); }
    await gps(13.9, 47.5, { speed: 44 }); await sleep(250); // one impossible jump
    await gps(13.72 + 26 * 0.00008, 47.37, { speed: 15 }); await sleep(3300);
    await gps(13.72 + 27 * 0.00008, 47.37, { speed: 15 }); await sleep(500);
    check('current speed is shown', (await text('#speed')) === '54', await text('#speed'));
    const top = parseInt(await text('#max-speed'), 10);
    check('top speed ignores the jump', top >= 48 && top <= 54, await text('#max-speed'));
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
];
