import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronLeft, ChevronRight, MessageCircle, MessagesSquare } from 'lucide-react';
import type { FilterDef } from '@/types';
import { PageHead } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ScrollCue } from '@/components/common/ScrollCue';
import { SearchInput } from '@/components/common/SearchInput';
import { Timestamp } from '@/components/common/Timestamp';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { useScrollHint } from '@/hooks/useScrollHint';
import { useServerTable } from '@/hooks/useServerTable';
import { formatNumber, formatSiteDay, formatWallClock } from '@/lib/format';
import { pendingRefetch } from '@/lib/queryClient';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';
import { chatApi, chatKeys } from './api';
import type { ChatRow } from './api';
import { ChatThread } from './ChatThread';
import styles from './ChatWorkspace.module.css';

const TABLE = { sortable: ['id', 'last_activity', 'started_at', 'guest_name', 'host_name', 'message_count', 'space_name'] as const,
  defaultSort: 'last_activity', defaultOrder: 'desc' as const,
  filterKeys: ['guest_id', 'host_id', 'booking_id', 'space_id', 'status', 'archived', 'activity'] as const };
const FILTERS: FilterDef[] = [
  { key: 'status', label: 'Status', type: 'select', options: [{ value: '1', label: 'Open' }, { value: '0', label: 'Closed' }] },
  { key: 'activity', label: 'Last activity', type: 'daterange' },
];
const sortOptions = [
  { key: 'last_activity', label: 'Recent activity' }, { key: 'started_at', label: 'Started' },
  { key: 'guest_name', label: 'Guest name' }, { key: 'host_name', label: 'Host name' },
  { key: 'message_count', label: 'Messages' }, { key: 'id', label: 'Chat ID' },
  { key: 'space_name', label: 'Space name' },
];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';

/** Displays the guest, host and most recent message without duplicating the space clock. */
function ConversationRow({ row, selected, to }: { row: ChatRow; selected: boolean; to: string }) {
  const activity = formatWallClock(row.last_activity);
  const [date, time] = activity.split(', ');
  const linked = [row.space_name || (row.space_id ? `Space #${row.space_id}` : ''), row.booking_number && `Booking #${row.booking_number}`].filter(Boolean).join(' · ');
  return <div title={[`Chat #${row.id}`, linked].filter(Boolean).join(' · ')} className={`${styles.conversation} ${selected ? styles.conversationActive : ''}`}>
    <span className={styles.avatar} aria-hidden="true">{initials(row.guest.name)}</span>
    <span className={styles.conversationCopy}>
      <span className={styles.conversationTop}><strong><Link to={to} className={styles.conversationLink} aria-current={selected ? 'page' : undefined}
          aria-label={`Chat #${row.id}, ${row.guest.name} with ${row.host.name}`}>{row.guest.name}</Link></strong>
        <Timestamp wall value={row.last_activity} title={activity}>{date === formatSiteDay(new Date()) ? time : date}</Timestamp>
      </span>
      <small className={styles.context} title={[row.host.name, linked].filter(Boolean).join(' · ')}>with {row.host.name}{linked && ` · ${linked}`}</small>
      <span className={styles.conversationBottom}><span className={styles.preview}>{row.preview || 'No messages yet'}</span>
        <span className={styles.count}><MessageCircle size={12} aria-hidden="true" />{formatNumber(row.message_count)}<span className="visually-hidden"> messages</span></span></span>
    </span>
  </div>;
}

