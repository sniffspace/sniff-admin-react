import { useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns3, LockKeyhole, RotateCcw } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { http } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { accessApi, accessKeys } from '@/modules/access/api';
import { ColumnContext, normaliseHidden, hiddenFor, type Field, type Snapshot, type ColumnSession } from './columnModel';
import styles from './Columns.module.css';

interface Props {
  host: HTMLSpanElement | null;
  fields: Field[];
  count: number;
  sorted?: string;
  preview: (keys: string[] | null) => void;
}

/**
 * Offers the current table's permitted fields and an undoable live preview.
 * @param props - Current schema and temporary visibility callback.
 * @returns A heading button and the optional column editor.
 */
export function ColumnControls({ host, fields, count, sorted, preview }: Props) {
  const session = useContext(ColumnContext);
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(Boolean(session?.targetRole));
  const [target, setTarget] = useState(session?.targetRole ?? 0);
  const { can } = useAuth();
  const manage = can('admins.view', 'roles.edit');
  const roles = useQuery({
    queryKey: accessKeys.roles,
    queryFn: ({ signal }) => accessApi.roles(signal),
    enabled: Boolean(open && target && manage && session?.state?.enabled),
    retry: false,
  });
  const selected = useQuery({
    queryKey: [...(session?.queryKey ?? []), 'role', target],
    queryFn: ({ signal }) => http.get<Snapshot>('/column-visibility/role/' + target, { signal }),
    enabled: Boolean(manage && target && open && session?.state?.enabled),
    retry: false,
  });
  if (!session || !fields.length || fields.every(item => item.alwaysVisible)) return null;
  if (session.failed && !session.state) return host && createPortal(
    <button type="button" className={styles.trigger} onClick={session.retry}
      aria-label="Retry column preferences" title="Showing all permitted columns. Retry column preferences.">
      <RotateCcw size={16} aria-hidden="true" />
      <span>Retry</span>
    </button>, host);
  if (!session.state?.enabled) return null;
  const permitted = (roles.data?.rows ?? []).filter(role => role.access_type !== 'exclude' &&
    (role.full_access || role.permissions.includes(session.permission)) && role.permissions.every(key => can(key)));
  const role = permitted.find(option => Number(option.id) === target);
  const current = target ? selected.data : session.state;
  const close = () => {
    preview(null);
    setOpen(false);
    setTarget(0);
    if (target) void navigate(location.pathname + location.search + location.hash, {
      replace: true, state: { ...location.state, columnRole: undefined },
    });
  };
  const source = session.state.personal[session.list] ? 'My view' : session.state.defaults[session.list] ? 'Role default' : '';
  const hint = ['Columns', count + ' of ' + fields.length + ' shown', source, sorted && 'Sorted by ' + sorted]
    .filter(Boolean).join(' · ');
  return <>
    {host && createPortal(
      <button type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open}
        aria-label="Columns" title={hint} data-custom={source === 'My view' || undefined} onClick={() => setOpen(true)}>
        <Columns3 size={16} aria-hidden="true" />
        <span>Columns</span>
      </button>, host)}
    {open && <ColumnDialog key={target} fields={fields} session={session} preview={preview} target={target}
      saved={current} close={close} roleName={role?.name}
      pending={!!target && (roles.isPending || selected.isPending)}
      failed={!!target && (roles.isError || selected.isError || !role)}
      retry={() => { void roles.refetch(); void selected.refetch(); }} />}
  </>;
}

interface DialogProps {
  fields: Field[];
  preview: Props['preview'];
  session: ColumnSession;
  target: number;
  saved?: Snapshot;
  roleName?: string;
  pending: boolean;
  failed: boolean;
  retry: () => void;
  close: () => void;
}

/**
 * Separates a personal override, explicit show-all and reset to inherited settings.
 * @param props - Authorised fields, target, immutable server snapshot and preview callbacks.
 * @returns A searchable editor which retains the user's draft on failure.
 */
