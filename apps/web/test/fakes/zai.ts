// A stub of Z.ai's chat completions API for the tests (#540): no test may call the real Z.ai. A server on 127.0.0.1
// that answers `POST /chat/completions` from a queue of scripted replies (a status, a body, headers, a delay) and keeps
// every request it got, so a test checks the shape and the key the client sent. Node's own modules only, so either
// test runner may use it. `isRealZai` names Z.ai's hosts, for the guard in test/setup.ts.
//
// The answers keep only the fields the gateway reads, in the shape of Z.ai's API v4 (docs.z.ai, checked 2026-12-01):
// `choices[0].message.content`, `choices[0].finish_reason`, `usage.prompt_tokens` and `.completion_tokens`, `model`;
// errors as `{"error": {"code": "1302", "message": "…"}}`.
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

/** A key for tests only: never a real one. */
export const TEST_ZAI_KEY = 'zai_test_not_a_key';

/** Whether `url` is one of Z.ai's own hosts (z.ai and its subdomains, and Zhipu's bigmodel.cn). */
export function isRealZai(url: string | URL): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return host === 'z.ai' || host.endsWith('.z.ai') || host === 'bigmodel.cn' || host.endsWith('.bigmodel.cn');
}

/** A successful completion's body, in Z.ai's shape, with `content`. */
export function completion(
  content: string,
  { finish = 'stop', model = 'glm-4.7-flash', tokensIn = 120, tokensOut = 40 } = {},
): Record<string, unknown> {
  return {
    id: 'stub-task',
    request_id: 'stub-request',
    created: 1_764_547_200,
    model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
    usage: { prompt_tokens: tokensIn, completion_tokens: tokensOut, total_tokens: tokensIn + tokensOut },
  };
}

/** An error's body, in Z.ai's shape. */
export function zaiError(code: string, message = 'stub error'): Record<string, unknown> {
  return { error: { code, message } };
}

/** One scripted reply: a status (200), a JSON body or raw text, headers, and a delay before answering. */
export interface StubReply {
  status?: number;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
  delayMs?: number;
}

/** One request the stub got. */
export interface StubRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: unknown;
}

/** The stub, running. */
export interface ZaiStub {
  /** Its base URL, `http://127.0.0.1:<port>`: the client's `baseUrl`. */
  url: string;
  /** Every request, in order. */
  requests: StubRequest[];
  /** Queues replies, answered in order; once they are used up, every request gets a completion of `{"ok": true}`. */
  reply(...replies: StubReply[]): void;
  /** Forgets the requests and the replies still queued, for the next test. */
  reset(): void;
  /** Stops it, dropping any request still waiting. */
  close(): Promise<void>;
}

const read = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
};

/** Starts the stub on 127.0.0.1, on a port the system picks. */
export async function startZaiStub(): Promise<ZaiStub> {
  const requests: StubRequest[] = [];
  const queue: StubReply[] = [];
  const sockets = new Set<Socket>();
  const timers = new Set<NodeJS.Timeout>();

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    void (async () => {
      const text = await read(request);
      let body: unknown = text;
      try {
        body = JSON.parse(text);
      } catch {
        // Kept as text: the test sees what was sent.
      }
      requests.push({ method: request.method ?? '', path: request.url ?? '', headers: request.headers, body });
      const reply = queue.shift() ?? { body: completion('{"ok": true}') };
      const answer = () => {
        if (response.destroyed) return;
        const payload = reply.raw ?? JSON.stringify(reply.body ?? completion('{"ok": true}'));
        response.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
        response.end(payload);
      };
      if (reply.delayMs) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          answer();
        }, reply.delayMs);
        timers.add(timer);
      } else answer();
    })();
  });
  server.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    reply: (...replies) => queue.push(...replies),
    reset: () => {
      requests.length = 0;
      queue.length = 0;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const timer of timers) clearTimeout(timer);
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
