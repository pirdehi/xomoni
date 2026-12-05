import { vi } from 'vitest';

/**
 * Gives the page's body the size of the window, as a browser lays it out; `vi.restoreAllMocks()` takes it back.
 *
 * happy-dom lays nothing out, so the body measures 0 × 0, and Fluent's focus manager (tabster) then takes nothing on
 * the page for visible. A `Popover` with `trapFocus`, such as the sidebar's Connections panel, finds nothing in itself
 * to focus on opening, so its modal part never becomes the active one, and tabster hides it from assistive technology
 * (`aria-hidden`) a quarter second later. A test that found the panel within that quarter second passed, and one
 * slowed down by a busy machine lost it. With a body of the window's size, the focus moves into the panel, as in a
 * browser, and the panel stays readable while it is open.
 */
export function layOutBody(): void {
  vi.spyOn(document.body, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, window.innerWidth, window.innerHeight),
  );
}