function ColumnDialog({ fields, session, preview, target, saved, pending, failed, roleName, close, retry }: DialogProps) {
  const [term, setTerm] = useState('');
  const [draft, setDraft] = useState<string[] | null | undefined>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const client = useQueryClient();
  const { list } = session;
  const inherited = target ? [] : session.state?.defaults[list] ?? [];
  const original = target ? saved?.defaults?.[list] ?? [] : hiddenFor(session);
  const hidden = normaliseHidden(fields, draft === undefined ? original : draft ?? inherited);
  const filter = term.trim().toLowerCase();
  const visible = fields.filter(item => (item.label + ' ' + (item.group ?? '')).toLowerCase().includes(filter));
  const groups = new Map<string, Field[]>();
  for (const field of visible) {
    const name = field.group ?? '';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(field);
  }
  const change = (keys: string[] | null) => {
    setError('');
    setDraft(keys);
    preview(keys ?? inherited);
  };
  const toggle = (items: Field[], checked: boolean) => {
    const next = new Set(hidden);
    for (const item of items) {
      if (item.alwaysVisible) continue;
      if (checked) next.delete(item.key);
      else next.add(item.key);
    }
    if (next.size === fields.length) {
      setError('Keep at least one column visible.');
      return;
    }
    change([...next]);
  };
  const selectAll = (items: Field[], name: string) => {
    const editable = items.filter(item => !item.alwaysVisible);
    const shown = editable.filter(item => !hidden.has(item.key)).length;
    return <label className={styles.group}>
      <input type="checkbox" checked={shown === editable.length} disabled={!editable.length}
        ref={element => { if (element) element.indeterminate = shown > 0 && shown < editable.length; }}
        onChange={event => toggle(items, event.target.checked)} />
      <span>{name}</span>
    </label>;
  };
  const save = async () => {
    if (sending.current || pending || failed || !saved) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const path = target ? '/column-visibility/role/' + target : '/column-visibility/me';
      const result = await http.put<Snapshot>(path, { list, hidden: draft === null ? null : [...hidden] }, { quiet: true });
      if (!result?.defaults || !result.personal) throw new Error('Invalid column settings');
      await client.cancelQueries({ queryKey: session.queryKey });
      if (target) {
        client.setQueryData([...session.queryKey, 'role', target], result);
        if (target === session.ownRole) client.setQueryData<Snapshot>(session.queryKey,
          state => state && { ...state, defaults: result.defaults });
      } else client.setQueryData(session.queryKey, result);
      toast.success(target ? 'Default columns saved for ' + roleName : 'Columns saved');
      close();
    } catch {
      setError('Could not save columns. Your choices are still here. Please try again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return <Modal open title="Column visibility" description={session.label + ' · ' + (target ? 'Role default' + (roleName ? ' · ' + roleName : '') : 'My view')}
    onClose={close} busy={busy} footer={<div className={styles.actions}>
      {!pending && !failed && <Button variant="ghost" disabled={busy} icon={<RotateCcw size={15} aria-hidden="true" />}
        onClick={() => change(null)}>Reset to default</Button>}
      <Button disabled={busy} onClick={close}>Cancel</Button>
      {!pending && !failed && <Button variant="primary" loading={busy}
        onClick={() => void save()}>{target ? 'Save role default' : 'Save columns'}</Button>}
    </div>}>
    <fieldset className={styles.editor} disabled={busy}>
      {pending ? <p role="status">Loading role defaults…</p> : failed ?
        <div><p role="alert">This role is unavailable or you cannot change it.</p><Button onClick={retry}>Retry</Button></div> : <>
        <p className={styles.message}>{target ? 'Applies to members without a personal view. Access stays the same.'
          : 'Only your account uses these choices. Filters and exports stay the same.'}</p>
        <input className={styles.search} type="search" maxLength={100} aria-label="Search columns" placeholder="Search columns"
          value={term} onChange={event => setTerm(event.target.value)} />
        <div className={styles.summary} role="status">
          <strong>{fields.length - hidden.size} of {fields.length} shown</strong>
          {draft === null && <span>{target ? 'All permitted columns' : 'Using default columns'}</span>}
        </div>
        {error && <p role="alert" className={styles.message}>{error}</p>}
        <div className={styles.choices}>
          {visible.length > 0 ? selectAll(visible, filter ? 'Select all matches' : 'Select all') : <p>No matching columns.</p>}
          {Array.from(groups, ([name, items]) => <div key={name}>
            {name && selectAll(items, name)}
            {items.map(item => <label className={styles.row} key={item.key}>
              <input type="checkbox" checked={!hidden.has(item.key)} disabled={item.alwaysVisible}
                onChange={event => toggle([item], event.target.checked)} />
              <span>{item.label}</span>
              {item.alwaysVisible && <LockKeyhole size={14} aria-hidden="true" />}
            </label>)}
          </div>)}
        </div>
      </>}
    </fieldset>
  </Modal>;
}
