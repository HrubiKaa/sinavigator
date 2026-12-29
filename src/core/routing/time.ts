import { ROUTING } from '../../config/routing';
import type { Lift } from '../skiArea';

/** Seconds on a slope. `climb` is the height gained in metres, negative when going down. */
export function slopeSeconds(lengthM: number, climb: number, difficulty: string | null, level: number): number {
  const gradient = lengthM > 0 ? climb / lengthM : 0;
  if (gradient > ROUTING.flatGradient) return walkSeconds(lengthM);
  const speed = (ROUTING.levels.find((l) => l.level === level) ?? ROUTING.levels[2]!).kmh / 3.6;
  const factor = ROUTING.difficultyFactor[difficulty ?? 'unknown'] ?? 1;
  const slow = gradient > -ROUTING.flatGradient ? ROUTING.flatFactor : 1;
  return (lengthM / speed) * factor * slow;
}

export const walkSeconds = (lengthM: number): number => lengthM / (ROUTING.walkKmh / 3.6);

/** Travel time of a lift without waiting: the OSM value if there is one, otherwise from its length and type. */
export const liftSeconds = (lift: Pick<Lift, 'type' | 'duration'>, lengthM: number): number => lift.duration ?? lengthM / (ROUTING.liftMs[lift.type] ?? ROUTING.liftMsDefault);
