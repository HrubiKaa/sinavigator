import type { DaySummary } from '../core/track/analyze';
import type { Day } from '../core/track/types';
import { h } from './dom';
import { duration, km, kmh, metres } from './format';

export type TrackView = {
  state: Day['state'] | 'idle';
  speed: { ms: number | null; uncertain: boolean };
  summary: DaySummary | null;
  startedAt: number | null;
  points: number;
  accuracy: number | null;
  /** Time of the last "At the lift", while waiting. */
  waitingSince: number | null;
  build: string;
};
export type TrackActions = Record<'start' | 'pause' | 'resume' | 'finish' | 'exportGpx' | 'atLift' | 'onLift', () => void>;

export class TrackPanel {
  private readonly speed = h('b', { id: 'speed' }, '–');
  private readonly cells = { runs: h('b', { id: 'runs' }), top: h('b', { id: 'max-speed' }), distance: h('b', { id: 'distance' }), drop: h('b', { id: 'drop' }) };
  private readonly liftButtons = h('div', { class: 'buttons' });
  private readonly buttons = h('div', { class: 'buttons' });
  private readonly foot = h('p', { class: 'foot', id: 'rec-status' });
  private readonly atLift: HTMLButtonElement;
  private readonly actions: TrackActions;
  private key = '';

  constructor(root: HTMLElement, actions: TrackActions) {
    this.actions = actions;
    const cell = (label: string, value: HTMLElement) => h('div', {}, h('span', {}, label), value);
    const c = this.cells;
    this.atLift = h('button', { type: 'button', onclick: actions.atLift }, 'At the lift');
    this.liftButtons.append(this.atLift, h('button', { type: 'button', onclick: actions.onLift }, 'On the lift'));
    root.append(
      h('div', { class: 'live' }, h('div', { class: 'speed' }, this.speed, h('span', {}, 'km/h')), h('div', { class: 'cells' }, cell('Runs', c.runs), cell('Top', c.top), cell('Distance', c.distance), cell('Vertical', c.drop))),
      this.liftButtons,
      this.buttons,
      this.foot,
    );
  }

  render(v: TrackView): void {
    this.speed.textContent = (v.speed.uncertain && v.speed.ms !== null ? '~' : '') + kmh(v.speed.ms);
    const s = v.summary;
    this.cells.runs.textContent = String(s?.runs ?? 0);
    this.cells.top.textContent = s?.topMs == null ? '–' : `${kmh(s.topMs)} km/h`;
    this.cells.distance.textContent = km(s?.distanceM ?? 0);
    this.cells.drop.textContent = metres(s?.dropM ?? 0);
    const words = { idle: 'Not recording', recording: `Recording for ${v.startedAt ? duration((Date.now() - v.startedAt) / 1000) : ''}`, paused: 'Recording paused', finished: 'Recording finished' };
    this.foot.textContent = `${words[v.state]} · GPS ${v.accuracy === null ? 'searching' : `±${Math.round(v.accuracy)} m`} · open slopes not known · ${v.build}`;
    this.atLift.textContent = v.waitingSince ? `Waiting ${duration((Date.now() - v.waitingSince) / 1000)}` : 'At the lift';
    this.atLift.classList.toggle('on', v.waitingSince !== null);
    const key = `${v.state}${v.points > 0}`;
    if (key === this.key) return;
    this.key = key;
    this.liftButtons.hidden = v.state !== 'recording';
    const button = (label: string, action: () => void, kind = '') => h('button', { type: 'button', class: kind, onclick: action }, label);
    const a = this.actions;
    const main = {
      idle: [button('Start recording', a.start, 'go')],
      recording: [button('Pause', a.pause), button('Finish', a.finish, 'stop')],
      paused: [button('Resume', a.resume, 'go'), button('Finish', a.finish, 'stop')],
      finished: [button('Continue today', a.start, 'go')],
    }[v.state];
    this.buttons.replaceChildren(...main, ...(v.points > 0 && v.state !== 'recording' ? [button('Export GPX', a.exportGpx)] : []));
  }
}
