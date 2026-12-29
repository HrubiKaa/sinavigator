import { describe, expect, it } from 'vitest';
import { Recorder } from '../src/app/recorder';
import { cleanPoints } from '../src/core/track/filter';
import { fix, memoryStore, T0 } from './helpers';

function setup() {
  const store = memoryStore();
  const clock = { t: T0 };
  return { store, clock, make: () => new Recorder(store, () => clock.t) };
}

describe('Recorder', () => {
  it('stores every fix at once, also the bad ones', async () => {
    const { store, make } = setup();
    const r = make();
    await r.start();
    await r.add(fix(1, 0, 0));
    await r.add(fix(2, 9000, 0, { acc: 500 }));
    expect(store.points.get(r.day!.id)).toHaveLength(2);
  });
  it('ignores fixes while paused', async () => {
    const { make } = setup();
    const r = make();
    await r.start();
    await r.pause();
    expect(await r.add(fix(1, 0, 0))).toBe(false);
    await r.resume();
    expect(await r.add(fix(2, 0, 0))).toBe(true);
  });
  it('continues after a crash and marks the lost time', async () => {
    const { clock, make } = setup();
    const a = make();
    await a.start();
    for (let i = 1; i <= 5; i++) await a.add(fix(i, i * 10, 0));
    clock.t = T0 + 20_000;
    const b = make();
    expect(await b.restore()).toBe('continued');
    expect(b.points).toHaveLength(5);
    await b.add(fix(21, 60, 0));
    const clean = cleanPoints(b.points, b.day!.events);
    expect(clean.at(-1)!.gapBefore).toBe(true);
  });
  it('keeps one recording per day', async () => {
    const { store, clock, make } = setup();
    const r = make();
    await r.start();
    await r.add(fix(1, 0, 0));
    await r.finish();
    clock.t = T0 + 3600_000;
    await r.start();
    expect(store.days.size).toBe(1);
    expect(r.points).toHaveLength(1);
  });
  it('closes a forgotten recording from an earlier day', async () => {
    const { store, clock, make } = setup();
    const a = make();
    await a.start();
    await a.add(fix(1, 0, 0));
    clock.t = T0 + 24 * 3600_000;
    const b = make();
    expect(await b.restore()).toBe('closed-old');
    expect(b.state).toBe('idle');
    expect([...store.days.values()][0]!.state).toBe('finished');
  });
  it('reports when saving fails and keeps the fix in memory', async () => {
    const { store, make } = setup();
    const r = make();
    await r.start();
    store.addPoint = async () => {
      throw new Error('disk full');
    };
    await r.add(fix(1, 0, 0));
    expect(r.saveFailed).toBe(true);
    expect(r.points).toHaveLength(1);
  });
});
