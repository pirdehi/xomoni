// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { SOFTWARE_APPLICATION } from '@/shared/config/structured-data';
import { SoftwareApplicationJsonLd } from './structured-data';

const OPEN = '<script type="application/ld+json">';

/** The script's text in `html`: what search engines read. */
const textIn = (html: string) => html.slice(html.indexOf(OPEN) + OPEN.length, html.indexOf('</script>'));

/** A Next.js page's part around the component, so React has a container to hydrate. */
function Page({ children }: { children?: ReactNode }) {
  return <main>{children}</main>;
}

describe('SoftwareApplicationJsonLd (#513)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is written by the server as one JSON-LD script holding Xomoni’s SoftwareApplication', () => {
    const html = renderToString(<SoftwareApplicationJsonLd />);
    expect(html.startsWith(OPEN)).toBe(true);
    expect(JSON.parse(textIn(html))).toEqual(SOFTWARE_APPLICATION);
  });

  it('is data, not code: no src, no inline handler, and no markup inside', () => {
    const html = renderToString(<SoftwareApplicationJsonLd />);
    expect(html).not.toMatch(/\ssrc=|\son\w+=/);
    expect(textIn(html)).not.toContain('<');
  });

  it('keeps the server’s script while hydrating it, and after: the same element, never made again', async () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(
      <Page>
        <SoftwareApplicationJsonLd />
      </Page>,
    );
    document.body.append(container);
    const server = container.querySelector('script');
    expect(server).not.toBeNull();
    await act(async () => {
      hydrateRoot(
        container,
        <Page>
          <SoftwareApplicationJsonLd />
        </Page>,
      );
    });
    // After the effects that compare the store again, too.
    await act(async () => {});
    expect(container.querySelectorAll('script')).toHaveLength(1);
    expect(container.querySelector('script')).toBe(server);
  });

  it('never makes the script when the browser draws the page itself, which Trusted Types would refuse', async () => {
    // A navigation inside the site, a page whose HTML came without the script, or a page React couldn't hydrate.
    const container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      createRoot(container).render(
        <Page>
          <SoftwareApplicationJsonLd />
        </Page>,
      );
    });
    expect(container.innerHTML).toBe('<main></main>');
  });
});
