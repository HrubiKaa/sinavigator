import { $, h } from './dom';
import type { Picked } from './map';

const LEVELS: Record<string, string> = { novice: 'Easy (beginner)', easy: 'Easy (blue)', intermediate: 'Medium (red)', advanced: 'Difficult (black)' };
const LIFTS: Record<string, string> = { cable_car: 'Cable car', gondola: 'Gondola', mixed_lift: 'Gondola and chairlift', chair_lift: 'Chairlift', 't-bar': 'T-bar', platter: 'Platter lift', magic_carpet: 'Magic carpet' };
const PLACES: Record<string, string> = { hut: 'Mountain hut', restaurant: 'Restaurant', cafe: 'Café', bar: 'Bar', pub: 'Pub', fast_food: 'Snacks' };

export function describe(picked: Picked): { title: string; detail: string } {
  const p = picked.properties;
  if (picked.layer === 'lifts') return { title: String(p.name ?? 'Lift without a name'), detail: LIFTS[String(p.type)] ?? 'Lift' };
  if (picked.layer === 'places') return { title: String(p.name), detail: PLACES[String(p.kind)] ?? 'Place' };
  return { title: [p.ref, p.name].filter(Boolean).join(' ') || 'Slope without a name', detail: `Slope, ${LEVELS[String(p.difficulty)] ?? 'difficulty unknown'}` };
}

export function showInfo(picked: Picked | null, ...actions: HTMLElement[]): void {
  const box = $('#info');
  box.hidden = !picked;
  if (!picked) return;
  const { title, detail } = describe(picked);
  box.replaceChildren(
    h('div', {}, h('strong', {}, title), h('span', {}, `${detail} · ${String(picked.properties.mountain ?? '')}`.replace(/ · $/, '')), h('small', {}, 'Not known if open today')),
    ...actions,
    h('button', { type: 'button', ariaLabel: 'Close', onclick: () => (box.hidden = true) }, '✕'),
  );
}
