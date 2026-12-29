import { registerSW } from 'virtual:pwa-register';
import { AREA_BOUNDS, isInside } from './config/area';
import { TRACKER } from './config/tracker';
import { exportFile } from './app/exportFile';
import { loadSkiArea } from './app/mapData';
import { PositionWatcher } from './app/position';
import { Recorder } from './app/recorder';
import { keepScreenOn } from './app/wakeLock';
import { buildGraph, type SkiGraph } from './core/routing/graph';
import { type Endpoint, findRoute } from './core/routing/route';
import { analyzeDay, type DayAnalysis } from './core/track/analyze';
import { cleanPoints } from './core/track/filter';
import { toGpx } from './core/track/gpx';
import { speedsMs } from './core/track/speed';
import type { Day, TrackPoint } from './core/track/types';
import { openStore } from './storage/db';
import { setBanner } from './ui/banners';
import { DaysView } from './ui/daysView';
import { $, h } from './ui/dom';
import { dayName, duration } from './ui/format';
import { describe, showInfo } from './ui/info';
import { SkiMap } from './ui/map';
import { RoutePanel } from './ui/routePanel';
import { TrackPanel } from './ui/trackPanel';
import './style.css';

declare const __BUILD_ID__: string;

/** Set while the user picks a place for the route. */
let picking: ((p: { lon: number; lat: number } | null) => void) | null = null;
const skiMap = new SkiMap('map', (picked, lon, lat) => {
  if (picking) {
    picking({ lon, lat });
    return;
  }
  if (!picked || !routePanel) {
    showInfo(picked);
    return;
  }
  const { properties } = picked;
  const place = area?.places.find((p) => picked.layer === 'places' && p.id === properties.id);
  const at: Endpoint = picked.layer === 'lifts' ? { liftId: String(properties.id) } : place ?? { lon, lat };
  showInfo(picked, h('button', { type: 'button', class: 'go', onclick: () => {
    showInfo(null);
    selectTab('Route');
    routePanel.setTarget({ label: describe(picked).title, at });
  } }, 'Route here'));
});
const mapLoaded = new Promise((resolve) => skiMap.map.once('load', resolve));
const gps = new PositionWatcher();
const [store, area] = await Promise.all([openStore(), loadSkiArea().catch(() => null)]);
if (!area) setBanner('data', { text: 'The map data could not be loaded. Open the app once with internet.' });
const recorder = new Recorder(store);

// ---------- app updates: never reload during a recording ----------
registerSW({ immediate: true });
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recorder.state !== 'recording') location.reload();
    else setBanner('update', { text: 'New version ready. It will be used the next time you open the app.' });
  });
}

// ---------- statistics and track, always recalculated from the raw fixes ----------
let live: DayAnalysis | null = null;
/** Day shown on the map instead of today. */
let viewing: string | null = null;
let analysedAt = 0;
let pauseMs = 10_000;
const analyze = (day: Day, points: readonly TrackPoint[]): DayAnalysis => analyzeDay(points, day.events, day.edits ?? [], area);

function refresh(force = false): void {
  const visible = document.visibilityState === 'visible';
  if (force || (visible && Date.now() - analysedAt >= pauseMs)) {
    const t = performance.now();
    live = recorder.day ? analyze(recorder.day, recorder.points) : null;
    // A long day takes longer to calculate, so do it less often to save battery.
    pauseMs = Math.max(10_000, (performance.now() - t) * 60);
    analysedAt = Date.now();
    if (!viewing) skiMap.setTrack(live?.points ?? [], live?.segments ?? []);
  } else if (visible && !viewing) {
    const from = live?.points.at(-1)?.t ?? 0;
    let i = recorder.points.length;
    while (i > 0 && recorder.points[i - 1]!.t >= from) i--;
    skiMap.setTail(cleanPoints(recorder.points.slice(i), recorder.day?.events));
  }
  if (visible) renderPanel();
}

