import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { apiProxy } from '../vite.api-proxy';

afterEach(() => vi.useRealTimers());

it('keeps one media GET open during an API restart and returns the recovered response', async () => {
  vi.useFakeTimers();
  const proxy = Object.assign(new EventEmitter(), { web: vi.fn() });
  const options = apiProxy('http://localhost:3004', { warn: vi.fn() });
  options.configure?.(proxy as never, options);
  const req = { method: 'GET', headers: {}, url: '/api/media?page=1&per_page=25&sort=id&order=desc' };
  const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false, writeHead: vi.fn().mockReturnThis(), end: vi.fn() });
  const error = Object.assign(new Error('API is starting'), { code: 'ECONNREFUSED' });
  proxy.web.mockImplementation(() => res.writeHead(200).end('media_list'));
  proxy.emit('error', error, req, res);
  expect(res.writeHead).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1100);
  expect(proxy.web).toHaveBeenCalledTimes(1);
  expect(res.writeHead).toHaveBeenCalledWith(200);
});
