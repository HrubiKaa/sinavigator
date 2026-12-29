/** Thresholds for telling runs, lift rides and stops apart. First guesses, to be tuned with real GPX files. */
export const ANALYSIS = {
  /** Altitude is averaged over this many seconds before and after a fix. */
  altitudeSmoothS: 6,
  /** Hysteresis: only a climb or drop larger than this ends the previous movement. */
  climbM: 40,
  dropM: 20,
  /** A run needs at least this much drop and length. */
  minRunDropM: 20,
  minRunLengthM: 100,

  /** A lift ride follows the line of a known lift this closely, over at least this share of it. */
  liftRadiusM: 40,
  liftCoverage: 0.6,
  /** Leaving the lift line for longer than this ends the possible ride. */
  liftBreakS: 60,
  liftMinSpeedMs: 0.5,
  liftMaxSpeedMs: 13,
  /** Riding a lift down: very close to the line, with a steady speed. */
  liftDownMaxDistanceM: 12,
  liftDownSpeedVariation: 0.25,
  liftDownMaxSpeedMs: 8,
  /** A climb away from known lifts counts as a lift only if it is straight and not a walk or a bus. */
  unknownLiftStraightness: 0.93,
  unknownLiftSpeedMs: [1.8, 8] as [number, number],
  unknownLiftClimbMs: 0.25,
  /** During lost signal the ends must be this close to the lift stations to name the lift. */
  gapLiftRadiusM: 200,
  /** Pressing "On the lift" counts for a climb starting within this time. */
  liftButtonS: 300,
  /** Longer waits after "At the lift" are not believed. */
  maxQueueS: 5400,

  /** Staying within this circle for this long is a stop. */
  restRadiusM: 35,
  restS: 90,

  /** Gentle movement away from every slope for this long is not skiing (ski bus, walk). */
  offSlopeM: 60,
  offSlopeS: 60,
  offSlopeLengthM: 300,
  offSlopeMaxGradient: 0.08,

  /** A slope is listed for a run if at least this much of it was skied. */
  slopeRadiusM: 25,
  slopeMinLengthM: 100,
  /** Changes smaller than this are not added to the vertical metres. */
  verticalNoiseM: 4,
};
export type AnalysisConfig = typeof ANALYSIS;
