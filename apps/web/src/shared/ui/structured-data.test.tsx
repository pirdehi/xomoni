import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SOFTWARE_APPLICATION } from '@/shared/config/structured-data';
import { SoftwareApplicationJsonLd } from './structured-data';

describe('SoftwareApplicationJsonLd (#513)', () => {
  const html = renderToStaticMarkup(<SoftwareApplicationJsonLd />);

  it('is one JSON-LD script holding Xomoni’s SoftwareApplication, as the server writes it', () => {
    const match = /^<script type="application\/ld\+json">(.*)<\/script>$/.exec(html);
    expect(match).not.toBeNull();
    expect(JSON.parse(match![1]!)).toEqual(SOFTWARE_APPLICATION);
  });

  it('is data, not code: no src, no inline handler, and no markup inside', () => {
    expect(html).not.toMatch(/\ssrc=|\son\w+=/);
    expect(html.slice('<script type="application/ld+json">'.length, -'</script>'.length)).not.toContain('<');
  });
});
