import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck, Download, MoreHorizontal, Pencil, Search, Trash2 } from 'lucide-react';
import type { FilterDef } from '@/types';
import type { DateRange } from '@/types';
import { Button, PageHead, textareaClassName } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { FilterPanel } from '@/components/common/FilterPanel';
import { SearchInput } from '@/components/common/SearchInput';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useServerTable } from '@/hooks/useServerTable';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { formatDateTime, formatSiteDay, formatWallClock } from '@/lib/format';
import { SpaceTime } from '@/components/common/SpaceTime';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';
import { chatApi, chatKeys } from './api';
import type { ChatConversation, ChatMessage, ChatRow } from './api';
import styles from './ChatWorkspace.module.css';

const TABLE = { sortable: ['id', 'last_activity', 'started_at', 'guest_name', 'host_name', 'message_count', 'space_name'] as const,
  defaultSort: 'last_activity', defaultOrder: 'desc' as const,
  filterKeys: ['guest_id', 'host_id', 'booking_id', 'space_id', 'status', 'archived', 'activity'] as const };
const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: '1', label: 'Open' }, { value: '0', label: 'Closed' }] },
  { key: 'archived', label: 'Archive', type: 'select', options: [{ value: 'yes', label: 'Archived' }, { value: 'no', label: 'Not archived' }] },
  { key: 'activity', label: 'Last activity', type: 'daterange' },
];
const sortOptions = [
  { key: 'last_activity', label: 'Recent activity' }, { key: 'started_at', label: 'Started' },
  { key: 'guest_name', label: 'Guest name' }, { key: 'host_name', label: 'Host name' },
  { key: 'message_count', label: 'Messages' }, { key: 'id', label: 'Chat ID' },
  { key: 'space_name', label: 'Space name' },
];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';
const safeImage = (url: string) => /^https:\/\//i.test(url);
function ConversationRow({ row, selected, to }: { row: ChatRow; selected: boolean; to: string }) {
  return <Link to={to} className={`${styles.conversation} ${selected ? styles.conversationActive : ''}`} aria-current={selected ? 'page' : undefined}>
    <span className={styles.avatar} aria-hidden="true">{initials(row.guest.name)}</span>
    {/* Name and time share the first line and the preview and count the last, so a row reads like a
        messaging app and nothing wraps into a tall strip (owner, 30 Nov 2026). */}
    <span className={styles.conversationCopy}>
      <span className={styles.conversationTop}>
        <strong>{row.guest.name}</strong>
        <time>{row.last_activity ? formatWallClock(row.last_activity) : '—'}</time>
      </span>
      <small>with {row.host.name} · Chat #{row.id}</small>
      <small>{row.space_name || (row.space_id ? `Space #${row.space_id}` : 'No space linked')}{row.booking_number ? ` · Booking #${row.booking_number}` : ''}</small>
      <span className={styles.conversationBottom}>
        <span className={styles.preview}>{row.preview || 'No messages yet'}</span>
        <span className={styles.count}>{row.message_count}</span>
      </span>
      <span className={styles.conversationSpaceTime}><SpaceTime text={row.last_space_time} /></span>
    </span>
  </Link>;
}

