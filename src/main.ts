import { registerSW } from 'virtual:pwa-register';
import { AREA_BOUNDS, isInside } from './config/area';
import { TRACKER } from './config/tracker';
import { exportFile } from './app/exportFile';
import { PositionWatcher } from './app/position';
import { Recorder } from './app/recorder';
import { keepScreenOn } from './app/wakeLock';
import { cleanPoints } from './core/track/filter';
import { toGpx } from './core/track/gpx';
import { speedsMs, topSpeedMs } from './core/track/speed';
import type { TrackPoint } from './core/track/types';
import { openStore } from './storage/db';
import { setBanner } from './ui/banners';
import { $ } from './ui/dom';
import { duration } from './ui/format';
import { SkiMap } from './ui/map';
import { showInfo } from './ui/info';
import { TrackPanel } from './ui/trackPanel';
import './style.css';

declare const __BUILD_ID__: string;

const skiMap = new SkiMap('map', (picked) => showInfo(picked));
const gps = new PositionWatcher();
const store = await openStore();
const recorder = new Recorder(store);

// ---------- app updates: never reload during a recording ----------
const updateApp = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (recorder.state !== 'recording') void updateApp(true);
    else setBanner('update', { text: 'New version ready. It will be used after you finish the recording.' });
  },
});

// ---------- statistics and track, recalculated from the raw fixes ----------
let maxMs: number | null = null;
let lastRefresh = 0;
function refresh(force = false): void {
  const now = Date.now();
  if (!force && (document.visibilityState !== 'visible' || now - lastRefresh < 3000)) return;
  lastRefresh = now;
  const clean = cleanPoints(recorder.points, recorder.day?.events);
  maxMs = topSpeedMs(clean, speedsMs(clean));
  skiMap.setTrack(clean, force);
  renderPanel();
}

function liveSpeed(): { ms: number | null; uncertain: boolean } {
  const p = gps.last;
  if (!p || Date.now() - p.t > TRACKER.liveSpeedMaxAgeS * 1000) return { ms: null, uncertain: false };
  const uncertain = p.acc > TRACKER.maxAccuracyM;
  if (p.speed !== null) return { ms: p.speed, uncertain };
  const tail = cleanPoints(recorder.points.slice(-15));
  return { ms: speedsMs(tail).at(-1) ?? null, uncertain: true };
}

const panel = new TrackPanel($('#panel'), {
  start: () => {
    skiMap.setFollow(true);
    void run(() => recorder.start());
  },
  pause: () => run(() => recorder.pause()),
  resume: () => run(() => recorder.resume()),
  finish: () => run(() => recorder.finish()),
  exportGpx: () => {
    if (recorder.day) void exportFile(`sinavigator-${recorder.day.id}.gpx`, 'application/gpx+xml', toGpx(recorder.day, recorder.points));
  },
});

function renderPanel(): void {
  panel.render({ state: recorder.state, speed: liveSpeed(), maxMs, startedAt: recorder.day?.startedAt ?? null, points: recorder.points.length, accuracy: gps.last?.acc ?? null, build: __BUILD_ID__ });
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
  const awake = await keepScreenOn(recording);
  setBanner('screen', recording && !awake ? { text: 'This phone cannot keep the screen on. Turn off auto-lock, otherwise the recording stops when the screen locks.' } : null);
  refresh(true);
}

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
  });
  renderPanel();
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
  const lost = (resumed!.t - interrupted!.t) / 1000;
  setBanner('interrupted', { text: `The app was closed during the recording. It continues now, ${duration(lost)} is missing.` });
}
if (restored === 'closed-old') setBanner('interrupted', { text: 'An unfinished recording from earlier was closed and saved.' });
started = true;
await onStateChange();
skiMap.map.once('load', () => {
  refresh(true);
  document.documentElement.dataset.map = 'ready';
});

const safety = $<HTMLDialogElement>('#safety');
safety.onclose = () => gps.start();
safety.showModal();

// Only for checking the app from the browser console.
Object.assign(window, { sinavigator: { map: skiMap.map, recorder, gps } });
