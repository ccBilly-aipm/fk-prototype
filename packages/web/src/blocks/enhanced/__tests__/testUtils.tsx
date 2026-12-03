import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Array<{ root: Root; container: HTMLElement }> = [];

export { act };

export function mount(element: ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  roots.push({ root, container });
  return container;
}

export function unmountAll(): void {
  while (roots.length > 0) {
    const entry = roots.pop();
    if (!entry) break;
    act(() => entry.root.unmount());
    entry.container.remove();
  }
}

export function findByText<T extends Element = HTMLElement>(
  scope: ParentNode,
  selector: string,
  text: string,
): T {
  const node = [...scope.querySelectorAll<T>(selector)].find((item) => item.textContent?.includes(text));
  if (!node) throw new Error(`${selector} containing "${text}" not found`);
  return node;
}

export function findButton(scope: ParentNode, text: string): HTMLButtonElement {
  return findByText<HTMLButtonElement>(scope, 'button', text);
}

export function findButtonByTitle(scope: ParentNode, title: string): HTMLButtonElement {
  const button = scope.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
  if (!button) throw new Error(`button with title "${title}" not found`);
  return button;
}

export function setInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const prototype =
    input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export function commitInput(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  setInputValue(input, value);
  act(() => {
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}
