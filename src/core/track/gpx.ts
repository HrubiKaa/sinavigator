import { cleanPoints, pausedRanges } from './filter';
import type { Day, TrackPoint } from './types';

const escape = (s: string): string => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1 with every raw fix. A new segment starts wherever the recording was not continuous. */
export function toGpx(day: Pick<Day, 'id' | 'events'>, raw: readonly TrackPoint[]): string {
  const gapTimes = new Set(cleanPoints(raw, day.events).filter((p) => p.gapBefore).map((p) => p.t));
  const pauses = pausedRanges(day.events);
  const segments: TrackPoint[][] = [];
  raw.forEach((p, i) => {
    const prev = raw[i - 1];
    const paused = prev && pauses.some(([a, b]) => a >= prev.t - 1000 && b <= p.t + 1000);
    if (!prev || paused || gapTimes.has(p.t)) segments.push([]);
    segments[segments.length - 1]!.push(p);
  });
  const pt = (p: TrackPoint): string =>
    `      <trkpt lat="${p.lat}" lon="${p.lon}">` +
    (p.alt === null ? '' : `<ele>${p.alt.toFixed(1)}</ele>`) +
    `<time>${new Date(p.t).toISOString()}</time>` +
    `<extensions><sn:accuracy>${p.acc.toFixed(1)}</sn:accuracy>${p.speed === null ? '' : `<sn:speed>${p.speed.toFixed(2)}</sn:speed>`}</extensions></trkpt>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Sinavigator" xmlns="http://www.topografix.com/GPX/1/1" xmlns:sn="https://hrubikaa.github.io/sinavigator/gpx">',
    '  <trk>',
    `    <name>${escape(`Ski day ${day.id}`)}</name>`,
    ...segments.flatMap((s) => ['    <trkseg>', ...s.map(pt), '    </trkseg>']),
    '  </trk>',
    '</gpx>',
    '',
  ].join('\n');
}
