import { type MaxDifficulty, ROUTING } from '../config/routing';
import type { Endpoint, Leg, Preferences, Route, RouteResult } from '../core/routing/route';
import type { SkiArea } from '../core/skiArea';
import { $, h } from './dom';
import { duration, km } from './format';
import { describe } from './info';

export type Spot = { label: string; at: Endpoint };
export type RouteDeps = {
  area: SkiArea;
  position(): { lon: number; lat: number } | null;
  /** Lets the user tap the map. Null if cancelled. */
  pick(question: string): Promise<{ lon: number; lat: number } | null>;
  find(from: Endpoint, to: Endpoint, prefs: Preferences): RouteResult;
  draw(route: Route | null): void;
};

const COLORS: { max: MaxDifficulty; label: string }[] = [{ max: 'blue', label: 'Blue' }, { max: 'red', label: 'Red' }, { max: 'black', label: 'Black' }];
const minutes = (s: number): string => `approx. ${duration(Math.max(60, Math.round(s / 60) * 60))}`;

function loadPrefs(): Preferences {
  const standard: Preferences = { level: 2, max: 'red', waitMin: ROUTING.defaultWaitMin };
  try {
    const saved = JSON.parse(localStorage.getItem('route-prefs') ?? '{}') as Partial<Preferences>;
    return {
      level: ROUTING.levels.some((l) => l.level === saved.level) ? saved.level! : standard.level,
      max: COLORS.some((c) => c.max === saved.max) ? saved.max! : standard.max,
      waitMin: Number.isInteger(saved.waitMin) && saved.waitMin! >= 0 && saved.waitMin! <= 60 ? saved.waitMin! : standard.waitMin,
    };
  } catch {
    return standard;
  }
}

/** Route tab: start, destination, level, hardest slope, waiting time, and the result. */
export class RoutePanel {
  private readonly root: HTMLElement;
  private readonly deps: RouteDeps;
  private readonly prefs = loadPrefs();
  /** Null means the own position. */
  private from: Spot | null = null;
  private to: Spot | null = null;
  private result: RouteResult | null = null;
  private editing = true;

  constructor(root: HTMLElement, deps: RouteDeps) {
    this.root = root;
    this.deps = deps;
    this.render();
  }

  debug = () => ({ from: this.from, to: this.to, result: this.result });

  setTarget(spot: Spot): void {
    this.to = spot;
    this.calculate();
  }

  private calculate(): void {
    const from = this.from?.at ?? this.deps.position();
    this.result = from && this.to ? this.deps.find(from, this.to.at, this.prefs) : null;
    this.editing = !this.result?.ok;
    this.deps.draw(this.result?.ok ? this.result.route : null);
    this.render();
  }

  private change(part: Partial<Preferences>): void {
    Object.assign(this.prefs, part);
    try {
      localStorage.setItem('route-prefs', JSON.stringify(this.prefs));
    } catch {
      // Without storage the choice is only kept until the app is closed.
    }
    const editing = this.editing;
    this.calculate();
    if (editing) {
      this.editing = true;
      this.render();
    }
  }

  private async pick(which: 'from' | 'to'): Promise<void> {
    const p = await this.deps.pick(which === 'from' ? 'Tap the start on the map' : 'Tap the destination on the map');
    if (!p) return;
    this[which] = { label: 'Point on the map', at: p };
    this.calculate();
  }

  private render(): void {
    const button = (label: string, onclick: () => void, kind = '', props: Partial<HTMLButtonElement> = {}) => h('button', { type: 'button', class: kind, onclick, ...props }, label);
    const route = this.result?.ok ? this.result.route : null;
    const out: (HTMLElement | null)[] = [];
    if (route) {
      out.push(h('div', { class: 'route-head' }, h('div', {}, h('b', { id: 'route-time' }, minutes(route.seconds)), h('span', {}, `${km(route.distanceM)} · to ${this.to!.label}`)), this.editing ? null : button('Change', () => ((this.editing = true), this.render()))));
    }
    if (this.editing) {
      const level = h('select', { id: 'level', ariaLabel: 'My level', onchange: () => this.change({ level: Number(level.value) }) }, ...ROUTING.levels.map((l) => h('option', { value: String(l.level), selected: l.level === this.prefs.level }, `${l.level} ${l.name}`)));
      const wait = (d: number) => (): void => this.change({ waitMin: Math.max(0, Math.min(60, this.prefs.waitMin + d)) });
      out.push(
        h('div', { class: 'row' }, h('span', {}, 'From'), button(this.from?.label ?? 'My position', () => ((this.from = null), this.calculate()), 'wide', { id: 'route-from' }), button('Map', () => void this.pick('from'), '', { ariaLabel: 'Pick the start on the map' })),
        h('div', { class: 'row' }, h('span', {}, 'To'), button(this.to?.label ?? 'Choose hut or lift', () => this.choose(), 'wide', { id: 'route-to' }), button('Map', () => void this.pick('to'), '', { ariaLabel: 'Pick the destination on the map' })),
        h('div', { class: 'row' }, h('span', {}, 'Level'), level),
        h('div', { class: 'row' }, h('span', {}, 'Hardest'), ...COLORS.map((c) => button(c.label, () => this.change({ max: c.max }), `wide max-${c.max}`, { ariaPressed: String(c.max === this.prefs.max) }))),
        h('div', { class: 'row' }, h('span', {}, 'Wait'), button('−', wait(-1), '', { ariaLabel: 'Less waiting' }), h('b', { class: 'wide' }, `${this.prefs.waitMin} min per lift`), button('+', wait(1), '', { ariaLabel: 'More waiting' })),
      );
    }
    const message = this.message();
    if (message) out.push(h('p', { class: 'note', id: 'route-message' }, message));
    if (route) out.push(...this.steps(route));
    else out.push(h('p', { class: 'foot' }, 'Times are estimates. The app does not know what is open.'));
    this.root.replaceChildren(...out.filter((e): e is HTMLElement => e !== null));
  }

