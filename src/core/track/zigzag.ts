/**
 * Turning points of a noisy curve. The direction changes only after a rise of `up` or a fall of `down`,
 * so small bumps do not count. Returns the indexes, including the first and the last one.
 */
export function turningPoints(values: ArrayLike<number>, from: number, to: number, up: number, down: number): number[] {
  const out = [from];
  let dir = 0;
  let lo = from;
  let hi = from;
  const pivot = (i: number): void => {
    if (i > out[out.length - 1]!) out.push(i);
  };
  for (let i = from + 1; i <= to; i++) {
    const v = values[i]!;
    if (v < values[lo]!) lo = i;
    if (v > values[hi]!) hi = i;
    if (dir !== 1 && v - values[lo]! >= up) {
      pivot(lo);
      dir = 1;
      hi = i;
    } else if (dir !== -1 && values[hi]! - v >= down) {
      pivot(hi);
      dir = -1;
      lo = i;
    }
  }
  pivot(dir === 1 ? hi : dir === -1 ? lo : to);
  pivot(to);
  return out;
}

/** Metres descended, without counting noise smaller than `noise`. */
export function descentM(values: ArrayLike<number>, from: number, to: number, noise: number): number {
  let sum = 0;
  const pts = turningPoints(values, from, to, noise, noise);
  for (let i = 1; i < pts.length; i++) sum += Math.max(0, values[pts[i - 1]!]! - values[pts[i]!]!);
  return sum;
}
