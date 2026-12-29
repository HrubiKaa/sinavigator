import type { DaySummary } from './analyze';
import type { Edit } from './runs';

/** One GPS fix exactly as the phone reported it. Never changed after saving. */
export type TrackPoint = {
  /** Milliseconds since 1970. */
  t: number;
  lat: number;
  lon: number;
  alt: number | null;
  /** Horizontal accuracy in metres. */
  acc: number;
  /** Speed reported by the GPS in m/s. */
  speed: number | null;
};

export type TrackEventType = 'start' | 'pause' | 'resume' | 'interrupted' | 'finish' | 'atLift' | 'onLift';
export type TrackEvent = { t: number; type: TrackEventType };

export type RecordingState = 'recording' | 'paused' | 'finished';

/** One ski day is one recording. The id is the local date, for example 2026-12-30. */
export type Day = {
  id: string;
  startedAt: number;
  state: RecordingState;
  events: TrackEvent[];
  /** Corrections made by hand. The raw fixes stay as they are. */
  edits?: Edit[];
  /** Saved result for the list of days. Can always be calculated again from the fixes. */
  summary?: DaySummary;
};

/** A fix that passed the filter. `gapBefore` means the way from the previous fix was not measured. */
export type CleanPoint = TrackPoint & { gapBefore: boolean };
