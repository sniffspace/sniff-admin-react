import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ApiError, http, messageOf, SERVER_DOWN_MESSAGE } from '@/lib/http';
import { shouldRetry } from '@/lib/queryClient';
import { session } from '@/lib/session';
import { ErrorState } from '@/components/common/States';

/*
 * Owner, 21 Dec 2026: most modules showed "Something went wrong" while the admin API was not running.
 * The cause was the heading, not the screens: only a request that never left the browser (status 0)
 * counted as "no server", so the dev proxy's own "the admin server is unavailable" answer (503) and a
 * gateway's bare 502/503/504 were headed like an unknown fault. These tests pin which answers mean
 * "the server never answered" and which are the server's own considered answer.
 */

const html = (status: number): Response => new Response('<html><body>Bad Gateway</body></html>', { status, headers: { 'content-type': 'text/html' } });
const envelope = (status: number, type: string, message: string): Response =>
  new Response(JSON.stringify({ success: '0', message, type, data: {} }), { status, headers: { 'content-type': 'application/json' } });

describe('an answer that means the admin server is not running', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    session.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([502, 503, 504])('a bare %i from a gateway says the server is not answering, not "Request failed"', async (status) => {
    fetchMock.mockResolvedValueOnce(html(status));
    const error = await http.get('/customers').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(status);
    expect((error as ApiError).isServerDown).toBe(true);
    expect(messageOf(error)).toBe(SERVER_DOWN_MESSAGE);
  });

  it('a bare 500 is still an unknown fault with its status', async () => {
    fetchMock.mockResolvedValueOnce(html(500));
    const error = await http.get('/customers').catch((e: unknown) => e);
    expect((error as ApiError).isServerDown).toBe(false);
    expect(messageOf(error)).toBe('Request failed (500).');
  });

  it.each(['api_offline', 'api_starting'])('the dev proxy\'s own "%s" answer counts, in its own words', async (type) => {
    fetchMock.mockResolvedValueOnce(envelope(503, type, 'The admin server is unavailable. Try again when it is running.'));
    const error = await http.get('/customers').catch((e: unknown) => e);
    expect((error as ApiError).isServerDown).toBe(true);
    expect(messageOf(error)).toBe('The admin server is unavailable. Try again when it is running.');
  });

  it('a 503 the admin server itself sent is NOT "server down": it answered', async () => {
    fetchMock.mockResolvedValueOnce(envelope(503, 'identity_unavailable', 'The sign-in service could not be updated right now.'));
    const error = await http.get('/customers/7').catch((e: unknown) => e);
    expect((error as ApiError).isServerDown).toBe(false);
    expect(messageOf(error)).toBe('The sign-in service could not be updated right now.');
  });

  it('an export refused by a gateway says the same', async () => {
    fetchMock.mockResolvedValueOnce(html(502));
    const error = await http.download('/customers/export.csv').catch((e: unknown) => e);
    expect((error as ApiError).isServerDown).toBe(true);
    expect(messageOf(error)).toBe(SERVER_DOWN_MESSAGE);
  });

  it('a bare gateway answer is asked again once, exactly as before', async () => {
    fetchMock.mockResolvedValueOnce(html(502));
    const error = await http.get('/customers').catch((e: unknown) => e);
    expect(shouldRetry(0, error)).toBe(true);
    expect(shouldRetry(1, error)).toBe(false);
  });
});

describe('the error state heading', () => {
  it.each([
    ['the dev proxy gave up', new ApiError('The admin server is unavailable. Try again when it is running.', 503, 'api_offline')],
    ['the server is still starting', new ApiError('The admin server is starting. Please try again in a moment.', 503, 'api_starting')],
    ['a gateway answered in its place', new ApiError('The admin server is not answering. Try again in a moment.', 502, 'server_down')],
    ['the request never left the browser', new ApiError('Could not reach the server. Check your connection and try again.', 0, 'network')],
  ])('says the server could not be reached when %s', (_case, error) => {
    render(<ErrorState error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the server');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).toHaveTextContent(error.message);
  });

  it.each([
    ['an unknown fault', new ApiError('Request failed (500).', 500)],
    ['the server\'s own 503', new ApiError('The sign-in service could not be updated right now.', 503, 'identity_unavailable')],
    ['a refused request', new ApiError('You do not have permission to do that.', 403, 'permission')],
  ])('keeps "Something went wrong" for %s, with the server\'s words', (_case, error) => {
    render(<ErrorState error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Could not reach the server');
    expect(screen.getByRole('alert')).toHaveTextContent(error.message);
  });
});

/*
 * A record that is not there (an old link, a record removed since the list was loaded) is the server's
 * considered answer, not a fault. It used to be headed "Something went wrong" on every record page.
 */
describe('the error state heading for a record that does not exist', () => {
  it('says "Not found" with the server\'s own words', () => {
    render(<ErrorState error={new ApiError('That customer does not exist.', 404, 'not_found')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not found');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).toHaveTextContent('That customer does not exist.');
  });

  it('still offers Try again when the screen gives one', () => {
    render(<ErrorState error={new ApiError('That booking does not exist.', 404, 'not_found')} onRetry={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
