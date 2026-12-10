import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { API_STARTING_MESSAGE, API_STARTING_TYPE, apiProxy, isRefused } from '../vite.api-proxy';

/**
 * Owner, 9 Dec 2026: the admin's dev server printed "http proxy error ... ECONNREFUSED" stack traces while node-admin
 * was starting (it connects to the database before it listens, and nodemon restarts it on every save). The proxy now
 * answers those few seconds with a clear 503 in the admin's own envelope and prints one short line instead.
 */

/** A stand-in for Vite's http-proxy server: an event emitter Vite adds its own error listener to after configure(). */
function proxyWith(target = 'http://localhost:3004', warn = vi.fn()) {
  const proxy = new EventEmitter();
  const options = apiProxy(target, { warn });
  options.configure?.(proxy as never, options);
  const viteOwnHandler = vi.fn();
  proxy.on('error', viteOwnHandler);
  return { proxy, options, warn, viteOwnHandler };
}

/** A stand-in for the browser's response, as Vite hands it to the error listeners. */
function response() {
  return {
    req: { url: '/api/auth/me' },
    headersSent: false,
    writableEnded: false,
    status: 0,
    headers: {} as Record<string, string>,
    body: '',
    writeHead(status: number, headers: Record<string, string>) {
      this.status = status;
      this.headers = headers;
      this.headersSent = true;
      return this;
    },
    end(body = '') {
      this.body = body;
      this.writableEnded = true;
      return this;
    },
  };
}

const refused = () => Object.assign(new Error('connect ECONNREFUSED ::1:3004'), { code: 'ECONNREFUSED' });
/* What Node 20+ raises when every address of "localhost" refused (the error in the owner's terminal). */
const refusedEverywhere = () => Object.assign(new AggregateError([refused(), refused()], ''), { code: 'ECONNREFUSED' });

describe('the dev proxy while node-admin is starting', () => {
  it('keeps the target and the changed origin the proxy had before', () => {
    const { options } = proxyWith('http://localhost:3999');
    expect({ target: options.target, changeOrigin: options.changeOrigin }).toEqual({ target: 'http://localhost:3999', changeOrigin: true });
  });

  it('answers a refused connection with a 503 in the admin envelope, never cached, and Vite prints no stack trace', () => {
    for (const error of [refused(), refusedEverywhere()]) {
      const { proxy, viteOwnHandler, warn } = proxyWith();
      const res = response();
      proxy.emit('error', error, res.req, res);
      expect(res.status).toBe(503);
      expect(res.headers).toEqual({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '1' });
      expect(JSON.parse(res.body)).toEqual({ success: '0', message: API_STARTING_MESSAGE, type: API_STARTING_TYPE, data: {} });
      expect(viteOwnHandler).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('http://localhost:3004');
      expect(String(warn.mock.calls[0]?.[0])).not.toContain('at internalConnectMultiple');
    }
    expect(API_STARTING_TYPE).toBe('api_starting');
    expect(API_STARTING_MESSAGE).toBe('The admin server is starting. Please try again in a moment.');
  });

  it('says so once per ten seconds, not once per request', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-09T12:24:02+11:00'));
      const { proxy, warn } = proxyWith();
      for (let i = 0; i < 5; i += 1) {
        const res = response();
        proxy.emit('error', refused(), res.req, res);
        expect(res.status).toBe(503);
      }
      expect(warn).toHaveBeenCalledTimes(1);
      vi.setSystemTime(new Date('2026-12-09T12:24:11+11:00'));
      proxy.emit('error', refused(), {}, response());
      expect(warn).toHaveBeenCalledTimes(1);
      vi.setSystemTime(new Date('2026-12-09T12:24:12+11:00'));
      proxy.emit('error', refused(), {}, response());
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves every other proxy error to Vite as before: the request may have reached the server', () => {
    const { proxy, viteOwnHandler, warn } = proxyWith();
    const res = response();
    const hangUp = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    proxy.emit('error', hangUp, res.req, res);
    expect(viteOwnHandler).toHaveBeenCalledTimes(1);
    expect(viteOwnHandler.mock.calls[0]?.[0]).toBe(hangUp);
    expect(res.status).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves a refused WebSocket, or an answer already started, to Vite as before', () => {
    const { proxy, viteOwnHandler } = proxyWith();
    const socket = { destroy: vi.fn() };
    proxy.emit('error', refused(), {}, socket);
    const started = response();
    started.headersSent = true;
    proxy.emit('error', refused(), started.req, started);
    expect(viteOwnHandler).toHaveBeenCalledTimes(2);
    expect(started.status).toBe(0);
  });

  it('passes every other event on untouched', () => {
    const { proxy } = proxyWith();
    const onProxyReq = vi.fn();
    proxy.on('proxyReq', onProxyReq);
    proxy.emit('proxyReq', 'a', 'b');
    expect(onProxyReq).toHaveBeenCalledWith('a', 'b');
  });

  it('tells a refused connection from anything else by its code', () => {
    expect(isRefused(refused())).toBe(true);
    expect(isRefused(refusedEverywhere())).toBe(true);
    for (const other of [new Error('ECONNREFUSED'), { code: 'ECONNRESET' }, null, undefined, 'ECONNREFUSED']) expect(isRefused(other)).toBe(false);
  });
});
