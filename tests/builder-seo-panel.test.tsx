import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ToastViewport } from '../src/components/common/Toast';
import { toast } from '../src/hooks/useToast';
import { ApiError, http } from '../src/lib/http';
import { PageSeoPanel } from '../src/modules/builder/PageSeoPanel';

const blank = { title: '', description: '', canonical: '', og_title: '', og_description: '', og_image: '', twitter_title: '', twitter_description: '' };
const saved = { fields: { ...blank, title: 'Quiet park' }, token: 'none' };
const ADDRESS_REFUSAL = 'Enter the canonical address as a site path starting with /, or a full link starting with https://.';

/**
 * Opens the SEO panel of one built page, with the toasts on screen.
 *
 * @returns Nothing. The panel is in the document.
 */
function open() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PageSeoPanel open close={() => undefined} pageKey="park" builder canSave />
    <ToastViewport />
  </QueryClientProvider>);
}

beforeEach(() => {
  toast._reset();
  vi.spyOn(http, 'get').mockResolvedValue(saved);
});
afterEach(() => { vi.restoreAllMocks(); toast._reset(); });

it('puts a refused address under its own field, keeps what was typed and gives that field the keyboard', async () => {
  const user = userEvent.setup();
  const put = vi.spyOn(http, 'put').mockRejectedValue(new ApiError(ADDRESS_REFUSAL, 400, 'validation', { data: { field: 'fields.canonical' } }));
  open();
  const address = await screen.findByRole('textbox', { name: 'Canonical address' });
  await user.type(address, 'walks/quiet-park');
  await user.click(screen.getByRole('button', { name: 'Save SEO settings' }));
  await waitFor(() => expect(address).toHaveAccessibleDescription(ADDRESS_REFUSAL));
  expect(put).toHaveBeenCalledWith('/builder/page/park/seo', { fields: { ...saved.fields, canonical: 'walks/quiet-park' }, token: 'none' }, { quiet: true });
  expect(address).toHaveAttribute('aria-invalid', 'true');
  await waitFor(() => expect(address).toHaveFocus());
  expect(address).toHaveValue('walks/quiet-park');
  // Nothing beside the reason offers to throw away what was typed.
  expect(screen.queryByRole('button', { name: 'Reload saved SEO' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Page title' })).not.toHaveAttribute('aria-invalid', 'true');
  await user.type(address, '/');
  expect(address).not.toHaveAttribute('aria-invalid', 'true');
  expect(address).not.toHaveAccessibleDescription();
});

it('says a good save in a toast', async () => {
  const user = userEvent.setup();
  vi.spyOn(http, 'put').mockResolvedValue({ fields: { ...saved.fields, canonical: '/walks/quiet-park' }, token: 'a'.repeat(64) });
  open();
  await user.type(await screen.findByRole('textbox', { name: 'Canonical address' }), '/walks/quiet-park');
  await user.click(screen.getByRole('button', { name: 'Save SEO settings' }));
  expect(await screen.findByText('SEO settings saved')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Canonical address' })).toHaveValue('/walks/quiet-park');
});

it('says in a toast when the settings could not be saved, without offering to reload', async () => {
  const user = userEvent.setup();
  vi.spyOn(http, 'put').mockRejectedValue(new ApiError('The SEO settings could not be opened or saved. Please try again.', 503, 'page_seo'));
  open();
  await user.type(await screen.findByRole('textbox', { name: 'Page title' }), ' walks');
  await user.click(screen.getByRole('button', { name: 'Save SEO settings' }));
  expect(await screen.findByText('SEO settings not saved')).toBeInTheDocument();
  expect(screen.getByText('The SEO settings could not be opened or saved. Please try again.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reload saved SEO' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Page title' })).toHaveValue('Quiet park walks');
});

it('leaves a refused sharing picture marked at its own field, in markup that passes the HTML check', async () => {
  const user = userEvent.setup();
  const reason = 'Enter the sharing picture as a site path starting with /, or a full link starting with https://.';
  vi.spyOn(http, 'put').mockRejectedValue(new ApiError(reason, 400, 'validation', { data: { field: 'fields.og_image' } }));
  open();
  const picture = await screen.findByRole('textbox', { name: 'Sharing picture URL' });
  await user.type(picture, 'card');
  await user.click(screen.getByRole('button', { name: 'Save SEO settings' }));
  await waitFor(() => expect(picture).toHaveAccessibleDescription(reason));
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: 'Canonical address' })).not.toHaveAttribute('aria-invalid', 'true');
  // The test ends with the reason on screen, so the markup check of the test setup reads this state.
});

it('offers the saved version when somebody else changed the SEO settings', async () => {
  const user = userEvent.setup();
  vi.spyOn(http, 'put').mockRejectedValue(new ApiError('Someone changed the SEO settings. Reopen SEO to see the latest version.', 409, 'page_seo'));
  open();
  await user.type(await screen.findByRole('textbox', { name: 'Page title' }), ' walks');
  await user.click(screen.getByRole('button', { name: 'Save SEO settings' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone changed the SEO settings.');
  vi.mocked(http.get).mockResolvedValue({ fields: { ...blank, title: 'Park by the creek' }, token: 'b'.repeat(64) });
  await user.click(screen.getByRole('button', { name: 'Reload saved SEO' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Page title' })).toHaveValue('Park by the creek'));
  expect(screen.queryByRole('alert')).toBeNull();
});
