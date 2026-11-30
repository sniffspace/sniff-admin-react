/**
 * The HTTP boundary. Every call to sniff-admin-node goes through here and
 * nowhere else: one place that knows the base URL, one place that understands
 * the envelope, one place that decides what a failure looks like.
 *
 *   const page = await http.get<ListResult<Space>>('/spaces', { params: { page: 2 } });
 *   await http.post<Space>('/spaces', draft);
 *
 * The API answers the SniffSpace envelope on every route:
 *   { success: "1" | "0", message, type, data }
 * `get/post/...` unwrap it: a "1" resolves with `data`, a "0" (or any non-2xx)
 * rejects with ApiError carrying the message and `type` the server chose, so a
 * screen can show the server's own words and branch on the tag.
 */
import { session } from './session';
import { queueHttpToast } from '@/hooks/useToast';

export interface Envelope<T> {
  success: '1' | '0';
  message: string;
  type: string;
  data?: T;
}

/**
 * What every failed request throws, whatever went wrong underneath.
 * `status` is 0 when the request never reached the server - the one case worth
 * telling apart ("there was no server" versus "the server said no").
 */
export class ApiError extends Error {
  readonly status: number;
  /** The server's machine tag (`not_found`, `validation`, `permission`…) or a client one. */
  readonly type: string;
  /** The parsed body, when there was one. */
  readonly body: unknown;

  constructor(message: string, status: number, type = 'request_error', body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.type = type;
    this.body = body;
  }

