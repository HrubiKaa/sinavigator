/** Thresholds of the ski tracker. First guesses, to be tuned with real GPX files. */
export const TRACKER = {
  /** Fixes less accurate than this are stored but not used for statistics. */
  maxAccuracyM: 35,
  /** Faster than this between two fixes is treated as a GPS jump. */
  maxPlausibleSpeedMs: 45,
  /** After this many rejected fixes in a row the new place is accepted, with a gap before it. */
  jumpConfirmPoints: 5,
  /** No fix for longer than this, while the place changed, is a gap. */
  gapSeconds: 30,
  gapMinDistanceM: 30,
  /** Top speed must be held for this many fixes in a row, within the time window. */
  topSpeedPoints: 3,
  topSpeedWindowS: 10,
  /** Speed from positions is measured over at least this long. */
  derivedSpeedSeconds: 3,
  /** The live speed is hidden when the last fix is older than this. */
  liveSpeedMaxAgeS: 10,
  /** An unfinished recording older than this is closed instead of continued. */
  staleRecordingHours: 6,
};
export type TrackerConfig = typeof TRACKER;
