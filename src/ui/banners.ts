import { $, h } from './dom';

type Banner = { text: string; action?: { label: string; run: () => void } };
const shown = new Map<string, string>();

/** Shows, changes or removes (null) one message at the top of the map. */
export function setBanner(id: string, banner: Banner | null): void {
  const next = banner ? banner.text + (banner.action?.label ?? '') : '';
  if ((shown.get(id) ?? '') === next) return;
  document.querySelector(`#banners [data-id="${id}"]`)?.remove();
  if (!banner) {
    shown.delete(id);
    return;
  }
  shown.set(id, next);
  const button: HTMLButtonElement = banner.action
    ? h('button', { type: 'button' as const, onclick: banner.action.run }, banner.action.label)
    : h('button', { type: 'button' as const, ariaLabel: 'Close message', onclick: () => box.remove() }, '✕');
  const box = h('div', { class: 'banner' }, h('span', {}, banner.text), button);
  box.dataset.id = id;
  $('#banners').append(box);
}
