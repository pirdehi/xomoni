import { describe, expect, it } from 'vitest';
import { completion, isRealZai, startZaiStub, zaiError } from './zai';

describe('the Z.ai stub (#540)', () => {
  it("names Z.ai's own hosts, and only those", () => {
    for (const url of ['https://api.z.ai/api/paas/v4', 'https://z.ai', 'https://open.bigmodel.cn/api'])
      expect(isRealZai(url), url).toBe(true);
    for (const url of ['http://127.0.0.1:4020', 'https://notz.ai', 'https://z.ai.example.com'])
      expect(isRealZai(url), url).toBe(false);
  });

  it('answers its queue in order, then a default completion, and keeps each request', async () => {
    const stub = await startZaiStub();
    try {
      stub.reply({ status: 429, body: zaiError('1302'), headers: { 'retry-after': '2' } });
      const first = await fetch(`${stub.url}/chat/completions`, { method: 'POST', body: '{"model": "m"}' });
      expect(first.status).toBe(429);
      expect(first.headers.get('retry-after')).toBe('2');
      expect(await first.json()).toEqual(zaiError('1302'));
      const second = await fetch(`${stub.url}/chat/completions`, { method: 'POST', body: 'not json' });
      expect(await second.json()).toEqual(completion('{"ok": true}'));
      expect(stub.requests.map((request) => request.body)).toEqual([{ model: 'm' }, 'not json']);
    } finally {
      await stub.close();
    }
  });

  it('closes with an answer still waiting', async () => {
    const stub = await startZaiStub();
    stub.reply({ delayMs: 10_000 });
    const pending = fetch(`${stub.url}/chat/completions`, { method: 'POST', body: '{}' }).catch(() => 'dropped');
    await expect.poll(() => stub.requests.length).toBe(1);
    await stub.close();
    expect(await pending).toBe('dropped');
  });
});