function liveSpeed(): { ms: number | null; uncertain: boolean } {
  const p = gps.last;
  if (!p || Date.now() - p.t > TRACKER.liveSpeedMaxAgeS * 1000) return { ms: null, uncertain: false };
  const uncertain = p.acc > TRACKER.maxAccuracyM;
  if (p.speed !== null) return { ms: p.speed, uncertain };
  return { ms: speedsMs(cleanPoints(recorder.points.slice(-15))).at(-1) ?? null, uncertain: true };
}

const exportDay = (day: Day, points: readonly TrackPoint[]): void => void exportFile(`sinavigator-${day.id}.gpx`, 'application/gpx+xml', toGpx(day, points));

const panel = new TrackPanel($('#panel'), {
  start: () => {
    skiMap.setFollow(true);
    void run(() => recorder.start());
  },
  pause: () => run(() => recorder.pause()),
  resume: () => run(() => recorder.resume()),
  finish: () => run(() => recorder.finish()),
  atLift: () => run(() => recorder.mark('atLift')),
  onLift: () => run(() => recorder.mark('onLift')),
  exportGpx: () => recorder.day && exportDay(recorder.day, recorder.points),
});

function waitingSince(): number | null {
  const last = recorder.day?.events.filter((e) => e.type === 'atLift' || e.type === 'onLift').at(-1);
  if (recorder.state !== 'recording' || last?.type !== 'atLift') return null;
  // Boarding without pressing "On the lift" is recognised from the track.
  return live?.lifts.some((l) => l.start >= last.t) || Date.now() - last.t > 5400_000 ? null : last.t;
}

function renderPanel(): void {
  panel.render({ state: recorder.state, speed: liveSpeed(), summary: live?.summary ?? null, startedAt: recorder.day?.startedAt ?? null, points: recorder.points.length, accuracy: gps.last?.acc ?? null, waitingSince: waitingSince(), build: __BUILD_ID__ });
}

async function run(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch {
    setBanner('storage', { text: 'Saving on this phone failed. Free up some storage, then try again.' });
  }
  await onStateChange();
}

async function onStateChange(): Promise<void> {
  const recording = recorder.state === 'recording';
  if (recording) {
    gps.start();
    void navigator.storage?.persist?.();
  }
  refresh(true);
  if (recorder.state === 'finished' && recorder.day && live) {
    setBanner('interrupted', null);
    setBanner('signal', null);
    recorder.day.summary = live.summary;
    await store.saveDay(recorder.day).catch(() => {});
  }
  const awake = await keepScreenOn(recording);
  setBanner('screen', recording && !awake ? { text: 'This phone cannot keep the screen on. Turn off auto-lock, otherwise the recording stops when the screen locks.' } : null);
}

// ---------- earlier days ----------
const pointsOf = (day: Day): Promise<TrackPoint[]> => (day.id === recorder.day?.id ? Promise.resolve(recorder.points) : store.getPoints(day.id));

function stopViewing(): void {
  viewing = null;
  setBanner('viewing', null);
  refresh(true);
}

const days = new DaysView($('#days'), {
  list: async () => (await store.listDays()).map((d) => (d.id === recorder.day?.id ? recorder.day : d)),
  analyze: async (day) => analyze(day, await pointsOf(day)),
  async saveEdits(day, edits) {
    day.edits = edits;
    day.summary = analyze(day, await pointsOf(day)).summary;
    await store.saveDay(day);
    if (day.id === recorder.day?.id) refresh(true);
  },
  showOnMap(day, analysis) {
    selectTab('Track');
    viewing = day.id;
    setBanner('viewing', { text: `Showing ${dayName(day.id)}`, action: { label: 'Back to today', run: stopViewing } });
    skiMap.setTrack(analysis.points, analysis.segments);
    skiMap.fitTo(analysis.points);
  },
  exportGpx: (day) => void pointsOf(day).then((points) => exportDay(day, points)),
});

// ---------- route ----------
let graph: SkiGraph | null = null;
const routePanel = area && new RoutePanel($('#route'), {
  area,
  position: () => gps.last,
  pick: (question) =>
    new Promise((resolve) => {
      picking?.(null);
      picking = (p) => {
        picking = null;
        setBanner('pick', null);
        resolve(p);
      };
      setBanner('pick', { text: question, action: { label: 'Cancel', run: () => picking?.(null) } });
    }),
  find: (from, to, prefs) => findRoute((graph ??= buildGraph(area)), from, to, prefs),
  draw: (route) => skiMap.setRoute(route),
});
if (!area) $('#route').append(h('p', {}, 'The map data could not be loaded.'));

