/** All numbers here are assumptions, NOT measured data. They will be replaced by measured times later. */
export const ROUTING = {
  /** Average speed with short stops, km/h. */
  levels: [
    { level: 1, name: 'Beginner', kmh: 8 },
    { level: 2, name: 'Advanced beginner', kmh: 13 },
    { level: 3, name: 'Intermediate', kmh: 20 },
    { level: 4, name: 'Advanced', kmh: 28 },
    { level: 5, name: 'Expert', kmh: 35 },
  ],
  /** Time on a slope is multiplied by this. */
  difficultyFactor: { novice: 1.1, easy: 1, intermediate: 1, advanced: 1.2, unknown: 1.2 } as Record<string, number>,
  /** Flatter than this is slow, steeper uphill than this is walking. */
  flatGradient: 0.03,
  flatFactor: 1.5,
  walkKmh: 3,
  /** Lift speed in m/s, used when OSM has no travel time. */
  liftMs: { cable_car: 8, gondola: 5, mixed_lift: 5, chair_lift: 4.5, 't-bar': 3, platter: 2.8, magic_carpet: 0.7 } as Record<string, number>,
  liftMsDefault: 3,
  defaultWaitMin: 5,

  /** Riding a lift down is chosen only if it saves more than this. Not added to the shown time. */
  liftDownPenaltyS: 1800,

  /** Ends of slopes that nearly touch another slope are joined within this distance. */
  joinM: 40,
  /** Lift stations are joined to every slope and station this close ... */
  stationM: 60,
  /** ... or, if there is none, to the closest one within this distance. Always listed for checking. */
  stationMaxM: 150,
  /** Never join places with a larger height difference. */
  joinMaxHeightM: 15,

  /** How far the start and the destination may be from the slopes. */
  startRadiusM: 150,
  targetRadiusM: 220,
  /** Slopes up to this much farther than the closest one are tried first. */
  spreadM: 40,
};

export type MaxDifficulty = 'blue' | 'red' | 'black';
export const ALLOWED: Record<MaxDifficulty, (string | null)[]> = {
  blue: ['novice', 'easy'],
  red: ['novice', 'easy', 'intermediate'],
  // A slope with unknown difficulty may be hard, so it is only used here.
  black: ['novice', 'easy', 'intermediate', 'advanced', null],
};
