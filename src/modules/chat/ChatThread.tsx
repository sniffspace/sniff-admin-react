import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck, Download, ImageOff, Info, MapPin, Pencil, Search, Trash2 } from 'lucide-react';
import type { DateRange } from '@/types';
import { Button, textareaClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { Lightbox } from '@/components/common/Lightbox';
import { RowActionsMenu } from '@/components/common/RowActionsMenu';
import { useScrollIndicator } from '@/hooks/useScrollIndicator';
import { ScrollCue } from '@/components/common/ScrollCue';
import { SearchInput } from '@/components/common/SearchInput';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { useIdentityAccess } from '@/modules/identity';
import { toast } from '@/hooks/useToast';
import { formatDateTime, formatSiteDay } from '@/lib/format';
import { messageOf, saveFile } from '@/lib/http';
import { chatApi, chatKeys } from './api';
import type { ChatMessage, ChatPerson } from './api';
import styles from './ChatWorkspace.module.css';

/** Links a participant only when a customer record exists. */
function Participant({ kind, person }: { kind: string; person: ChatPerson }) {
  const label = `${kind} · ${person.name}`;
  return person.id ? <Link to={`/customers/${person.id}`}>{label}</Link> : <span>{label}</span>;
}

/** Reserves space for an attachment and replaces a failed thumbnail with a readable state. */
function Attachment({ message, onOpen }: { message: ChatMessage; onOpen: (url: string) => void }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className={styles.photoMissing}><ImageOff size={18} aria-hidden="true" /> Image unavailable</span> :
    <button type="button" className={styles.photoButton} aria-label={`Open image in message ${message.id}`} onClick={() => onOpen(message.image)}>
      <img className={styles.photo} src={message.image} alt="Chat attachment" onError={() => setFailed(true)} />
    </button>;
}

/** Opens the selected conversation and its message history in parallel. */
export function ChatThread({ id }: { id: number }) {
  const location = useLocation();
  const { can } = useAuth();
  const access = useIdentityAccess();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [effectiveSearch, setEffectiveSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setEffectiveSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const searchArea = useRef<HTMLDivElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef('');
  const nearBottomRef = useRef(true);
  const pendingOlderRef = useRef<{ height: number; top: number } | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const actionLock = useRef(false);
  const [fieldError, setFieldError] = useState('');
  const { direction, indicatorRef, measureIndicator } = useScrollIndicator(4);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const [panel, setPanel] = useState<'details' | 'export' | 'search' | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const closePhoto = useCallback(() => setPhoto(null), []);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportRange, setExportRange] = useState<DateRange | undefined>();
  const metadata = useQuery({ queryKey: chatKeys.one(id), queryFn: ({ signal }) => chatApi.one(id, signal) });
  const thread = metadata.data;
  const messages = useInfiniteQuery({ queryKey: ['chat', 'messages', id, effectiveSearch], initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => chatApi.messages(id, pageParam, effectiveSearch, signal),
    getNextPageParam: (last) => last.has_more ? last.next_before_id ?? undefined : undefined,
    refetchInterval: 15_000 });
  const visibleMessages = messages.data?.pages.slice().reverse().flatMap((batch) => batch.rows) ?? [];
  useLayoutEffect(() => {
    const viewport = transcriptRef.current;
    if (!viewport || !messages.data || !thread) return;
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
  }, [id, effectiveSearch, messages.data, thread]);
  const loadOlder = () => {
    if (!messages.hasNextPage || messages.isFetchingNextPage || pendingOlderRef.current) return;
    const viewport = transcriptRef.current;
    if (viewport) pendingOlderRef.current = { height: viewport.scrollHeight, top: viewport.scrollTop };
    void messages.fetchNextPage().then((result) => { if (result.isError) pendingOlderRef.current = null; });
  };
  const act = async (action: 'edit' | 'delete', messageId: number) => {
    if (actionLock.current || !access.revealed || !can(action === 'edit' ? 'chat.edit' : 'chat.delete')) return;
    actionLock.current = true;
    setBusy(true);
    setFieldError('');
    try {
      if (action === 'edit') {
        const next = draft.trim();
        if (!next || next.length > 2000 || /[<>]/.test(next)) {
          setFieldError('Enter 1–2000 characters without < or >.');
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
    } catch (error) { if (action === 'edit') setFieldError(messageOf(error)); toast.error(action === 'edit' ? 'Could not update the message' : 'Could not delete the message', messageOf(error)); }
    finally { actionLock.current = false; setBusy(false); }
  };
  const exportCsv = async () => {
    if (exporting || !access.revealed || !can('chat.export')) return;
    setExporting(true);
    try {
      const { blob, filename } = await chatApi.exportCsv(id, exportRange);
      saveFile(blob, filename);
      toast.success('Conversation exported', `${filename} has been downloaded.`);
    } catch (error) { toast.error('Could not export conversation', messageOf(error)); }
    finally { setExporting(false); }
  };
  const beginEdit = (message: ChatMessage) => { setEditId(message.id); setDraft(message.text); setFieldError(''); };
  useLayoutEffect(() => { if (panel === 'search') searchArea.current?.querySelector('input')?.focus(); }, [panel]);
  const togglePanel = (next: 'details' | 'export' | 'search') => {
    if (panel === 'search') setSearch('');
    setPanel(panel === next ? null : next);
  };
  const editing = access.revealed && can('chat.edit');
  const deleting = access.revealed && can('chat.delete');
  useLayoutEffect(() => { if (editId !== null) editRef.current?.focus(); }, [editId]);
  const hasThread = Boolean(thread);
  const jump = () => {
    const viewport = transcriptRef.current;
    if (viewport) viewport.scrollTo({ top: direction === 'up' ? 0 : viewport.scrollHeight, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  useLayoutEffect(() => {
    const viewport = transcriptRef.current;
    if (!viewport || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => {
      if (nearBottomRef.current && !pendingOlderRef.current) viewport.scrollTop = viewport.scrollHeight;
      const overflow = viewport.scrollHeight - viewport.clientHeight;
      measureIndicator(viewport.scrollTop, overflow);
    });
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    return () => observer.disconnect();
  }, [hasThread, measureIndicator]);
  let previousDay = '';
  return <section className={styles.thread} aria-label={`Conversation ${id}`}>
    <header className={styles.threadHeader}>
      <Link className={styles.back} to={`/communication/chat${location.search}`} aria-label="Back to conversations"><ArrowLeft size={19} aria-hidden="true" /></Link>
      {thread && <span className={styles.threadAvatar} aria-hidden="true">{thread.guest.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>}
      <div className={styles.threadTitle}>
        <h2>{thread ? <>{thread.guest.name}<span className={styles.withHost}> <span>and</span> {thread.host.name}</span></> : `Chat #${id}`}</h2>
        {thread && <p className={styles.headerContext}><MapPin size={13} aria-hidden="true" />{[thread.space_name, thread.booking_number && `Booking #${thread.booking_number}`, `Chat #${id}`].filter(Boolean).join(' · ')}</p>}
      </div>
      {thread && <div className={styles.headerActions}>
        <button ref={searchButton} type="button" className={styles.tool} aria-label="Search messages" title="Search messages" aria-expanded={panel === 'search'} onClick={() => togglePanel('search')}><Search size={18} aria-hidden="true" /></button>
        <button type="button" className={styles.tool} aria-label="Conversation details" title="Conversation details" aria-expanded={panel === 'details'} onClick={() => togglePanel('details')}><Info size={18} aria-hidden="true" /><span>Details</span></button>
        {can('chat.export') && <button type="button" className={styles.tool} aria-label="Export conversation" title="Export conversation" aria-expanded={panel === 'export'} onClick={() => togglePanel('export')}><Download size={18} aria-hidden="true" /><span>Export</span></button>}
      </div>}
    </header>
    {metadata.isPending && <PawLoader layout="section" label="Loading conversation…" />}
    {metadata.error && <ErrorState error={metadata.error} onRetry={() => void metadata.refetch()} />}
    {thread && <>
      {panel === 'details' && <section className={styles.disclosure} aria-label="People, bookings and spaces">
        <div className={styles.infoRow}><Participant kind="Guest" person={thread.guest} /><Participant kind="Host" person={thread.host} /></div>
        {thread.masters.map(master => <div key={master.id} className={styles.infoRow}>
          <strong>Chat #{master.id}</strong>
          {master.booking_row_id ? <Link to={`/bookings/${master.booking_row_id}`}>Booking #{master.booking_number || master.booking_row_id}</Link> : master.booking_id ? <span>Booking reference #{master.booking_id}</span> : null}
          {master.space_id && <Link to={`/spaces/${master.space_id}`}>{master.space_name || `Space #${master.space_id}`}</Link>}
          <span>{master.status === '1' ? 'Open' : 'Closed'}{master.archived ? ' · Archived' : ''}</span>
        </div>)}
      </section>}
      {panel === 'export' && can('chat.export') && <section className={styles.disclosure} aria-label="Export conversation">
        {access.revealed ? <div className={styles.exportBar}><DateRangePicker label="Export message dates" value={exportRange} onChange={setExportRange} emptyText="All message dates" /><Button icon={<Download size={16} aria-hidden="true" />} loading={exporting} onClick={() => void exportCsv()}>Export CSV</Button></div> :
          <p>Enter your access code to export this conversation.</p>}
      </section>}
       {panel === 'search' && <div className={styles.threadTools} ref={searchArea}><SearchInput onEscape={() => {
        togglePanel('search'); searchButton.current?.focus();
      }} value={search} onChange={setSearch} label="Search this conversation" placeholder="Search this conversation" /></div>}
      <div className={styles.transcriptFrame}>
        <div className={styles.transcript} ref={transcriptRef} role="region" aria-label="Message history" onScroll={event => {
          const v = event.currentTarget;
          const gap = v.scrollHeight - v.scrollTop - v.clientHeight;
          measureIndicator(v.scrollTop, v.scrollHeight - v.clientHeight);
          nearBottomRef.current = gap < 8;
          if (v.scrollHeight > v.clientHeight + 20 && v.scrollTop < 12 && !messages.isFetchNextPageError) loadOlder();
        }}>
          <div className={styles.history}>
            {messages.hasNextPage && <div className={styles.pager}><Button size="sm" loading={messages.isFetchingNextPage} onClick={loadOlder}>Load earlier messages</Button></div>}
            {messages.error && <ErrorState error={messages.error} onRetry={() => messages.isFetchNextPageError ? loadOlder() : void messages.refetch()} />}
            {!messages.data && !messages.error && <ContentSkeleton shape="messages" label="Loading messages…" />}
            {messages.data && !visibleMessages.length && <p className={styles.empty} role="status">{effectiveSearch ? 'No messages match this search.' : 'No messages in this conversation yet.'}</p>}
            {visibleMessages.map(message => {
              const currentDay = formatSiteDay(message.sent_at);
              const showDay = currentDay !== previousDay && currentDay !== '—';
              previousDay = currentDay;
              const hostSide = message.sender === 'Host';
              const person = hostSide ? thread.host : message.sender === 'Guest' ? thread.guest : null;
              const name = person?.id ? person.name.split(/\s+/)[0] : '';
              const fullTime = formatDateTime(message.sent_at);
              return <div key={message.id}>
                {showDay && <div className={styles.day}><span>{currentDay}</span></div>}
                <div className={`${styles.messageLine} ${hostSide ? styles.messageLineHost : ''}`}>
                  <article className={`${styles.bubble} ${hostSide ? styles.bubbleHost : ''}`} aria-label={`${message.sender} message ${message.id}`}>
                    <div className={styles.bubbleHead}><strong>{name || message.sender}</strong>{name && <small>{message.sender}</small>}
                      {!message.deleted_at && editId !== message.id && (editing || deleting) && <RowActionsMenu rowId={message.id} label={`Options for message ${message.id}`} items={[
                        ...(editing ? [{ key: 'edit', label: 'Edit', icon: <Pencil size={16} aria-hidden="true" />, onSelect: () => beginEdit(message) }] : []),
                        ...(deleting ? [{ key: 'delete', label: 'Delete', tone: 'danger' as const, icon: <Trash2 size={16} aria-hidden="true" />, onSelect: () => setDeleteId(message.id) }] : []),
                      ]} />}
                    </div>
                    {!!message.reply_id && !message.deleted_at && <blockquote className={styles.reply}><strong>Reply to #{message.reply_id}</strong>{message.reply_text && <p>{message.reply_text}</p>}</blockquote>}
                    {message.deleted_at ? <p className={styles.deleted}>This message was deleted</p> : editing && editId === message.id ? <div className={styles.editor}>
                      <label htmlFor={`chat-edit-${message.id}`}>Edit message</label>
                      <textarea id={`chat-edit-${message.id}`} className={textareaClassName} value={draft} maxLength={2000} rows={3} ref={editRef}
                        aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? 'chat-edit-error' : undefined}
                        onKeyDown={event => { if (event.key === 'Escape' && !busy) setEditId(null); }}
                        onChange={event => { setDraft(event.target.value); setFieldError(''); }} />
                      {fieldError && <p id="chat-edit-error" role="alert">{fieldError}</p>}
                      <small>{draft.length}/2000</small>
                      <div className={styles.editActions}><Button variant="primary" loading={busy} onClick={() => void act('edit', message.id)}>Save</Button><Button disabled={busy} onClick={() => setEditId(null)}>Cancel</Button></div>
                    </div> : <>
                      {message.image && /^https:\/\//i.test(message.image) && <Attachment key={message.image} message={message} onOpen={setPhoto} />}
                      {message.text && <p className={styles.bubbleText}>{message.text}</p>}
                    </>}
                    <footer className={styles.bubbleFoot}>{message.edited_at && !message.deleted_at && <span>Edited</span>}
                      <Timestamp value={message.sent_at} title={fullTime}>{fullTime.split(', ').at(-1)}</Timestamp>
                      {message.read && <span className={styles.readTicks}><CheckCheck size={15} aria-hidden="true" /><span className="visually-hidden">Read</span></span>}
                    </footer>
                  </article>
                </div>
              </div>;
            })}
          </div>
        </div>
        <div className={styles.threadCue}><ScrollCue direction={direction} indicatorRef={indicatorRef} onClick={jump} downLabel="Jump to latest message" upLabel="Scroll to earlier messages" /></div>
      </div>
    </>}
    <Lightbox images={photo ? [photo] : []} index={photo ? 0 : null} title="Chat attachment" onIndex={ignoreIndex} onClose={closePhoto} />
    <ConfirmDialog open={deleting && deleteId !== null} title="Delete chat message?" message={`Message #${deleteId ?? ''} will become a deleted placeholder for both participants. Type DELETE to confirm.`}
      confirmLabel="Delete message" tone="danger" typeToConfirm="DELETE" busy={busy} onConfirm={() => { if (deleteId !== null) void act('delete', deleteId); }} onCancel={() => setDeleteId(null)} />
  </section>;
}

const ignoreIndex = () => {};
