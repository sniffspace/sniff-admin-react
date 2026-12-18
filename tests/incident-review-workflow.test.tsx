import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, saveFile } from '@/lib/http';
import type * as Http from '@/lib/http';
import IncidentReportPage from '@/modules/incidents/IncidentReportPage';
import { incidents, type IncidentDetail } from '@/modules/incidents/api';

const access = vi.hoisted(() => ({ loading: false, revealed: true, edit: true, links: true }));
vi.mock('@/modules/identity', () => ({
  useIdentityAccess: () => access,
  IdentityAccessBar: () => <div>Access to real customer details</div>,
}));
vi.mock('@/context/useAuth', () => ({
  useAuth: () => ({ can: (key: string) => key === 'incidents.edit' ? access.edit : key === 'incidents.view' || access.links }),
}));
vi.mock('@/lib/http', async original => ({ ...await original<typeof Http>(), saveFile: vi.fn() }));

let detail: IncidentDetail;
beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Object.assign(access, { loading: false, revealed: true, edit: true, links: true });
  detail = {
    report: {
      id: 7, reference: 'GIR-7', status: 'new', space_id: 3, space_name: 'Lake Park', booking_number: 'B21',
      booking_id: 21, incident_date: '2026-11-01', created_date: '2026-11-01T02:30:00Z', user_id: 12,
      guest_full_name: 'Example Guest', guest_email: 'guest@example.test', guest_mobile: '0412345678',
    },
    revealed: true,
    answers: [
      { id: 1, section_title: 'What happened', field_label: 'Approximate time', answer_text: '2:15 pm', item_number: null },
      { id: 2, section_title: 'What happened', field_label: 'Describe what happened, step by step', answer_text: 'At the gate.\nSecond line.', item_number: null },
      { id: 3, section_title: 'Injured person (if not you)', field_label: 'Full name', answer_text: 'Example Visitor', item_number: null },
      { id: 4, section_title: 'Your details (the Guest who made the Booking)', field_label: 'Are you the injured person?', answer_text: 'No', item_number: null },
      { id: 5, section_title: 'Reporting and witnesses', field_label: 'Other explanation', answer_text: 'Original witness note', item_number: 2 },
    ],
    files: [{ id: 55, original_name: 'report.pdf', size_bytes: 1536, field_key: 'supporting_medical_certificate' }],
    events: [{ id: 8, action: 'SUBMIT', createdAt: '2026-11-01T02:30:00Z' }],
  };
  vi.spyOn(incidents, 'detail').mockImplementation(async () => detail);
  vi.spyOn(incidents, 'status').mockImplementation(async (_, status) => {
    detail = { ...detail, report: { ...detail.report, status },
      events: [{ id: 9, action: 'STATUS', createdAt: '2026-11-02T02:30:00Z' }, ...detail.events] };
  });
});

/**
 * Mounts a single report with an isolated cache and a controllable identity window.
 * @param id - Route parameter to open.
 * @returns A function to reflect an access change without remounting the page.
 */
function mount(id = '7') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => <QueryClientProvider client={client}><MemoryRouter initialEntries={['/incident-reports/' + id]}>
    <Routes><Route path="/incident-reports/:id" element={<IncidentReportPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>;
  const { rerender } = render(page());
  return () => rerender(page());
}

it('separates the incident summary, people and supporting evidence from the full original answers', async () => {
  mount();
  const summary = within(await screen.findByRole('region', { name: 'Report details' }));
  expect(summary.getByText('2:15 pm')).toBeVisible();
  expect(summary.getByText('At the gate. Second line.')).toBeVisible();
  expect(summary.getByRole('link', { name: 'Lake Park' })).toHaveAttribute('href', '/spaces/3');
  const people = within(screen.getByRole('region', { name: 'Guest details' }));
  expect(people.getByText('Example Visitor')).toBeVisible();
  expect(people.getByRole('link', { name: 'guest@example.test' })).toHaveAttribute('href', 'mailto:guest@example.test');
  expect(screen.getByText('Medical certificate or report')).toBeVisible();
  const original = within(screen.getByRole('region', { name: 'Submitted answers' }));
  for (const item of detail.answers) expect(original.getByText(item.answer_text.replace('\n', ' '))).toBeVisible();
  expect(original.queryByRole('combobox')).toBeNull();
  expect(original.queryByRole('textbox')).toBeNull();
  expect(incidents.detail).toHaveBeenCalledTimes(1);
});

it('focuses the inline editor and lets staff discard a proposed change without writing', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit follow-up' }));
  const editor = within(screen.getByRole('region', { name: 'Staff follow-up' }));
  const select = editor.getByRole('combobox', { name: 'Review status' });
  expect(select).toHaveFocus();
  expect(editor.getByRole('button', { name: 'Save status' })).toBeEnabled();
  fireEvent.change(select, { target: { value: 'reviewed' } });
  expect(editor.getByRole('status')).toHaveTextContent('New to Reviewed');
  fireEvent.click(editor.getByRole('button', { name: 'Discard changes' }));
  expect(select).toHaveValue('new');
  expect(incidents.status).not.toHaveBeenCalled();
});

