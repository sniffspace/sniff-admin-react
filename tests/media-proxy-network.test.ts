// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer as createViteServer } from 'vite';
import { expect, it, vi } from 'vitest';
import { apiProxy } from '../vite.api-proxy';

/** Opens a loopback listener and returns its assigned port. */
async function listen(server: Server, port = 0) {
  await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

/** Closes just the listener started by the test. */
async function close(server: Server) {
  if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
}

it('delivers the original media GET through the real Vite proxy after a short restart', async () => {
  const media = '/api/media?page=1&per_page=25&sort=id&order=desc';
  const seen: string[] = [];
  const upstream = createServer((req, res) => {
    seen.push(req.method + ' ' + req.url);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: '1', data: { rows: [], total: 0 } }));
  });
  const port = await listen(upstream);
  await close(upstream);
  const options = apiProxy('http://127.0.0.1:' + port, { warn: vi.fn() });
  const vite = await createViteServer({ configFile: false, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, proxy: { '/api': options } } });
  const gateway = createServer(vite.middlewares);
  const local = 'http://127.0.0.1:' + await listen(gateway);
  try {
    const save = await fetch(local + media, { method: 'POST', body: '{}', signal: AbortSignal.timeout(4000) });
    expect(save.status).toBe(503);
    expect((await save.json()).type).toBe('api_starting');
    const response = fetch(local + media, { signal: AbortSignal.timeout(13000) });
    await new Promise(resolve => setTimeout(resolve, 475));
    await listen(upstream, port);
    const result = await response;
    expect(result.status).toBe(200);
    expect((await result.json()).data.total).toBe(0);
    expect(seen).toEqual(['GET ' + media]);
  } finally {
    await close(gateway);
    await close(upstream);
    await vite.close();
  }
}, 20000);
