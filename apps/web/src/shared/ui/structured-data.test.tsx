// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SOFTWARE_APPLICATION } from '@/shared/config/structured-data';
import { JSON_LD_ID, SoftwareApplicationJsonLd } from './structured-data';

const OPEN = `<script id="${JSON_LD_ID}" type="application/ld+json">`;

/** The component as the server renders it: with no document at all. */
function onServer(): string {
  vi.stubGlobal('document', undefined);
  try {
    return renderToStaticMarkup(<SoftwareApplicationJsonLd />);
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('SoftwareApplicationJsonLd (#513)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is written by the server as one JSON-LD script holding Xomoni’s SoftwareApplication', () => {
    const html = onServer();
    expect(html.startsWith(OPEN)).toBe(true);
    expect(html.endsWith('</script>')).toBe(true);
    const text = html.slice(OPEN.length, -'</script>'.length);
    expect(JSON.parse(text)).toEqual(SOFTWARE_APPLICATION);
  });

  it('is data, not code: no src, no inline handler, and no markup inside', () => {
    const html = onServer();
    expect(html).not.toMatch(/\ssrc=|\son\w+=/);
    expect(html.slice(OPEN.length, -'</script>'.length)).not.toContain('<');
  });

  it('keeps the server’s script in the browser while hydrating, so the page keeps its JSON-LD', () => {
    const server = document.createElement('script');
    server.id = JSON_LD_ID;
    server.type = 'application/ld+json';
    document.body.append(server);
    const { container } = render(<SoftwareApplicationJsonLd />);
    expect(container.querySelector(`#${JSON_LD_ID}`)).not.toBeNull();
  });

  it('never makes the script in the browser itself, which Trusted Types would refuse', () => {
    // A navigation inside the site, or a page whose HTML came without the script: the browser draws it alone.
    const { container } = render(<SoftwareApplicationJsonLd />);
    expect(container.innerHTML).toBe('');
    expect(document.getElementById(JSON_LD_ID)).toBeNull();
  });
});
