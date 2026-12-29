import { TRACKER } from '../config/tracker';
import type { Day, TrackEventType, TrackPoint } from '../core/track/types';
import type { TrackStore } from '../storage/db';

export function localDate(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export type RestoreResult = 'none' | 'paused' | 'continued' | 'closed-old';

/** Records one ski day. Every fix is written to the storage as soon as it arrives. */
export class Recorder {
  day: Day | null = null;
  points: TrackPoint[] = [];
  saveFailed = false;
  private readonly store: TrackStore;
  private readonly now: () => number;

  constructor(store: TrackStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  get state(): Day['state'] | 'idle' {
    return this.day?.state ?? 'idle';
  }

  /** After a reload or crash: continue what was running, and mark the time in between as not recorded. */
  async restore(): Promise<RestoreResult> {
    const days = (await this.store.listDays()).sort((a, b) => a.startedAt - b.startedAt);
    const open = days.filter((d) => d.state !== 'finished').at(-1);
    if (!open) {
      const today = days.find((d) => d.id === localDate(this.now()));
      if (today) await this.load(today);
      return 'none';
    }
    await this.load(open);
    const lastT = this.points.at(-1)?.t ?? open.events.at(-1)?.t ?? open.startedAt;
    if (this.now() - lastT > TRACKER.staleRecordingHours * 3600_000) {
      await this.setState('finished', 'finish', lastT);
      this.day = null;
      this.points = [];
      return 'closed-old';
    }
    if (open.state === 'paused') return 'paused';
    open.events.push({ t: lastT, type: 'interrupted' });
    await this.setState('recording', 'resume');
    return 'continued';
  }

  private async load(day: Day): Promise<void> {
    this.day = day;
    this.points = await this.store.getPoints(day.id);
  }

  /** Starts today's recording, or continues it if there already is one: one ski day is one recording. */
  async start(): Promise<void> {
    const t = this.now();
    const id = localDate(t);
    const existing = this.day?.id === id ? this.day : await this.store.getDay(id);
    if (existing) {
      await this.load(existing);
      await this.setState('recording', 'resume');
      return;
    }
    this.day = { id, startedAt: t, state: 'recording', events: [] };
    this.points = [];
    await this.setState('recording', 'start');
  }

  pause = (): Promise<void> => this.setState('paused', 'pause');
  resume = (): Promise<void> => this.setState('recording', 'resume');
  finish = (): Promise<void> => this.setState('finished', 'finish');

  /** Times of the lift buttons, used to measure the queue and to recognise lift rides. */
  async mark(type: 'atLift' | 'onLift'): Promise<void> {
    if (!this.day) return;
    this.day.events.push({ t: this.now(), type });
    await this.store.saveDay(this.day);
  }

  private async setState(state: Day['state'], event: TrackEventType, t = this.now()): Promise<void> {
    if (!this.day) return;
    this.day.state = state;
    this.day.events.push({ t, type: event });
    await this.store.saveDay(this.day);
  }

  /** Returns true if the fix belongs to the recording. */
  async add(p: TrackPoint): Promise<boolean> {
    if (!this.day || this.day.state !== 'recording') return false;
    if (p.t <= (this.points.at(-1)?.t ?? 0)) return false;
    this.points.push(p);
    try {
      await this.store.addPoint(this.day.id, p);
      this.saveFailed = false;
    } catch {
      this.saveFailed = true;
    }
    return true;
  }
}
