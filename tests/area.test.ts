import { describe, expect, it } from 'vitest';
import { AREA_BOUNDS, isInside } from '../src/config/area';

describe('area bounds', () => {
  it('contains the town of Schladming', () => {
    expect(isInside(AREA_BOUNDS, 13.687, 47.394)).toBe(true);
  });

  it('does not contain places far away', () => {
    expect(isInside(AREA_BOUNDS, 19.04, 47.5)).toBe(false);
  });
});
