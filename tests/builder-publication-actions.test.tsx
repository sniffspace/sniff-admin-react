import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PublicationActions } from '../src/modules/builder/PublicationActions';
import { builderApi, type BuilderEntry } from '../src/modules/builder/api';
import { ApiError } from '../src/lib/http';
import { addDays, siteToday } from '../src/lib/day';

const entry = (more: Partial<BuilderEntry> = {}): BuilderEntry => ({
  exists: true, name: 'Park', address: '/park', content_type: 'blocks', serve_from_builder: true, live_version: 2,
  draft: { version: 3, hash: 'h' }, draft_token: '3.4', scheduled: [], ...more,
});
const open = (value: BuilderEntry, rights = { edit: true, publish: true }) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PublicationActions kind="page" pageKey="park" entry={value} canEdit={rights.edit} canPublish={rights.publish} />
  </QueryClientProvider>);

beforeEach(() => {
  vi.spyOn(builderApi, 'schedule').mockResolvedValue({ version: 3 });
  vi.spyOn(builderApi, 'cancelSchedule').mockResolvedValue({ version: 5 });
  vi.spyOn(builderApi, 'discard').mockResolvedValue({ draft_token: 'none' });
  vi.spyOn(builderApi, 'restore').mockResolvedValue({ draft_token: '4.1', version: 4 });
  vi.spyOn(builderApi, 'history').mockResolvedValue({ total: 5, rows: [
    { version: 5, state: 'scheduled', is_live: false, published_date: null, updated_date: '2026-12-14 11:00:00' },
    { version: 4, state: 'discarded', is_live: false, published_date: null, updated_date: '2026-12-14 10:30:00' },
    { version: 3, state: 'draft', is_live: false, published_date: null, updated_date: '2026-12-14 10:00:00' },
    { version: 2, state: 'published', is_live: true, published_date: '2026-12-10 09:00:00', updated_date: '2026-12-10 09:00:00' },
    { version: 1, state: 'published', is_live: false, published_date: '2026-12-01 09:00:00', updated_date: '2026-12-01 09:00:00' }] });
});
afterEach(() => vi.restoreAllMocks());

it('schedules the open draft for a Sydney day and time', async () => {
  const user = userEvent.setup();
  open(entry());
  await user.click(screen.getByRole('button', { name: 'Schedule draft' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Schedule' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose a day');
  expect(builderApi.schedule).not.toHaveBeenCalled();
  const times = within(within(dialog).getByRole('combobox', { name: 'Time (Sydney)' })).getAllByRole('option').map(item => item.textContent);
  expect([times[0], times[18], times[24], times[47]]).toEqual(['12:00 am', '9:00 am', '12:00 pm', '11:30 pm']);
  const day = addDays(siteToday(), 3);
  const [y, m, d] = day.split('-');
  await user.type(within(dialog).getByRole('textbox', { name: /Day/ }), `${d}/${m}/${y}`);
  await user.tab();
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Time (Sydney)' }), '18:30');
  await user.click(within(dialog).getByRole('button', { name: 'Schedule' }));
  await waitFor(() => expect(builderApi.schedule).toHaveBeenCalledWith('page', 'park', '3.4', `${day} 18:30:00`));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('keeps the dialog open with the reason when the server refuses the time', async () => {
  const user = userEvent.setup();
  vi.mocked(builderApi.schedule).mockRejectedValue(new ApiError('Choose a date and time in the future (Sydney time).', 400, 'validation'));
  open(entry());
  await user.click(screen.getByRole('button', { name: 'Schedule draft' }));
  const [y, m, d] = siteToday().split('-');
  await user.type(screen.getByRole('textbox', { name: /Day/ }), `${d}/${m}/${y}`);
  await user.tab();
  await user.click(screen.getByRole('button', { name: 'Schedule' }));
  expect(await screen.findByText(/in the future/)).toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('cancels one schedule after a question', async () => {
  const user = userEvent.setup();
  open(entry({ draft: null, draft_token: 'none', scheduled: [{ version: 5, publish_at: '2027-01-05 09:00:00' }] }));
  await user.click(screen.getByRole('button', { name: 'Cancel schedule for version 5' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel schedule' }));
  expect(builderApi.cancelSchedule).toHaveBeenCalledWith('page', 'park', 5);
});

it('discards the draft only after a question', async () => {
  const user = userEvent.setup();
  open(entry());
  await user.click(screen.getByRole('button', { name: 'Discard draft' }));
  expect(builderApi.discard).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard draft' }));
  expect(builderApi.discard).toHaveBeenCalledWith('page', 'park', '3.4');
});

it('restores an earlier version as a draft and says what it replaces', async () => {
  const user = userEvent.setup();
  open(entry());
  await user.click(screen.getByRole('button', { name: 'Restore a version' }));
  const choice = await screen.findByRole('combobox', { name: 'Version' });
  expect(within(choice).getAllByRole('option')).toHaveLength(2);
  expect(screen.getByRole('dialog')).toHaveTextContent('replaces your open draft');
  await user.selectOptions(choice, '1');
  await user.click(screen.getByRole('button', { name: 'Restore as draft' }));
  expect(builderApi.restore).toHaveBeenCalledWith('page', 'park', '3.4', 1);
});

it('offers each action only to a role that may use it, and only when there is something to act on', () => {
  const view = open(entry({ scheduled: [{ version: 5, publish_at: '2027-01-05 09:00:00' }] }), { edit: true, publish: false });
  expect(screen.queryByRole('button', { name: 'Schedule draft' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Cancel schedule/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Discard draft' })).toBeInTheDocument();
  view.unmount();
  open(entry({ draft: null, draft_token: 'none', live_version: 0 }));
  expect(screen.queryByRole('button')).toBeNull();
});