it('submits once on repeated clicks and reloads the saved status and history', async () => {
  mount();
  const select = await screen.findByRole('combobox', { name: 'Review status' });
  fireEvent.change(select, { target: { value: 'reviewed' } });
  const save = screen.getByRole('button', { name: 'Save status' });
  await act(async () => { save.click(); save.click(); });
  expect(await screen.findByText('Review status changed')).toBeVisible();
  expect(incidents.status).toHaveBeenCalledExactlyOnceWith(7, 'reviewed', 'new');
  expect(incidents.detail).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('combobox', { name: 'Review status' })).toHaveValue('reviewed');
  expect(screen.queryByRole('button', { name: 'Discard changes' })).toBeNull();
});

it('keeps a failed submission editable for retry and displays the service error inline', async () => {
  vi.mocked(incidents.status).mockRejectedValueOnce(new ApiError('Unable to save. Try again.', 503));
  mount();
  const select = await screen.findByRole('combobox', { name: 'Review status' });
  fireEvent.change(select, { target: { value: 'closed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save. Try again.');
  expect(select).toHaveValue('closed');
  fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
  expect(await screen.findByText('Review status changed')).toBeVisible();
  expect(incidents.status).toHaveBeenCalledTimes(2);
});

it('loads the other reviewer’s status on conflict and requires another explicit save', async () => {
  vi.mocked(incidents.status).mockImplementationOnce(async () => {
    detail = { ...detail, report: { ...detail.report, status: 'reviewed' } };
    throw new ApiError('Another reviewer changed the status. Reload the report.', 409, 'changed');
  });
  mount();
  const select = await screen.findByRole('combobox', { name: 'Review status' });
  fireEvent.change(select, { target: { value: 'closed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Another reviewer changed the status');
  await waitFor(() => expect(select).toHaveValue('reviewed'));
  expect(incidents.status).toHaveBeenCalledTimes(1);
  fireEvent.change(select, { target: { value: 'closed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
  await waitFor(() => expect(incidents.status).toHaveBeenLastCalledWith(7, 'closed', 'reviewed'));
});

it('keeps the follow-up readable without offering edits or unauthorised record links', async () => {
  access.edit = false;
  access.links = false;
  mount();
  await screen.findByRole('heading', { name: 'Staff follow-up' });
  expect(screen.queryByRole('button', { name: 'Edit follow-up' })).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('link', { name: /B21|Lake Park/ })).toBeNull();
  expect(screen.getByText('B21')).toBeVisible();
});

it('does not show private details when either the session or the report is masked', async () => {
  detail.revealed = false;
  mount();
  await screen.findByRole('heading', { name: 'Report details' });
  expect(screen.queryByText('Example Guest')).toBeNull();
  expect(screen.queryByText('2:15 pm')).toBeNull();
  expect(screen.queryByText('Medical certificate or report')).toBeNull();
  expect(screen.queryByText('Original witness note')).toBeNull();
  expect(screen.getByRole('button', { name: 'Save status' })).toBeEnabled();
});

it('drops private details and ignores a pending attachment when the access window closes', async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  vi.spyOn(incidents, 'file').mockImplementation(async () => {
    await pending;
    return { blob: new Blob(['sample']), filename: 'report.pdf' };
  });
  const update = mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Download report.pdf' }));
  expect(incidents.file).toHaveBeenCalledExactlyOnceWith(7, 55);
  access.revealed = false;
  update();
  await screen.findByRole('heading', { name: 'Report details' });
  await act(async () => { release(); await pending; });
  expect(screen.queryByText('report.pdf')).toBeNull();
  expect(screen.queryByText('Example Guest')).toBeNull();
  expect(screen.queryByText('2:15 pm')).toBeNull();
  expect(screen.queryByText('Original witness note')).toBeNull();
  expect(saveFile).not.toHaveBeenCalled();
});

it('rejects invalid report references without making a request', async () => {
  mount('unknown');
  expect(await screen.findByText('Invalid report reference')).toBeVisible();
  expect(incidents.detail).not.toHaveBeenCalled();
});

it('waits for the access result, allows a failed load to be retried and handles an empty report', async () => {
  access.loading = true;
  detail = { ...detail, answers: [], files: [], events: [] };
  vi.mocked(incidents.detail).mockRejectedValueOnce(new ApiError('Report unavailable.', 503));
  const update = mount();
  expect(incidents.detail).not.toHaveBeenCalled();
  access.loading = false;
  update();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No answers were recorded.')).toBeVisible();
  expect(screen.getByText('No documents attached.')).toBeVisible();
  expect(screen.getByText('No report history yet.')).toBeVisible();
  expect(incidents.detail).toHaveBeenCalledTimes(2);
});

it('keeps downloads available to authorised viewers and saves one attachment for a double click', async () => {
  access.edit = false;
  const file = { blob: new Blob(['test']), filename: 'report.pdf' };
  vi.spyOn(incidents, 'file').mockResolvedValue(file);
  mount();
  const download = await screen.findByRole('button', { name: 'Download report.pdf' });
  await act(async () => { download.click(); download.click(); });
  expect(incidents.file).toHaveBeenCalledExactlyOnceWith(7, 55);
  expect(saveFile).toHaveBeenCalledExactlyOnceWith(file.blob, file.filename);
});

it('never presents an unrelated full name as the injured person on earlier forms', async () => {
  detail.answers = [{ id: 1, section_title: 'Declaration', field_label: 'Full name', answer_text: 'Declaration signer', item_number: null }];
  mount();
  const guest = within(await screen.findByRole('region', { name: 'Guest details' }));
  expect(guest.queryByText('Declaration signer')).toBeNull();
  expect(screen.getByText('Declaration signer')).toBeVisible();
});