/** Keeps inbox navigation and the selected conversation independently scrollable. */
export default function ChatWorkspace() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const selected = Number.isSafeInteger(id) && id > 0;
  const location = useLocation();
  const table = useServerTable(TABLE);
  const access = useIdentityAccess();
  const archived = table.params.filters.archived === 'yes' ? 'yes' : 'no';
  const list = useQuery({ queryKey: [...chatKeys.list(table.key), archived, access.revealed], queryFn: ({ signal }) => chatApi.list({ ...table.queryParams, archived }, signal), enabled: !access.loading,
    placeholderData: (previous, query) => query?.queryKey.at(-1) === access.revealed ? keepPreviousData(previous) : undefined, refetchInterval: query => pendingRefetch(query) || 15_000 });
  const listScroll = useScrollHint();
  const workspaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => { document.title = selected ? `Chat #${id} · SniffSpace Admin` : 'Chat · SniffSpace Admin'; }, [selected, id]);
  useLayoutEffect(() => {
    const box = workspaceRef.current;
    if (!box) return;
    const fit = () => {
      const top = box.getBoundingClientRect().top + window.scrollY;
      box.style.setProperty('--chat-height', `${Math.max(window.innerHeight < 450 ? 160 : 230, Math.floor((window.visualViewport?.height ?? window.innerHeight) - top - (parseFloat(getComputedStyle(box.parentElement!).paddingBottom) || 12)))}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (box.parentElement) observer?.observe(box.parentElement);
    for (const sibling of box.parentElement?.children ?? []) if (sibling !== box) observer?.observe(sibling);
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); };
  }, [access.loading, access.revealed]);
  useLayoutEffect(() => { if (listScroll.viewport) listScroll.viewport.scrollTop = 0; }, [listScroll.viewport, table.key]);
  const { guest_id, host_id, space_id, booking_id } = table.params.filters;
  const guestId = Number(guest_id);
  const hostId = Number(host_id);
  const spaceId = Number(space_id);
  const bookingId = Number(booking_id);
  const participantChips = [
    { key: 'guest_id', label: 'Guest', value: guestId }, { key: 'host_id', label: 'Host', value: hostId },
    { key: 'space_id', label: 'Space', value: spaceId }, { key: 'booking_id', label: 'Booking', value: bookingId },
  ].filter(chip => chip.value > 0);
  const waitingForTab = list.isPlaceholderData && list.data?.selected_archive !== archived;
  const pager = !waitingForTab ? list.data?.pagination : undefined;
  const clearFilters = () => table.setFilters(Object.fromEntries(TABLE.filterKeys.filter(key => key !== 'archived').map(key => [key, undefined])));
  const filterCount = Object.keys(table.params.filters).filter(key => key !== 'archived').length;
  const SortDirection = table.params.order === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  return <>
    <PageHead title="Chat" crumbs={[{ label: 'Communication' }, { label: 'Chat' }]} />
    <IdentityAccessBar />
    <div ref={workspaceRef} className={styles.frame} data-scroll-scope="chat">
      <div className={`${styles.workspace} ${rawId ? styles.workspaceSelected : ''}`}>
        <aside className={styles.sidebar} aria-label="Conversations">
          <div className={styles.sidebarHead}><MessagesSquare size={19} aria-hidden="true" /><h2>Conversations</h2></div>
          {list.data?.tabs && <div className={styles.inboxTabs} role="tablist" aria-label="Conversation status">
            {list.data.tabs.map(tab => <button type="button" key={tab.value} role="tab" id={`chat-folder-${tab.value}`}
              aria-selected={archived === tab.value} aria-controls="chat-conversation-list" tabIndex={archived === tab.value ? 0 : -1}
              onClick={() => { if (archived !== tab.value) table.setFilter('archived', tab.value); }}
              onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 'no' : event.key === 'End' ? 'yes' : archived === 'yes' ? 'no' : 'yes';
                if (next !== archived) table.setFilter('archived', next);
                document.getElementById('chat-folder-' + next)?.focus();
              }}>{tab.label}<span>{formatNumber(tab.count)}</span></button>)}
          </div>}
          <div className={styles.topFilters}>
      <FilterPanel search={<SearchInput value={table.search} onChange={table.setSearch} label="Search conversations" placeholder="Name, message, booking or space" />} filters={FILTERS} values={table.params.filters} onChange={table.setFilter} onClear={clearFilters} embedded extraChips={participantChips} activeCount={filterCount}>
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
          <div className={styles.sortRow}><label><span>Sort by</span><select value={table.params.sort || 'last_activity'} onChange={event => {
            if (event.target.value !== table.params.sort) table.sort(event.target.value);
          }}>{sortOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
            <button type="button" className={styles.tool} onClick={() => table.sort(table.params.sort || 'last_activity')} aria-label={`Sort ${table.params.order === 'asc' ? 'descending' : 'ascending'}`}><SortDirection size={18} aria-hidden="true" /></button>
          </div>
          {list.data?.notice && <p className={styles.listNotice} role="status">{list.data.notice}</p>}
          <div className={styles.conversations} ref={listScroll.scrollRef} id="chat-conversation-list" role="tabpanel" aria-label="Conversation list" aria-busy={waitingForTab || list.isPending}>
            <div>{(list.isPending || waitingForTab) && <ContentSkeleton shape="records" label="Loading conversations…" />}
              {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
              {!waitingForTab && list.data?.rows.length === 0 && <p className={styles.empty} role="status">No conversations found. Try another search or filter.</p>}
              {!waitingForTab && list.data?.rows.map(row => <ConversationRow key={row.id} row={row} selected={selected && row.id === id} to={`/communication/chat/${row.id}${location.search}`} />)}
            </div>
          </div>
          {pager && <nav className={styles.listPager} aria-label="Conversation pages">
            <span>{pager.summary}</span>
            <ScrollCue direction={listScroll.direction} indicatorRef={listScroll.indicatorRef} onClick={listScroll.scroll} downLabel="Scroll to more conversations" upLabel="Back to first conversation" />
            {pager.total_pages > 1 && <><button type="button" className={styles.tool} aria-label="Previous page of conversations" disabled={pager.previous_page === null} onClick={() => pager.previous_page !== null && table.setPage(pager.previous_page)}><ChevronLeft size={18} aria-hidden="true" /></button>
              <button type="button" className={styles.tool} aria-label="Next page of conversations" disabled={pager.next_page === null} onClick={() => pager.next_page !== null && table.setPage(pager.next_page)}><ChevronRight size={18} aria-hidden="true" /></button></>}
          </nav>}
        </aside>
        <div className={styles.main}>{selected ? <ChatThread key={`${id}-${access.revealed}`} id={id} /> :
          <div className={styles.choose}><span className={styles.chooseIcon}><MessagesSquare size={30} aria-hidden="true" /></span>
            <h2>{rawId ? 'Conversation unavailable' : 'Select a conversation'}</h2>
            {rawId ? <Link to={`/communication/chat${location.search}`}>Back to conversations</Link> : <p>Choose a guest and host to read their messages.</p>}
          </div>}
        </div>
      </div>
    </div>
  </>;
}