function ChatThread({ id, thread }: { id: number; thread: ChatConversation }) {
  const location = useLocation();
  const { can } = useAuth();
  const access = useIdentityAccess();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const effectiveSearch = useDeferredValue(search.trim());
  const transcriptRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef('');
  const nearBottomRef = useRef(true);
  const pendingOlderRef = useRef<{ height: number; top: number } | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportRange, setExportRange] = useState<DateRange | undefined>();
  const messages = useInfiniteQuery({ queryKey: ['chat', 'messages', id, effectiveSearch], initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => chatApi.messages(id, pageParam, effectiveSearch, signal),
    getNextPageParam: (last) => last.has_more ? last.next_before_id ?? undefined : undefined,
    refetchInterval: 15_000 });
  const visibleMessages = messages.data?.pages.slice().reverse().flatMap((batch) => batch.rows) ?? [];
  useLayoutEffect(() => {
    const viewport = transcriptRef.current;
    if (!viewport || !messages.data) return;
    const key = `${id}:${effectiveSearch}`;
    if (openedRef.current !== key) {
      openedRef.current = key;
      nearBottomRef.current = true;
      viewport.scrollTop = viewport.scrollHeight;
      return;
    }
    if (pendingOlderRef.current) {
      viewport.scrollTop = pendingOlderRef.current.top + viewport.scrollHeight - pendingOlderRef.current.height;
      pendingOlderRef.current = null;
      return;
    }
    if (nearBottomRef.current) viewport.scrollTop = viewport.scrollHeight;
  }, [id, effectiveSearch, messages.data]);
  const loadOlder = () => {
    if (!messages.hasNextPage || messages.isFetchingNextPage) return;
    const viewport = transcriptRef.current;
    if (viewport) pendingOlderRef.current = { height: viewport.scrollHeight, top: viewport.scrollTop };
    void messages.fetchNextPage();
  };
  const act = async (action: 'edit' | 'delete', messageId: number) => {
    if (busy) return;
    setBusy(true);
    try {
      if (action === 'edit') {
        const next = draft.trim();
        if (!next || next.length > 2000 || /[<>]/.test(next)) {
          toast.error('Check your message', 'Enter 1–2000 characters without < or >.');
          return;
        }
        await chatApi.edit(id, messageId, next);
        setEditId(null);
        toast.success('Message updated');
      } else {
        await chatApi.remove(id, messageId);
        setDeleteId(null);
        toast.success('Message deleted');
      }
      await cache.invalidateQueries({ queryKey: chatKeys.all });
    } catch (error) { toast.error(action === 'edit' ? 'Could not update the message' : 'Could not delete the message', messageOf(error)); }
    finally { setBusy(false); }
  };
  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await chatApi.exportCsv(id, exportRange);
      saveFile(blob, filename);
      toast.success('Conversation exported', `${filename} has been downloaded.`);
    } catch (error) { toast.error('Could not export conversation', messageOf(error)); }
    finally { setExporting(false); }
  };
  const beginEdit = (message: ChatMessage) => { setEditId(message.id); setDraft(message.text); };
  let previousDay = '';
  return <section className={styles.thread} aria-label={`Conversation ${thread.id}`}>
    <header className={styles.threadHeader}>
      <Link className={styles.back} to={`/communication/chat${location.search}`} aria-label="Back to conversations"><ArrowLeft size={20} /></Link>
      <span className={styles.avatar} aria-hidden="true">{initials(thread.guest.name)}</span>
      <span className={styles.threadTitle}><strong>{thread.guest.name} <span>and</span> {thread.host.name}</strong><small>{thread.space_name || 'Space unavailable'}{thread.booking_number ? ` · Booking #${thread.booking_number}` : ''} · Chat #{thread.id}</small></span>
    </header>
    <details className={styles.info}><summary>People, bookings and spaces</summary><div className={styles.infoContent}>
      <Link to={`/customers/${thread.guest.id}`}>Guest: {thread.guest.name} (#{thread.guest.id})</Link>
      <Link to={`/customers/${thread.host.id}`}>Host: {thread.host.name} (#{thread.host.id})</Link>
      {thread.masters.map((master) => <span key={master.id} className={styles.infoRow}>
        <span>Chat #{master.id}</span>
        {master.booking_row_id ? <Link to={`/bookings/${master.booking_row_id}`}>Booking #{master.booking_number}</Link> : master.booking_id ? <span>Booking reference #{master.booking_id}</span> : null}
        {master.space_id ? <Link to={`/spaces/${master.space_id}`}>{master.space_name || `Space #${master.space_id}`}</Link> : null}
        <span>{master.status === '1' ? 'Open' : 'Closed'}{master.archived ? ' · Archived' : ''}</span>
      </span>)}
    </div></details>
    {/* One toolbar under the header: search on the left, the export on the right (owner, 30 Nov 2026:
        the conversation view stacked four separate bars above the messages). */}
    <div className={styles.threadTools}>
      <label className={styles.threadSearch}><Search size={17} aria-hidden="true" /><span className={styles.srOnly}>Search this conversation</span>
        <input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Search this conversation" /></label>
      {can('chat.export') ? <div className={styles.exportBar}>
        <DateRangePicker label="Export message dates" value={exportRange} onChange={setExportRange} emptyText="All message dates" />
        <Button type="button" variant="secondary" icon={<Download size={16} aria-hidden="true" />} aria-label="Export CSV" disabled={!access.revealed || exporting} loading={exporting} onClick={() => void exportCsv()}>Export CSV</Button>
      </div> : null}
    </div>
    {(can('chat.export') || can('chat.edit') || can('chat.delete')) && !access.revealed ? <p className={styles.accessHint}>Enter your access code to export or change messages.</p> : null}
    <div className={styles.transcript} ref={transcriptRef} onScroll={(event) => {
      const viewport = event.currentTarget;
      nearBottomRef.current = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 100;
      if (viewport.scrollHeight > viewport.clientHeight + 20 && viewport.scrollTop < 24 && messages.hasNextPage && !messages.isFetchingNextPage) loadOlder();
    }}>
      {messages.error ? <ErrorState error={messages.error} onRetry={() => void messages.refetch()} /> : null}
      {!messages.data && !messages.error ? <PawLoader layout="section" label="Loading messages…" /> : null}
      {messages.data && visibleMessages.length === 0 ? <p className={styles.empty}>{effectiveSearch ? 'No messages match this search.' : 'No messages in this conversation yet.'}</p> : null}
      {messages.hasNextPage ? <nav className={styles.pager} aria-label="Message history">
        <Button type="button" variant="secondary" disabled={messages.isFetchingNextPage} loading={messages.isFetchingNextPage} onClick={loadOlder}>Load earlier messages</Button>
        <Button type="button" variant="secondary" onClick={() => { if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight; }}>Jump to latest</Button>
      </nav> : null}
      {visibleMessages.map((message) => {
        const currentDay = formatSiteDay(message.sent_at);
        const showDay = Boolean(currentDay) && currentDay !== previousDay;
        previousDay = currentDay;
        const hostSide = message.sender === 'Host';
        return <div key={message.id}>
          {showDay ? <div className={styles.day}>{currentDay}</div> : null}
          <div className={`${styles.messageLine} ${hostSide ? styles.messageLineHost : ''}`}>
            <article className={`${styles.bubble} ${hostSide ? styles.bubbleHost : ''} ${message.deleted_at ? styles.bubbleDeleted : ''}`} aria-label={`${message.sender} message ${message.id}`}>
              <div className={styles.bubbleHead}><strong>{message.sender}</strong><small>#{message.id}</small></div>
              {message.reply_id ? <p className={styles.reply}>Reply to #{message.reply_id}{message.reply_text ? ` · ${message.reply_text}` : ''}</p> : null}
              {message.deleted_at ? <p className={styles.deleted}>This message was deleted</p> : editId === message.id ? <div className={styles.editor}>
                <label htmlFor={`chat-edit-${message.id}`}>Edit message</label>
                <textarea id={`chat-edit-${message.id}`} className={textareaClassName} value={draft} maxLength={2000} rows={4} onChange={(event) => setDraft(event.target.value)} />
                <span>{draft.length}/2000</span>
                <div className={styles.editActions}><Button type="button" variant="primary" loading={busy} disabled={busy} onClick={() => void act('edit', message.id)}>Save</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditId(null)}>Cancel</Button></div>
              </div> : <>
                {message.image && safeImage(message.image) ? <a href={message.image} target="_blank" rel="noopener noreferrer" aria-label={`Open image in message ${message.id}`}><img className={styles.photo} src={message.image} alt="Chat attachment" onLoad={() => { const viewport = transcriptRef.current; if (viewport && nearBottomRef.current) viewport.scrollTop = viewport.scrollHeight; }} /></a> : null}
                {message.text ? <p className={styles.bubbleText}>{message.text}</p> : null}
              </>}
              <footer className={styles.bubbleFoot}><span><time>{formatDateTime(message.sent_at)}</time><SpaceTime text={message.sent_space_time} /></span>{message.edited_at && !message.deleted_at ? <span>Edited</span> : null}{/* The two ticks of a messaging app; the word stays for screen readers. */}{message.read ? <span className={styles.readTicks}><CheckCheck size={15} aria-hidden="true" /><span className={styles.srOnly}>Read</span></span> : null}</footer>
              {!message.deleted_at && editId !== message.id && access.revealed && (can('chat.edit') || can('chat.delete')) ? <details className={styles.messageMenu}>
                <summary aria-label={`Options for message ${message.id}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                <div>{can('chat.edit') ? <button type="button" onClick={() => beginEdit(message)}><Pencil size={15} aria-hidden="true" /> Edit</button> : null}
                  {can('chat.delete') ? <button type="button" onClick={() => setDeleteId(message.id)}><Trash2 size={15} aria-hidden="true" /> Delete</button> : null}</div>
              </details> : null}
            </article>
          </div>
        </div>;
      })}
    </div>
    <ConfirmDialog open={deleteId !== null} title="Delete chat message?" message={`Message #${deleteId ?? ''} will become a deleted placeholder for both participants. Type DELETE to confirm.`}
      confirmLabel="Delete message" tone="danger" typeToConfirm="DELETE" busy={busy} onConfirm={() => { if (deleteId !== null) void act('delete', deleteId); }} onCancel={() => setDeleteId(null)} />
  </section>;
}

export default function ChatWorkspace() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const selected = Number.isInteger(id) && id > 0;
  const location = useLocation();
  const table = useServerTable(TABLE);
  const list = useQuery({ queryKey: chatKeys.list(table.key), queryFn: ({ signal }) => chatApi.list(table.queryParams, signal), placeholderData: keepPreviousData, refetchInterval: 15_000 });
  const thread = useQuery({ queryKey: chatKeys.one(id), queryFn: ({ signal }) => chatApi.one(id, signal), enabled: selected });
  useEffect(() => { document.title = selected ? `Chat #${id} · SniffSpace Admin` : 'Chat · SniffSpace Admin'; }, [selected, id]);
  const sortBy = (value: string) => {
    if (value !== table.params.sort) table.sort(value);
  };
  const guestId = Number(table.params.filters.guest_id || 0);
  const hostId = Number(table.params.filters.host_id || 0);
  const spaceId = Number(table.params.filters.space_id || 0);
  const bookingId = Number(table.params.filters.booking_id || 0);
  /* The workspace is exactly as tall as the room left under the toolbar, so the newest message -
     the bottom of the conversation - is on screen without scrolling the page (owner, 30 Nov 2026:
     an opened conversation did not reach its latest message; the box ran below the window). It is
     measured again when the window or anything above it (the filters opening) changes size. */
  const workspaceRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = workspaceRef.current;
    if (!box) return undefined;
    const fit = () => {
      const top = box.getBoundingClientRect().top + window.scrollY;
      box.style.setProperty('--chat-height', `${Math.max(420, Math.round(window.innerHeight - top - 24))}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (observer && box.parentElement) observer.observe(box.parentElement);
    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
    };
  }, []);
  return <>
    <PageHead title="Chat" subtitle="Guest and host conversations" crumbs={[{ label: 'Communication' }, { label: 'Chat' }]} />
    <IdentityAccessBar />
    <div className={styles.topFilters}>
      <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search conversations" placeholder="Name, message, booking or space" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={table.clearFilters} activeCount={table.activeFilterCount}>
        <div className={styles.participantFilters}>
          <AsyncCheckboxPicker kind="customers" label="Select guest" single source="chat-guest" fetchOptions={(params, signal) => chatApi.participantOptions('guests', params, signal)}
            selected={guestId > 0 ? [guestId] : []} onChange={(ids) => table.setFilter('guest_id', ids[0] ? String(ids[0]) : undefined)} />
          <AsyncCheckboxPicker kind="customers" label="Select host" single source="chat-host" fetchOptions={(params, signal) => chatApi.participantOptions('hosts', params, signal)}
            selected={hostId > 0 ? [hostId] : []} onChange={(ids) => table.setFilter('host_id', ids[0] ? String(ids[0]) : undefined)} />
          <AsyncCheckboxPicker kind="spaces" label="Select space" single source="chat-space" fetchOptions={chatApi.spaceOptions}
            selected={spaceId > 0 ? [spaceId] : []} onChange={(ids) => table.setFilter('space_id', ids[0] ? String(ids[0]) : undefined)} />
          <AsyncCheckboxPicker kind="bookings" label="Select booking" single source="chat-booking" fetchOptions={chatApi.bookingOptions}
            selected={bookingId > 0 ? [bookingId] : []} onChange={(ids) => table.setFilter('booking_id', ids[0] ? String(ids[0]) : undefined)} />
        </div>
      </FilterPanel>
    </div>
    <div ref={workspaceRef} className={`${styles.workspace} ${selected ? styles.workspaceSelected : ''}`}>
      <aside className={styles.sidebar} aria-label="Conversations">
        <div className={styles.sidebarHead}><h2>Conversations <span>{list.data?.total ?? '—'}</span></h2></div>
        <div className={styles.sortRow}><label>Sort by <select value={table.params.sort || 'last_activity'} onChange={(event) => sortBy(event.target.value)}>{sortOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
          <Button type="button" variant="secondary" onClick={() => table.sort(table.params.sort || 'last_activity')} aria-label={`Sort ${table.params.order === 'asc' ? 'descending' : 'ascending'}`}>{table.params.order === 'asc' ? '↑' : '↓'}</Button></div>
        {list.data?.notice ? <p className={styles.listNotice} role="status">{list.data.notice}</p> : null}
        <div className={styles.conversations}>
          {list.isPending ? <PawLoader layout="section" label="Loading conversations…" /> : null}
          {list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
          {list.data?.rows.length === 0 ? <p className={styles.empty}>No conversations found. Try another search or filter.</p> : null}
          {list.data?.rows.map((row) => <ConversationRow key={row.id} row={row} selected={selected && row.id === id}
            to={`/communication/chat/${row.id}${location.search}`} />)}
        </div>
        {list.data ? <div className={styles.listPager}><Button type="button" variant="secondary" disabled={table.params.page <= 1} onClick={() => table.setPage(table.params.page - 1)}>Previous</Button>
          <span>{table.params.page} / {list.data.total_pages}</span>
          <Button type="button" variant="secondary" disabled={table.params.page >= list.data.total_pages} onClick={() => table.setPage(table.params.page + 1)}>Next</Button></div> : null}
      </aside>
      <section className={styles.main} aria-label="Selected conversation">
        {!selected ? <div className={styles.choose}><span className={styles.chooseIcon} aria-hidden="true">✉</span><h2>Select a conversation</h2><p>Choose a guest and host from the list to read their messages.</p></div> : null}
        {selected && thread.isPending ? <PawLoader layout="section" label="Loading conversation…" /> : null}
        {selected && thread.error ? <ErrorState error={thread.error} onRetry={() => void thread.refetch()} /> : null}
        {selected && thread.data ? <ChatThread id={id} thread={thread.data} /> : null}
      </section>
    </div>
  </>;
}
