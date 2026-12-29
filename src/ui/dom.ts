type Child = Node | string | null | false | undefined;

/** Small helper to build elements: h('button', { onclick }, 'Start'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: className, ...rest } = props;
  if (className) e.className = className;
  Object.assign(e, rest);
  e.append(...children.filter((c): c is Node | string => c !== null && c !== false && c !== undefined));
  return e;
}

export const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