  get isNetworkError(): boolean {
    return this.status === 0 && this.type === 'network';
  }
  get isTimeout(): boolean {
    return this.status === 0 && this.type === 'timeout';
  }
  get isUnauthorised(): boolean {
    return this.status === 401;
  }
  get isForbidden(): boolean {
    return this.status === 403;
  }
}

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api';
const DEFAULT_TIMEOUT_MS = 20_000;
/** An export streams for as long as it needs; a large one can take a few minutes. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

export const NETWORK_MESSAGE = 'Could not reach the server. Check your connection and try again.';
export const TIMEOUT_MESSAGE = 'The server took too long to answer. Please try again.';
export const UNREADABLE_MESSAGE = 'The server sent a response that could not be read.';

/** Joins without doubling or dropping the slash between the two halves. */
export function url(path: string): string {
  return `${BASE_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

export type ParamValue = string | number | boolean | undefined | null | ReadonlyArray<string | number>;

export interface RequestOptions {
  /** Query's own signal, so a superseded or unmounted request is cancelled. */
  signal?: AbortSignal;
  /** Appended as a query string; `undefined`, `null` and `''` are dropped; arrays repeat the key. */
  params?: Record<string, ParamValue>;
  /** Per-request override of the 20 s default. */
  timeoutMs?: number;
  /** CHANGE-2832 - no fallback toast for this mutation: the screen says it all itself (the access-code popup, the bar). */
  quiet?: boolean;
}

export function withParams(path: string, params: RequestOptions['params']): string {
  if (!params) return path;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, String(item));
    } else {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;
}

function authHeaders(json: boolean): HeadersInit {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (json) headers['Content-Type'] = 'application/json';
  const token = session.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function combineSignals(own: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onAbort = () => controller.abort(own?.reason);
  if (own) {
    if (own.aborted) onAbort();
    else own.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      own?.removeEventListener('abort', onAbort);
    },
  };
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    ((value as Envelope<unknown>).success === '1' || (value as Envelope<unknown>).success === '0')
  );
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const isMultipart = typeof FormData !== 'undefined' && body instanceof FormData;
  const mutation = method !== 'GET';
  const notify = (tone: 'success' | 'danger', message: string) => { if (mutation && !options.quiet) queueHttpToast(tone, message); };
  const { signal, clear } = combineSignals(options.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url(withParams(path, options.params)), {
      method,
      headers: authHeaders(body !== undefined && !isMultipart),
      body: body === undefined ? undefined : isMultipart ? (body as FormData) : JSON.stringify(body),
      signal,
      credentials: 'omit',
    });
  } catch (cause) {
    clear();
    /* The caller's own cancel (Query moving on) is rethrown untouched so Query
       recognises it; our timeout and a real network failure become ApiErrors. */
    if (options.signal?.aborted) throw cause;
    if (cause instanceof DOMException && cause.name === 'TimeoutError') { notify('danger', TIMEOUT_MESSAGE); throw new ApiError(TIMEOUT_MESSAGE, 0, 'timeout', cause); }
    if (signal.aborted && signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError') {
      notify('danger', TIMEOUT_MESSAGE);
      throw new ApiError(TIMEOUT_MESSAGE, 0, 'timeout', cause);
    }
    notify('danger', NETWORK_MESSAGE);
    throw new ApiError(NETWORK_MESSAGE, 0, 'network', cause);
  }
  clear();

  const isEmpty = response.status === 204 || response.headers.get('content-length') === '0';
  let payload: unknown;
  if (!isEmpty) {
    try {
      payload = (await response.json()) as unknown;
    } catch {
      if (response.ok) { notify('danger', UNREADABLE_MESSAGE); throw new ApiError(UNREADABLE_MESSAGE, response.status, 'unreadable'); }
    }
  }

  /* A 401 means the session is gone, expired or revoked. Clearing it here turns
     a wall of failing requests into one redirect to sign-in. */
  if (response.status === 401) session.clear();

  if (isEnvelope(payload)) {
    if (payload.success === '1' && response.ok) { notify('success', payload.message || 'Saved.'); return payload.data as T; }
    notify('danger', payload.message || `Request failed (${response.status}).`);
    throw new ApiError(
      payload.message || `Request failed (${response.status}).`,
      response.status,
      payload.type || 'request_error',
      payload,
    );
  }

  if (!response.ok) {
    notify('danger', `Request failed (${response.status}).`);
    throw new ApiError(`Request failed (${response.status}).`, response.status, 'request_error', payload);
  }
  notify('success', 'Done.');
  return payload as T;
}

/**
 * A file answer (CSV export). The server checks first and refuses with the normal
 * JSON envelope (too many rows, nothing matches...), which becomes an ApiError
 * with its own words; otherwise the body is the file.
 */
async function download(path: string, options: RequestOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const { signal, clear } = combineSignals(options.signal, options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS);
  let response: Response;
  try {
    const headers = authHeaders(false) as Record<string, string>;
    headers.Accept = 'text/csv, application/json';
    response = await fetch(url(withParams(path, options.params)), { method: 'GET', headers, signal, credentials: 'omit' });
  } catch (cause) {
    clear();
    if (options.signal?.aborted) throw cause;
    if (signal.aborted) throw new ApiError(TIMEOUT_MESSAGE, 0, 'timeout', cause);
    throw new ApiError(NETWORK_MESSAGE, 0, 'network', cause);
  }
  if (response.status === 401) session.clear();
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || type.includes('application/json')) {
    clear();
    let payload: unknown;
    try {
      payload = (await response.json()) as unknown;
    } catch {
      payload = undefined;
    }
    if (isEnvelope(payload)) throw new ApiError(payload.message || `Request failed (${response.status}).`, response.status, payload.type || 'request_error', payload);
    throw new ApiError(`Request failed (${response.status}).`, response.status, 'request_error', payload);
  }
  try {
    const blob = await response.blob();
    const match = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '');
    return { blob, filename: match?.[1] ?? 'export.csv' };
  } finally {
    clear();
  }
}

/** Hands a downloaded file to the browser to save. */
export function saveFile(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export const http = {
  download,
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PATCH', path, body, options),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('DELETE', path, body, options),
};

/** The message to show for any thrown value - an ApiError's own words, else a generic line. */
export function messageOf(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
