// Owner, 9 Dec 2026 (CHANGE-3402): the admin's dev proxy while node-admin is not listening yet.
//
// node-admin connects to the database before it opens its port, and nodemon restarts it on every
// save, so for a few seconds at each start the proxy's connection is refused. Vite then printed a
// full stack trace for every request and answered a bare 500, which the admin showed as "Could not
// load data". Here a refused connection - and only that, because then the request never reached
// the server - is answered with a 503 in the admin's own envelope (type "api_starting", which the
// admin waits on: src/lib/queryClient.ts), and one short line is printed at most every ten
// seconds. Every other proxy error still goes to Vite's own handler, as before. Only vite.config.ts
// uses this: the built admin talks to its API directly and never meets this proxy.
import type { Logger, ProxyOptions } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const API_STARTING_TYPE = 'api_starting';
export const API_STARTING_MESSAGE = 'The admin server is starting. Please try again in a moment.';
const REPORT_EVERY_MS = 10_000;

/** The part of the browser's response the answer needs (for a WebSocket Vite hands over a socket instead). */
interface ResponseLike {
  headersSent: boolean;
  writableEnded: boolean;
  writeHead(status: number, headers: Record<string, string>): ResponseLike;
  end(body?: string): unknown;
}

/**
 * Whether a proxy error is a refused connection: nothing listens at the target, so the request never arrived.
 *
 * @param error - What the proxy raised; Node 20+ raises an AggregateError when every address of a host refused.
 * @returns True only for the code ECONNREFUSED.
 */
export function isRefused(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ECONNREFUSED';
}

/**
 * Sends the "starting" 503 when the browser's response is a plain HTTP one that has not started yet.
 *
 * @param res - What Vite hands the error listener: the response, or a socket for a WebSocket.
 * @returns True when the answer was sent.
 */
function answerStarting(res: unknown, exhausted = false): boolean {
  const out = res as Partial<ResponseLike> | null | undefined;
  if (!out || typeof out.writeHead !== 'function' || out.headersSent || out.writableEnded) return false;
  (out as ResponseLike)
    .writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '1' })
    .end(JSON.stringify({ success: '0', message: exhausted ? 'The admin server is unavailable. Try again when it is running.' : API_STARTING_MESSAGE, type: exhausted ? 'api_offline' : API_STARTING_TYPE, data: {} }));
  return true;
}

/**
 * The proxy options for one path to the admin API: the same as before, plus the "starting" answer.
 *
 * @param target - The admin API's address, for example http://localhost:3004.
 * @param logger - Where the one short line goes (Vite's own logger, from vite.config.ts).
 * @returns The options for Vite's server.proxy.
 */
export function apiProxy(target: string, logger: Pick<Logger, 'warn'>): ProxyOptions {
  let lastReport = 0;
  return {
    target,
    changeOrigin: true,
    configure(proxy) {
      const attempts = new WeakMap<ServerResponse, number>();
      // Vite adds its own error listener after this one, and that listener always prints the stack;
      // a refused connection is answered here and not passed on, so it never reaches it.
      const emit = proxy.emit.bind(proxy) as (event: string | symbol, ...args: unknown[]) => boolean;
      proxy.emit = ((event: string | symbol, ...args: unknown[]) => {
        if (event === 'error' && isRefused(args[0])) {
          const req = args[1] as IncomingMessage;
          const res = args[2] as ServerResponse;
          const read = (req?.method === 'GET' || req?.method === 'HEAD') && !req.headers?.['transfer-encoding'] && !Number(req.headers?.['content-length']);
          const count = res ? attempts.get(res) ?? 0 : 0;
          if (read && res && typeof res.writeHead === 'function' && !res.headersSent && !res.writableEnded) {
            if (res.destroyed) return true;
            if (count < 5) {
              attempts.set(res, count + 1);
              const onClose = () => clearTimeout(timer);
              const timer = setTimeout(() => {
                res.off('close', onClose);
                if (!res.destroyed && !res.writableEnded) proxy.web(req, res, { target, changeOrigin: true });
              }, Math.min(250 * 2 ** count, 4000));
              res.once('close', onClose);
              return true;
            }
          }
          if (!answerStarting(res, read && count >= 5)) return emit(event, ...args);
          const now = Date.now();
          if (now - lastReport >= REPORT_EVERY_MS) {
            lastReport = now;
            logger.warn(`admin API at ${target} is not answering yet (connection refused); the admin is told to wait until it is.`, { timestamp: true });
          }
          return true;
        }
        return emit(event, ...args);
      }) as typeof proxy.emit;
    },
  };
}
