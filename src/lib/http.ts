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
  /**
   * Whether the admin server never answered: the dev proxy said so in its own envelope, or a gateway
   * answered 502, 503 or 504 in its place. A 503 the admin server itself sends carries its own tag and is
   * its considered answer, so it does not count.
   */
  get isServerDown(): boolean {
    return this.type === 'api_starting' || this.type === 'api_offline' || this.type === SERVER_DOWN_TYPE;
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
/* A gateway in front of the admin server answers 502, 503 or 504 with a page of its own when the server is
   not running. That used to read "Request failed (502)." under the heading "Something went wrong", which
   told an admin nothing about what to do (owner, 21 Dec 2026). */
export const SERVER_DOWN_MESSAGE = 'The admin server is not answering. Try again in a moment.';
const SERVER_DOWN_TYPE = 'server_down';

/**
 * The error for an answer that is not the admin server's own envelope.
 *
 * @param status - The HTTP status of the answer.
 * @param payload - The parsed body, when there was one.
 * @returns "Server down" for a gateway's 502, 503 or 504; otherwise the status, as before.
 */
function bareFailure(status: number, payload: unknown): ApiError {
  if (status === 502 || status === 503 || status === 504) return new ApiError(SERVER_DOWN_MESSAGE, status, SERVER_DOWN_TYPE, payload);
  return new ApiError(`Request failed (${status}).`, status, 'request_error', payload);
}
export const UNREADABLE_MESSAGE = 'The server sent a response that could not be read.';

/** Joins without doubling or dropping the slash between the two halves. */
export function url(path: string): string {
  return `${BASE_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

export type ParamValue = string | number | boolean | undefined | null | ReadonlyArray<string | number>;

export interface RequestOptions {
  onUploadProgress?: (percent:number|null)=>void;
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

function authHeaders(json: boolean, token = session.token): HeadersInit {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (json) headers['Content-Type'] = 'application/json';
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

/** Sends multipart data with browser-reported progress, using the normal response and session handling. */
function uploadWithProgress(method:string,address:string,body:FormData,headers:HeadersInit,signal:AbortSignal,progress:(percent:number|null)=>void):Promise<Response>{
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason);return;}
    const xhr=new XMLHttpRequest();
    const abort=()=>xhr.abort();
    xhr.open(method,address);
    new Headers(headers).forEach((value,name)=>xhr.setRequestHeader(name,value));
    xhr.upload.onprogress=e=>progress(e.lengthComputable && e.total>0?Math.round(100*e.loaded/e.total):null);
    xhr.upload.onload=()=>progress(100);
    xhr.onload=()=>resolve(new Response(xhr.status===204?null:xhr.responseText,{status:xhr.status}));
    xhr.onerror=()=>reject(new Error(NETWORK_MESSAGE));
    xhr.onabort=()=>reject(signal.reason??new DOMException('Aborted','AbortError'));
    xhr.onloadend=()=>signal.removeEventListener('abort',abort);
    signal.addEventListener('abort',abort,{once:true});
    xhr.send(body);
  });
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const isMultipart = typeof FormData !== 'undefined' && body instanceof FormData;
  const mutation = method !== 'GET';
  if (mutation) resetReadSharing();
  const notify = (tone: 'success' | 'danger', message: string) => { if (mutation && !options.quiet) queueHttpToast(tone, message); };
  const { signal, clear } = combineSignals(options.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const requestToken = session.token;
  const generation = session.generation;
  let response: Response;
  try {
    const address=url(withParams(path,options.params));
    response = isMultipart && options.onUploadProgress ? await uploadWithProgress(method,address,body as FormData,authHeaders(false,requestToken),signal,options.onUploadProgress) : await fetch(address, {
      method,
      headers: authHeaders(body !== undefined && !isMultipart, requestToken),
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

  if (mutation) resetReadSharing();
  const isEmpty = response.status === 204 || response.headers.get('content-length') === '0';
  let payload: unknown;
  if (!isEmpty) {
    try {
      payload = (await response.json()) as unknown;
    } catch {
      if (response.ok) { notify('danger', UNREADABLE_MESSAGE); throw new ApiError(UNREADABLE_MESSAGE, response.status, 'unreadable'); }
    }
  }

  if (response.status !== 401 && generation !== session.generation) {
    throw new DOMException('The session changed.', 'AbortError');
  }
  if (response.status === 403 && isEnvelope(payload)) {
    if (payload.type === 'account_blocked') session.clear();
    else if (payload.type === 'permission' && path !== '/auth/me') window.dispatchEvent(new Event('admin-permission-changed'));
  }

  /* A 401 means the session is gone, expired or revoked. Clearing it here turns
     a wall of failing requests into one redirect to sign-in. */
  if (response.status === 401 && session.token === requestToken) session.clear();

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
    const failure = bareFailure(response.status, payload);
    notify('danger', failure.message);
    throw failure;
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
  const requestToken = session.token;
  const generation = session.generation;
  let response: Response;
  try {
    const headers = authHeaders(false, requestToken) as Record<string, string>;
    headers.Accept = 'text/csv, application/json';
    response = await fetch(url(withParams(path, options.params)), { method: 'GET', headers, signal, credentials: 'omit' });
  } catch (cause) {
    clear();
    if (options.signal?.aborted) throw cause;
    if (signal.aborted) throw new ApiError(TIMEOUT_MESSAGE, 0, 'timeout', cause);
    throw new ApiError(NETWORK_MESSAGE, 0, 'network', cause);
  }
  if (response.status === 401 && session.token === requestToken) session.clear();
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
    throw bareFailure(response.status, payload);
  }
  try {
    const blob = await response.blob();
    if (generation !== session.generation) throw new DOMException('The session changed.', 'AbortError');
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

interface PendingRead {
  controller: AbortController;
  promise: Promise<unknown>;
  readers: number;
}
const pendingReads = new Map<string, PendingRead>();

/** Prevents a fresh permission state or a post-mutation read from sharing an older in-flight response. */
export function resetReadSharing() { pendingReads.clear(); }

/** Shares one in-flight GET for identical requests while each caller owns its cancellation.
 * @param path - The endpoint being read.
 * @param options - Query parameters, signal and timeout for this read.
 * @returns The API response for the current session.
 */
function sharedRead<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const signal = options.signal;
  if (signal?.aborted) return Promise.reject(signal.reason);
  const target = new URL(url(withParams(path, options.params)), window.location.origin);
  target.searchParams.sort();
  const generation = session.generation;
  const key = JSON.stringify([generation, target.href, options.timeoutMs ?? DEFAULT_TIMEOUT_MS]);
  let read = pendingReads.get(key);
  if (!read) {
    const controller = new AbortController();
    const promise = Promise.resolve().then(() => {
      if (session.generation !== generation || !read?.readers) throw new DOMException('The read was cancelled.', 'AbortError');
      if (controller.signal.aborted) throw controller.signal.reason;
      return request<T>('GET', path, undefined, { ...options, signal: controller.signal });
    }).finally(() => { if (pendingReads.get(key)?.controller === controller) pendingReads.delete(key); });
    read = { controller, readers: 0, promise };
    pendingReads.set(key, read);
  }
  const active = read;
  active.readers++;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      active.readers--;
      reject(signal?.reason);
      if (!active.readers) {
        queueMicrotask(() => {
          if (!active.readers) {
            if (pendingReads.get(key) === active) pendingReads.delete(key);
            active.controller.abort();
          }
        });
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    active.promise.then(value => resolve(value as T), reject).finally(() => {
      signal?.removeEventListener('abort', onAbort);
      if (!signal?.aborted) active.readers--;
    });
  });
}

export const http = {
  download,
  get: sharedRead,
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

/**
 * The form field a refused request names (the API's `data.field`), so its message is shown under that
 * field (owner, 3 Dec 2026: validation messages sit under their field).
 *
 * @param {unknown} error - What the request threw.
 * @returns {string | null} The field's key, or null when the answer named none.
 */
export function fieldOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const field = (error.body as { data?: { field?: unknown } } | undefined)?.data?.field;
  return typeof field === 'string' && field ? field : null;
}
