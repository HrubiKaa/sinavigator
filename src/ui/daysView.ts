import { type DayAnalysis, type DaySummary, type LiftStats, type RunStats, seasonOf } from '../core/track/analyze';
import type { Edit } from '../core/track/runs';
import type { Day } from '../core/track/types';
import { h } from './dom';
import { clock, dayName, duration, km, kmh, metres } from './format';

export type DaysDeps = {
  list(): Promise<Day[]>;
  analyze(day: Day): Promise<DayAnalysis>;
  saveEdits(day: Day, edits: Edit[]): Promise<void>;
  showOnMap(day: Day, analysis: DayAnalysis): void;
  exportGpx(day: Day): void;
};

const grid = (...cells: [string, string][]): HTMLElement => h('div', { class: 'grid' }, ...cells.map(([label, value]) => h('div', {}, h('b', {}, value), h('span', {}, label))));
const top = (ms: number | null): string => (ms === null ? '–' : `${kmh(ms)} km/h`);

/** Earlier days, the season total, and the details of one day with corrections. */
export class DaysView {
  private readonly root: HTMLElement;
  private readonly deps: DaysDeps;

  constructor(root: HTMLElement, deps: DaysDeps) {
    this.root = root;
    this.deps = deps;
  }

  async showList(): Promise<void> {
    const days = (await this.deps.list()).sort((a, b) => (a.id < b.id ? 1 : -1));
    const rows: { day: Day; sum: DaySummary }[] = [];
    for (const day of days) rows.push({ day, sum: day.state === 'finished' && day.summary ? day.summary : (await this.deps.analyze(day)).summary });
    const out: HTMLElement[] = [h('h1', {}, 'My ski days')];
    if (!rows.length) out.push(h('p', {}, 'No recordings yet. Start one on the Track tab.'));
    for (const season of new Set(rows.map((r) => seasonOf(r.day.id)))) {
      const own = rows.filter((r) => seasonOf(r.day.id) === season).map((r) => r.sum);
      const total = (pick: (s: DaySummary) => number): number => own.reduce((n, s) => n + pick(s), 0);
      out.push(
        h('h2', {}, `Season ${season}`),
        grid(['days', String(own.length)], ['runs', String(total((s) => s.runs))], ['lift rides', String(total((s) => s.lifts))], ['distance', km(total((s) => s.distanceM))], ['vertical', metres(total((s) => s.dropM))], ['top speed', top(own.reduce<number | null>((m, s) => (s.topMs !== null && s.topMs > (m ?? -1) ? s.topMs : m), null))]),
        ...rows.filter((r) => seasonOf(r.day.id) === season).map(({ day, sum }) =>
          h('button', { type: 'button', class: 'day', onclick: () => void this.showDay(day) }, h('strong', {}, dayName(day.id)), h('span', {}, `${sum.runs} ${sum.runs === 1 ? 'run' : 'runs'} · ${km(sum.distanceM)} · ${metres(sum.dropM)} · top ${top(sum.topMs)}`)),
        ),
      );
    }
    this.root.replaceChildren(...out);
    this.root.scrollTop = 0;
  }

  async showDay(day: Day, keepScroll = false): Promise<void> {
    const scroll = this.root.scrollTop;
    const a = await this.deps.analyze(day);
    const s = a.summary;
    const edits = day.edits ?? [];
    const change = async (next: Edit[]): Promise<void> => {
      await this.deps.saveEdits(day, next);
      await this.showDay(day, true);
    };
    const button = (label: string, run: () => void, kind = '') => h('button', { type: 'button', class: kind, onclick: run }, label);
    const items = [...a.runs.map((r) => ({ t: r.start, e: this.runCard(r, a.runs[r.number], (e) => void change([...edits, e])) })), ...a.lifts.map((l) => ({ t: l.start, e: this.liftCard(l) }))].sort((x, y) => x.t - y.t);
    this.root.replaceChildren(
      h('div', { class: 'buttons' }, button('‹ All days', () => void this.showList()), button('Show on map', () => this.deps.showOnMap(day, a))),
      h('h1', {}, dayName(day.id)),
      grid(['runs', String(s.runs)], ['lift rides', String(s.lifts)], ['top speed', top(s.topMs)], ['distance', km(s.distanceM)], ['vertical', metres(s.dropM)], ['skiing', duration(s.skiSeconds)], ['on lifts', duration(s.liftSeconds)], ['stops', duration(s.restSeconds)], ['in queues', s.queueSeconds ? duration(s.queueSeconds) : '–']),
      s.missingSeconds > 60 ? h('p', { class: 'note' }, `Not recorded: ${duration(s.missingSeconds)}. These parts are not in the numbers.`) : '',
      ...items.map((x) => x.e),
      items.length ? '' : h('p', {}, 'No runs or lift rides found yet.'),
      edits.length ? h('div', { class: 'buttons' }, button('Undo last change', () => void change(edits.slice(0, -1)))) : '',
      h('div', { class: 'buttons' }, button('Export GPX', () => this.deps.exportGpx(day))),
      h('p', { class: 'foot' }, 'Runs and lift rides are recognised automatically and can be wrong. Your corrections never change the recorded positions.'),
    );
    this.root.scrollTop = keepScroll ? scroll : 0;
  }

  private runCard(r: RunStats, next: RunStats | undefined, change: (e: Edit) => void): HTMLElement {
    const tools = h('div', { class: 'tools', hidden: true });
    const time = h('b', {}, clock((r.start + r.end) / 2));
    const slider = h('input', { type: 'range', min: String(r.start), max: String(r.end), step: '1000', ariaLabel: 'Time of the split' });
    slider.value = String((r.start + r.end) / 2);
    slider.oninput = () => (time.textContent = new Date(Number(slider.value)).toLocaleTimeString('en-GB'));
    const button = (label: string, e: () => Edit, kind = '') => h('button', { type: 'button', class: kind, onclick: () => change(e()) }, label);
    tools.append(
      ...(next ? [button(`Merge with run ${next.number}`, () => ({ op: 'merge', a: r.end, b: next.start }))] : []),
      h('label', {}, h('span', {}, 'Split at ', time), slider),
      button('Split here', () => ({ op: 'split', t: Number(slider.value) })),
      button('Delete this run', () => ({ op: 'delete', t: r.start }), 'stop'),
    );
    return h('article', { class: 'run' },
      h('div', { class: 'head' }, h('div', {}, h('strong', {}, `Run ${r.number}`), h('span', {}, `${clock(r.start)} · ${duration(r.seconds)}`)), h('button', { type: 'button', onclick: () => (tools.hidden = !tools.hidden) }, 'Edit')),
      h('span', {}, `${km(r.distanceM)} · ${metres(r.dropM)} down · avg ${kmh(r.avgMs)} · top ${top(r.topMs)}`),
      r.pistes.length ? h('span', {}, r.pistes.join(', ')) : '',
      r.incomplete ? h('span', { class: 'note' }, 'Part of this run was not recorded.') : '',
      tools,
    );
  }

  private liftCard(l: LiftStats): HTMLElement {
    const wait = l.waitSeconds !== null ? ` · waited ${duration(l.waitSeconds)}` : '';
    return h('article', { class: 'lift' }, h('strong', {}, `${l.name ?? 'Unknown lift'}${l.direction === 'down' ? ' (down)' : ''}${l.uncertain ? ' ?' : ''}`), h('span', {}, `${clock(l.start)} · ${duration(l.seconds)}${wait}`));
  }
}
