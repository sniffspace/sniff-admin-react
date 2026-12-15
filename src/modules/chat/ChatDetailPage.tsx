import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Trash2 } from 'lucide-react';
import { Button, Card, PageHead, textareaClassName } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';

import { chatApi, chatKeys } from './api';
import type { ChatMessage } from './api';
import styles from './Chat.module.css';

export default function ChatDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const cache = useQueryClient();
  const { can } = useAuth();
  const access = useIdentityAccess();
  const [cursors, setCursors] = useState<(number | null)[]>([null]);
  const beforeId = cursors.at(-1) ?? null;
  const [editId, setEditId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const conversation = useQuery({ queryKey: chatKeys.one(id), queryFn: ({ signal }) => chatApi.one(id, signal), enabled: Number.isInteger(id) && id > 0 });
  const messages = useQuery({ queryKey: chatKeys.messages(id, beforeId ?? 0), queryFn: ({ signal }) => chatApi.messages(id, beforeId, '', signal), enabled: Number.isInteger(id) && id > 0, refetchInterval: 15_000 });
  useEffect(() => { document.title = `Chat #${rawId} · SniffSpace Admin`; }, [rawId]);
  if (!Number.isInteger(id) || id < 1) return <ErrorState error={new Error('That conversation does not exist.')} />;
  if (conversation.error) return <ErrorState error={conversation.error} onRetry={() => void conversation.refetch()} />;
  if (!conversation.data) return <PawLoader label="Loading conversation…" />;
  const thread = conversation.data;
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
        toast.success('Message updated');
        setEditId(null);
      } else {
        await chatApi.remove(id, messageId);
        toast.success('Message deleted');
        setDeleteId(null);
      }
      await cache.invalidateQueries({ queryKey: chatKeys.all });
    } catch (error) { toast.error(action === 'edit' ? 'Could not update the message' : 'Could not delete the message', messageOf(error)); }
    finally { setBusy(false); }
  };
  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await chatApi.exportCsv(id);
      saveFile(blob, filename);
      toast.success('Conversation exported', `${filename} has been downloaded.`);
    } catch (error) { toast.error('Could not export conversation', messageOf(error)); }
    finally { setExporting(false); }
  };
  const beginEdit = (message: ChatMessage) => { setEditId(message.id); setDraft(message.text); };
  return <>
    <PageHead title={`Chat #${thread.id}`} subtitle={`${thread.guest.name} and ${thread.host.name}`}
      crumbs={[{ label: 'Communication' }, { label: 'Chat', to: '/communication/chat' }, { label: `#${thread.id}` }]}
      actions={can('chat.export') ? <Button type="button" variant="secondary" icon={<Download size={17} aria-hidden="true" />} disabled={!access.revealed || exporting} loading={exporting} onClick={() => void exportCsv()}>Export CSV</Button> : undefined} />
    <IdentityAccessBar />
    {can('chat.export') && !access.revealed ? <p className={styles.hint}>Enter your access code to export this conversation.</p> : null}
    <div className={styles.layout}>
      <Card title="Conversation details">
        <dl className={styles.facts}>
          <div><dt>Guest</dt><dd>{thread.guest.id ? <Link to={`/customers/${thread.guest.id}`}>{thread.guest.name} (#{thread.guest.id})</Link> : 'Unknown'}</dd></div>
          <div><dt>Host</dt><dd>{thread.host.id ? <Link to={`/customers/${thread.host.id}`}>{thread.host.name} (#{thread.host.id})</Link> : 'Unknown'}</dd></div>
          <div><dt>Chat records</dt><dd>{thread.masters.length}</dd></div>
        </dl>
        <div className={styles.related}>
          {thread.masters.map((master) => <div className={styles.relatedItem} key={master.id}>
            <strong>Chat #{master.id}</strong>
            {master.booking_id ? <Link to={`/bookings/${master.booking_id}`}>Booking #{master.booking_id}</Link> : null}
            {master.space_id ? <Link to={`/spaces/${master.space_id}`}>Space #{master.space_id}</Link> : null}
            <span>{master.status === '1' ? 'Open' : 'Closed'}{master.archived ? ' · Archived' : ''}</span>
          </div>)}
        </div>
      </Card>
      <Card title="Messages" description="Messages from every linked chat record appear in time order. This page checks for new messages automatically.">
        {messages.error ? <ErrorState error={messages.error} onRetry={() => void messages.refetch()} /> : null}
        {!messages.data && !messages.error ? <ContentSkeleton shape="messages" label="Loading messages…" /> : null}
        {messages.data?.rows.length === 0 ? <p>No messages in this conversation yet.</p> : null}
        {messages.data ? <>
          <div className={styles.messages}>
            {messages.data.rows.map((message) => <article key={message.id} className={styles.message} aria-label={`${message.sender} message ${message.id}`}>
              <header className={styles.messageHeader}>
                <strong>{message.sender}</strong>
                <span>#{message.sender_id}</span>
                <span><Timestamp value={message.sent_at} wall /></span>
                {message.edited_at && !message.deleted_at ? <span>Edited</span> : null}
                {message.read ? <span>Read</span> : null}
              </header>
              {message.reply_id ? <p className={styles.reply}>Reply to #{message.reply_id}{message.reply_text ? `: ${message.reply_text}` : ''}</p> : null}
              {message.deleted_at ? <p className={styles.deleted}>This message was deleted</p> : editId === message.id ? <div className={styles.editor}>
                <label htmlFor={`chat-edit-${message.id}`}>Edit message</label>
                <textarea id={`chat-edit-${message.id}`} className={textareaClassName} value={draft} maxLength={2000} rows={4} onChange={(event) => setDraft(event.target.value)} />
                <span>{draft.length}/2000</span>
                <div className={styles.actions}><Button type="button" variant="primary" loading={busy} disabled={busy} onClick={() => void act('edit', message.id)}>Save message</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditId(null)}>Cancel</Button></div>
              </div> : <>
                {message.text ? <p className={styles.messageText}>{message.text}</p> : null}
                {message.image && /^https:\/\//i.test(message.image) ? <a href={message.image} target="_blank" rel="noopener noreferrer">View image attachment</a> : null}
                {access.revealed && (can('chat.edit') || can('chat.delete')) ? <div className={styles.actions}>
                  {can('chat.edit') ? <Button type="button" variant="secondary" icon={<Pencil size={15} aria-hidden="true" />} disabled={busy} onClick={() => beginEdit(message)}>Edit</Button> : null}
                  {can('chat.delete') ? <Button type="button" variant="dangerQuiet" icon={<Trash2 size={15} aria-hidden="true" />} disabled={busy} onClick={() => setDeleteId(message.id)}>Delete</Button> : null}
                </div> : null}
              </>}
            </article>)}
          </div>
          {(messages.data.has_more || beforeId !== null) ? <nav className={styles.pager} aria-label="Message pages">
            <Button type="button" variant="secondary" disabled={!messages.data.has_more} onClick={() => { const target = messages.data?.next_before_id; if (target != null) setCursors(history => [...history, target]); }}>Older messages</Button>
            <Button type="button" variant="secondary" disabled={beforeId === null} onClick={() => setCursors(history => history.slice(0, -1))}>Newer messages</Button>
          </nav> : null}
        </> : null}
      </Card>
    </div>
    <ConfirmDialog open={deleteId !== null} title="Delete chat message?" message={`Message #${deleteId ?? ''} will become a deleted placeholder for both participants. Type DELETE to confirm.`}
      confirmLabel="Delete message" tone="danger" typeToConfirm="DELETE" busy={busy} onConfirm={() => { if (deleteId !== null) void act('delete', deleteId); }} onCancel={() => setDeleteId(null)} />
  </>;
}
