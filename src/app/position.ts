import type { TrackPoint } from '../core/track/types';

export type PositionProblem = 'denied' | 'unavailable' | 'unsupported';

/** One GPS watch for the whole app: the dot on the map and the recorder share it. */
export class PositionWatcher {
  last: TrackPoint | null = null;
  onFix: (p: TrackPoint) => void = () => {};
  onProblem: (p: PositionProblem | null) => void = () => {};
  private id: number | null = null;

  start(): void {
    if (this.id !== null) return;
    if (!('geolocation' in navigator)) {
      this.onProblem('unsupported');
      return;
    }
    this.id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        // Some phones report a wrong clock for the fix, then the arrival time is the better value.
        const t = Math.abs(Date.now() - timestamp) < 3600_000 ? Math.round(timestamp) : Date.now();
        const number = (v: number | null): number | null => (v !== null && Number.isFinite(v) ? v : null);
        this.last = { t, lat: coords.latitude, lon: coords.longitude, alt: number(coords.altitude), acc: coords.accuracy, speed: number(coords.speed) };
        this.onProblem(null);
        this.onFix(this.last);
      },
      (e) => {
        // A timeout is not an error: the watch goes on and the "no signal" message covers it.
        if (e.code !== e.TIMEOUT) this.onProblem(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable');
        if (e.code === e.PERMISSION_DENIED) this.stop();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
  }

  stop(): void {
    if (this.id !== null) navigator.geolocation.clearWatch(this.id);
    this.id = null;
  }

  /** Phones often stop the watch in the background without telling the page. */
  restart(): void {
    this.stop();
    this.start();
  }
}