// ---------- tabs ----------
type Tab = 'Track' | 'Route' | 'Days';
const tabs: Record<Tab, HTMLElement> = { Track: $('#panel'), Route: $('#route'), Days: $('#days') };
const tabButtons = (Object.keys(tabs) as Tab[]).map((name) => h('button', { type: 'button', onclick: () => selectTab(name) }, name));
$('#tabs').append(...tabButtons);
function selectTab(name: Tab): void {
  for (const [key, view] of Object.entries(tabs)) view.hidden = key !== name;
  tabButtons.forEach((b) => b.setAttribute('aria-current', String(b.textContent === name)));
  picking?.(null);
  $('main').hidden = name === 'Days';
  if (name === 'Days') void days.showList();
  else skiMap.map.resize();
}
selectTab('Track');

// ---------- GPS ----------
gps.onProblem = (problem) => {
  const texts = {
    denied: 'Location is blocked. Allow it for this site in the phone settings, then open the app again.',
    unavailable: 'The phone cannot find its position right now.',
    unsupported: 'This browser has no location support.',
  };
  setBanner('gps', problem ? { text: texts[problem] } : null);
};
gps.onFix = (p: TrackPoint) => {
  setBanner('signal', null);
  setBanner('outside', isInside(AREA_BOUNDS, p.lon, p.lat) ? null : { text: 'You are outside the mapped ski area.' });
  if (document.visibilityState === 'visible') skiMap.setPosition(p);
  void recorder.add(p).then((added) => {
    setBanner('storage', recorder.saveFailed ? { text: 'The last positions could not be saved. Export the GPX before closing the app.' } : null);
    if (added) refresh();
    else renderPanel();
  });
};

setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const age = gps.last ? (Date.now() - gps.last.t) / 1000 : 0;
  if (recorder.state === 'recording' && age > TRACKER.gapSeconds) setBanner('signal', { text: 'No GPS signal. The missing part will be marked on the track.' });
  if (gps.last && age > TRACKER.gapSeconds) skiMap.setPosition(gps.last, true);
  renderPanel();
}, 5000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') {
    // Without a recording nothing needs the GPS in the background, so save the battery.
    if (recorder.state !== 'recording') gps.stop();
    return;
  }
  if (!started) return;
  gps.restart();
  if (recorder.state === 'recording') {
    const last = recorder.points.at(-1)?.t;
    const silent = last ? (Date.now() - last) / 1000 : 0;
    if (silent > TRACKER.gapSeconds) setBanner('interrupted', { text: `The recording was interrupted for ${duration(silent)} while the app was in the background. This part is missing.` });
    void onStateChange();
  }
});

// ---------- map buttons ----------
const locate = $<HTMLButtonElement>('#locate');
skiMap.onFollowChange = () => locate.classList.toggle('on', skiMap.follow);
locate.onclick = () => {
  gps.start();
  skiMap.setFollow(true);
  if (gps.last) skiMap.setPosition(gps.last);
};

// ---------- start ----------
let started = false;
const restored = await recorder.restore();
if (restored === 'continued') {
  const [interrupted, resumed] = recorder.day!.events.slice(-2);
  const lost = Math.max(1, (resumed!.t - interrupted!.t) / 1000);
  setBanner('interrupted', { text: `The app was closed during the recording. It continues now, ${duration(lost)} is missing.` });
}
if (restored === 'closed-old') setBanner('interrupted', { text: 'An unfinished recording from earlier was closed and saved.' });
started = true;
await onStateChange();
void mapLoaded.then(() => {
  refresh(true);
  document.documentElement.dataset.map = 'ready';
});

const safety = $<HTMLDialogElement>('#safety');
safety.onclose = () => gps.start();
safety.showModal();

// Only for checking the app from the browser console.
Object.assign(window, { sinavigator: { map: skiMap.map, recorder, gps, area, live: () => live, route: () => routePanel?.debug() } });
