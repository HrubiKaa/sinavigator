export const kmh = (ms: number | null): string => (ms === null ? '–' : String(Math.round(ms * 3.6)));

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  return hours ? `${hours} h ${String(minutes).padStart(2, '0')} min` : minutes ? `${minutes} min` : `${s} s`;
}

export const km = (m: number): string => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

/** Vertical metres, rounded to 10 because GPS altitude is not more exact than that. */
export const metres = (m: number | null): string => (m === null ? '–' : `${(Math.round(m / 10) * 10).toLocaleString('en-GB')} m`);

export const dayName = (id: string): string => new Date(`${id}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const clock = (t: number): string => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
