// Runs before every unit test file (vitest.config.mts `test.setupFiles`): DOM matchers such as
// `toBeInTheDocument`, and unmounting whatever a component test rendered.
import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/dom';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { isRealPolar } from './fakes/polar';
import { isRealZai } from './fakes/zai';

// `findBy…` and `waitFor` wait up to 5 s: the full suite runs many files in parallel, and a page that renders
// hundreds of rows can take more than the default second under that load.
configure({ asyncUtilTimeout: 5000 });

// Fluent UI's styles (Griffel) are not inserted into the test DOM: tests assert behavior through roles, ARIA and
// `data-*` attributes, never computed CSS, and parsing thousands of generated rules in happy-dom made component tests
// about a third slower, enough to push them past their waits on a busy machine (ADR-0019).
if (typeof CSSStyleSheet !== 'undefined') CSSStyleSheet.prototype.insertRule = () => 0;

// happy-dom's Web Animations are partial: cancelling one rejects its `finished` promise with nothing to catch it,
// which Fluent UI's motion does whenever an accordion panel or dialog closes. Without `animate`, Fluent skips its
// animations, as it does in browsers without the API (ADR-0019).
if (typeof Element !== 'undefined') Reflect.deleteProperty(Element.prototype, 'animate');

// happy-dom lays nothing out, so `<body>` measures 0 × 0, and Tabster, Fluent UI's focus manager, takes a page with an
// empty body for a hidden frame where nothing is visible. A dialog then found no button to focus and focused its own
// surface, before Tabster knew the surface was a modal, so Tabster never made it the active one and could mark it
// hidden from assistive technology (#674). With a body the size of the window, a dialog focuses its first button, as
// in a browser.
if (typeof HTMLBodyElement !== 'undefined') {
  HTMLBodyElement.prototype.getBoundingClientRect = function () {
    return DOMRect.fromRect({ width: window.innerWidth, height: window.innerHeight });
  };
}

// No test reaches the real Polar (#420, ADR-0042): a request to polar.sh or its sandbox fails the test that made it.
// Tests hand the Polar client the fake in test/fakes/polar.ts instead. Nor the real Z.ai (#540): the brand AI's tests
// use the fake AI, or the stub server in test/fakes/zai.ts.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (URL.canParse(url) && isRealPolar(url))
    return Promise.reject(new Error(`A test called the real Polar (${url}): use the fake in test/fakes/polar.ts.`));
  if (URL.canParse(url) && isRealZai(url))
    return Promise.reject(new Error(`A test called the real Z.ai (${url}): use the fake AI or test/fakes/zai.ts.`));
  return realFetch(input, init);
};

// Fluent's focus manager, Tabster, held for the whole file, as the site's provider holds it while the site is open
// (`ModalHost` in src/shared/ui/fluent-provider.tsx, #315). Fluent discards Tabster when the last component using it
// unmounts, and with it the timer that shows the page again after a modal dialog: a dialog that left together with
// its page left the next page hidden from assistive technology, which the site never does (#674). Rendered with
// React directly, outside the DOM, so Testing Library's cleanup leaves it alone.
let releaseTabster: (() => void) | undefined;
beforeAll(async () => {
  if (typeof document === 'undefined') return;
  const [{ createElement }, { createRoot }, { act }, { useModalAttributes }] = await Promise.all([
    import('react'),
    import('react-dom/client'),
    import('@testing-library/react'),
    import('@fluentui/react-components'),
  ]);
  const TabsterHolder = () => {
    useModalAttributes();
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => {
    root.render(createElement(TabsterHolder));
  });
  releaseTabster = () => root.unmount();
  // A file that renders Fluent has it loaded already; one that doesn't loads it here, which takes a while on a busy machine.
}, 60_000);
afterAll(() => {
  releaseTabster?.();
});

afterEach(async () => {
  if (typeof document === 'undefined') return;
  const { cleanup } = await import('@testing-library/react');
  cleanup();
});