  private message(): string | null {
    const r = this.result;
    if (!r) return this.to && !this.from && !this.deps.position() ? 'Waiting for your position. You can also pick the start on the map.' : null;
    if (r.ok) return null;
    if (r.reason === 'none') {
      if (!r.easiest) return 'No continuous route found on the mapped slopes and lifts.';
      return `No route with ${this.prefs.max === 'blue' ? 'blue slopes only' : 'blue and red slopes'}. With ${r.easiest.max} slopes: ${minutes(r.easiest.seconds)}.`;
    }
    if (r.reason === 'start') return `The start is more than ${ROUTING.startRadiusM} m from every mapped slope and lift.`;
    return `The destination is more than ${ROUTING.targetRadiusM} m from every mapped slope and lift.`;
  }

  private steps(route: Route): HTMLElement[] {
    const line = (kind: string, title: string, detail: string) => h('li', { class: kind }, h('strong', {}, title), h('span', {}, detail));
    const gap = (m: number, what: string): HTMLElement | null => (m > 30 ? line('walk', what, `About ${Math.round(m / 10) * 10} m from the slope. This part is not checked.`) : null);
    const step = (l: Leg): HTMLElement => {
      if (l.kind === 'lift' || l.kind === 'liftDown') return line('lift', `${l.name ?? 'Lift without a name'}${l.kind === 'liftDown' ? ', ride DOWN' : ''}`, `${duration(l.seconds)} + ${duration(l.waitSeconds)} waiting${l.kind === 'liftDown' ? ' · ask at the lift if this is possible' : ''}`);
      if (l.kind === 'walk') return line('walk', 'Walk', `${km(l.distanceM)} · ${duration(l.seconds)}`);
      return line(`piste ${l.difficulty ?? 'unknown'}`, l.name ?? 'Slope without a name', `${km(l.distanceM)} · ${duration(l.seconds)}`);
    };
    // Very short links are part of the time, but only make the list harder to read.
    const legs = route.legs.filter((l) => l.kind === 'lift' || l.kind === 'liftDown' || l.distanceM >= 60 || route.legs.length < 3);
    const list = h('ol', { id: 'route-steps' }, gap(route.startGapM, 'To the start'), ...legs.map(step), gap(route.targetGapM, 'To the destination'));
    const again = this.from ? null : h('button', { type: 'button', onclick: () => this.calculate() }, 'Update from here');
    const clear = h('button', { type: 'button', onclick: () => ((this.to = null), this.calculate()) }, 'Clear');
    return [h('p', { class: 'foot' }, 'Estimate, not measured. The app does not know what is open: follow the signs.'), list, h('div', { class: 'buttons' }, again, clear)];
  }

  /** Full-screen list of huts, restaurants and lifts with a search field. */
  private choose(): void {
    const box = $<HTMLDialogElement>('#chooser');
    const { places, lifts } = this.deps.area;
    const rows = [
      ...places.map((p) => ({ label: p.name, detail: describe({ layer: 'places', properties: { ...p } }).detail, at: { lon: p.lon, lat: p.lat } as Endpoint, order: p.kind === 'hut' ? 0 : 1 })),
      ...lifts.items.filter((l) => l.info.name).map((l) => ({ label: l.info.name!, detail: `${describe({ layer: 'lifts', properties: { ...l.info } }).detail}, ${l.info.mountain}`, at: { liftId: l.info.id } as Endpoint, order: 2 })),
    ].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'de'));
    const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const list = h('div', { class: 'choices' });
    const search = h('input', { type: 'search', placeholder: 'Search huts and lifts', ariaLabel: 'Search huts and lifts' });
    const fill = (): void => {
      const found = rows.filter((r) => plain(`${r.label} ${r.detail}`).includes(plain(search.value.trim())));
      list.replaceChildren(...found.map((r) => h('button', { type: 'button', class: 'day', onclick: () => (box.close(), this.setTarget({ label: r.label, at: r.at })) }, h('strong', {}, r.label), h('span', {}, r.detail))), found.length ? '' : h('p', {}, 'Nothing found.'));
    };
    search.oninput = fill;
    fill();
    box.replaceChildren(h('div', { class: 'row' }, search, h('button', { type: 'button', onclick: () => box.close() }, 'Close')), list);
    box.showModal();
  }
}
