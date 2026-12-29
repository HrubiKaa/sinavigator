import type { Day } from '../core/track/types';
import { h } from './dom';
import { duration, kmh } from './format';

export type TrackView = {
  state: Day['state'] | 'idle';
  speed: { ms: number | null; uncertain: boolean };
  maxMs: number | null;
  startedAt: number | null;
  points: number;
  accuracy: number | null;
  build: string;
};
export type TrackActions = Record<'start' | 'pause' | 'resume' | 'finish' | 'exportGpx', () => void>;

export class TrackPanel {
  private readonly speed = h('b', { id: 'speed' }, '–');
  private readonly max = h('b', { id: 'max-speed' }, '–');
  private readonly status = h('b', { id: 'rec-status' });
  private readonly gps = h('b', { id: 'gps-status' });
  private readonly buttons = h('div', { class: 'buttons' });
  private readonly foot = h('p', { class: 'foot' });
  private readonly actions: TrackActions;
  private key = '';

  constructor(root: HTMLElement, actions: TrackActions) {
    this.actions = actions;
    const cell = (label: string, value: HTMLElement) => h('div', {}, h('span', {}, label), value);
    root.append(h('div', { class: 'live' }, h('div', { class: 'speed' }, this.speed, h('span', {}, 'km/h')), h('div', { class: 'cells' }, cell('Top today', this.max), cell('Recording', this.status), cell('GPS', this.gps))), this.buttons, this.foot);
  }

  render(v: TrackView): void {
    this.speed.textContent = (v.speed.uncertain && v.speed.ms !== null ? '~' : '') + kmh(v.speed.ms);
    this.max.textContent = v.maxMs === null ? '–' : `${kmh(v.maxMs)} km/h`;
    const words = { idle: 'Off', recording: 'On', paused: 'Paused', finished: 'Finished' };
    this.status.textContent = v.state === 'recording' && v.startedAt ? `On · ${duration((Date.now() - v.startedAt) / 1000)}` : words[v.state];
    this.gps.textContent = v.accuracy === null ? 'Searching' : `±${Math.round(v.accuracy)} m`;
    this.foot.textContent = `Open or closed status is not known · build ${v.build}`;
    const key = `${v.state}${v.points > 0}`;
    if (key === this.key) return;
    this.key = key;
    const button = (label: string, action: () => void, kind = '') => h('button', { type: 'button', class: kind, onclick: action }, label);
    const a = this.actions;
    const main = {
      idle: [button('Start recording', a.start, 'go')],
      recording: [button('Pause', a.pause), button('Finish', a.finish, 'stop')],
      paused: [button('Resume', a.resume, 'go'), button('Finish', a.finish, 'stop')],
      finished: [button("Continue today", a.start, 'go')],
    }[v.state];
    this.buttons.replaceChildren(...main, ...(v.points > 0 && v.state !== 'recording' ? [button('Export GPX', a.exportGpx)] : []));
  }
}
