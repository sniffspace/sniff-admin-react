import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, http, messageOf, NETWORK_MESSAGE, TIMEOUT_MESSAGE, UNREADABLE_MESSAGE, url, withParams } from '@/lib/http';
import { session } from '@/lib/session';

const okEnvelope = (data: unknown) => ({ success: '1', message: 'Done', type: 'ok', data });
const failEnvelope = (message: string, type = 'request_error') => ({ success: '0', message, type });

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('http - the envelope boundary', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    session.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('unwraps success "1" to data and sends JSON headers', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(okEnvelope({ id: 7 })));
    const data = await http.post<{ id: number }>('/spaces', { name: 'Park' });
    expect(data).toEqual({ id: 7 });
    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toBe('/api/spaces');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ name: 'Park' }));
  });

  it('a success "0" becomes an ApiError with the server\'s own message and type, even on HTTP 200', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(failEnvelope('Space not found.', 'not_found'), 200));
    await expect(http.get('/spaces/9')).rejects.toMatchObject({ message: 'Space not found.', type: 'not_found', status: 200 });
  });

  it('a 4xx/5xx envelope keeps the status and the message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(failEnvelope('Please enter a name.', 'validation'), 400));
    const error = await http.post('/spaces', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).type).toBe('validation');
    expect(messageOf(error)).toBe('Please enter a name.');
  });

  it('a 401 clears the session so the shell redirects once', async () => {
    session.set('tok', { id: 1, name: 'A', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: [], avatar: 'A' });
    fetchMock.mockResolvedValueOnce(jsonResponse(failEnvelope('Please sign in again.', 'login_token'), 401));
    await expect(http.get('/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(session.isSignedIn).toBe(false);
  });

  it('attaches the bearer token when signed in and omits it when not', async () => {
    /* A Response body can be read once, so each call gets a fresh one. */
    fetchMock.mockImplementation(async () => jsonResponse(okEnvelope(null)));
    await http.get('/x');
    expect((fetchMock.mock.calls[0]![1]?.headers as Record<string, string>).Authorization).toBeUndefined();
    session.set('secret-token', { id: 1, name: 'A', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: [], avatar: 'A' });
    await http.get('/x');
    expect((fetchMock.mock.calls[1]![1]?.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
  });

  it('no server -> status 0 network error with a human message', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = await http.get('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).isNetworkError).toBe(true);
    expect(messageOf(error)).toBe(NETWORK_MESSAGE);
  });

  it('a timeout -> status 0 timeout error', async () => {
    fetchMock.mockImplementationOnce((_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))));
    const error = await http.get('/slow', { timeoutMs: 10 }).catch((e: unknown) => e);
    expect((error as ApiError).isTimeout).toBe(true);
    expect(messageOf(error)).toBe(TIMEOUT_MESSAGE);
  });

  it('the caller\'s own abort is rethrown untouched (Query cancelling)', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce((_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))));
    const promise = http.get('/x', { signal: controller.signal });
    controller.abort();
    // Node and jsdom can supply different DOMException constructors for the same abort.
    expect(controller.signal.reason).toMatchObject({ name: 'AbortError' });
    expect(Object.prototype.toString.call(controller.signal.reason)).toBe('[object DOMException]');
    await expect(promise).rejects.toBe(controller.signal.reason);
  });

  it('an unreadable body on a 2xx is an error; a 204 is fine', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    await expect(http.get('/x')).rejects.toMatchObject({ message: UNREADABLE_MESSAGE });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(http.delete('/x')).resolves.toBeUndefined();
  });

  it('FormData goes through without a JSON content type (the browser sets the multipart boundary)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(okEnvelope({ ok: true })));
    const form = new FormData();
    form.append('file', new Blob(['x']), 'x.txt');
    await http.post('/upload', form);
    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(init.body).toBe(form);
  });
});

describe('url helpers', () => {
  it('joins base and path with exactly one slash', () => {
    expect(url('/spaces')).toBe('/api/spaces');
    expect(url('spaces')).toBe('/api/spaces');
  });
  it('drops empty params, repeats arrays, keeps zero and false', () => {
    expect(withParams('/x', { a: 1, b: undefined, c: null, d: '', e: ['p', 'q'], f: 0, g: false })).toBe('/x?a=1&e=p&e=q&f=0&g=false');
    expect(withParams('/x?y=1', { z: 2 })).toBe('/x?y=1&z=2');
    expect(withParams('/x', undefined)).toBe('/x');
  });
});
