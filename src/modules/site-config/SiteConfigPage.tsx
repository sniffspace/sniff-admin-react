import { useEffect, useRef, useState } from 'react';
import { useCatalogueSearch } from '@/hooks/useCatalogueSearch';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { Badge, Button, Card, Field, LinkButton, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { SearchInput } from '@/components/common/SearchInput';
import { Modal } from '@/components/common/Modal';
import { useAuth } from '@/context/useAuth';
import { ApiError, messageOf } from '@/lib/http';
import { settingsKey, siteConfigApi, validateSetting, type SiteSetting, type SiteSettings } from './api';
import styles from './SiteConfig.module.css';

/**
 * Lists the site's public configuration by category, with access checked before loading or editing.
 * @returns The Config screen and the selected setting's editor.
 */
export default function SiteConfigPage() {
  const { can } = useAuth();
  const allowed = can('settings.view');
  const canEdit = allowed && can('settings.edit');
  const roles = can('admins.view');
  const pages = can('pages.view');
  const layout = pages && can('builder.view');
  const { search, setSearch, term } = useCatalogueSearch();
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<SiteSetting | null>(null);
  const filtered = Boolean(term || category);
  const settings = useQuery({
    queryKey: filtered ? [...settingsKey, 'filtered', term, category] : settingsKey,
    queryFn: ({ signal }) => siteConfigApi.read(signal, term, category),
    placeholderData: keepPreviousData,
    gcTime: filtered ? 0 : undefined,
    enabled: allowed,
  });
  useEffect(() => { document.title = 'Config · SniffSpace Admin'; }, []);

  if (!allowed) return <EmptyState title="You do not have access to this screen" />;
  const shown = settings.data?.rows ?? [];
  const groups = settings.data?.groups ?? [];
  const available = settings.data?.available ?? 0;
  const searching = settings.isPlaceholderData || search.trim() !== term;

  return (
    <>
      <PageHead
        title="Config"
        subtitle="Manage public details, listing limits and website defaults."
        crumbs={[{ label: 'System' }, { label: 'Config' }]}
        aside={!canEdit && <Badge>View only</Badge>}
      />
      {(roles || pages) && (
        <nav className={styles.related} aria-label="Related settings">
          {roles && <LinkButton to="/roles">Roles and permissions{canEdit ? ' · Column visibility' : ''}</LinkButton>}
          {pages && <LinkButton to="/marketing/pages">Pages</LinkButton>}
          {layout && <LinkButton to="/marketing/pages/site/header">Site header</LinkButton>}
          {layout && <LinkButton to="/marketing/pages/site/footer">Site footer</LinkButton>}
        </nav>
      )}
      {settings.error && <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />}
      {settings.isPending ? (
        <Card flush><TableSkeleton rows={5} columns={2} /></Card>
      ) : available > 0 || filtered || search ? (
        <>
          <div className={styles.tools}>
            <SearchInput label="Search settings" placeholder="Search by name, description or value" value={search} onChange={setSearch} />
            <label className={styles.category}>Category
              <select className={selectClassName} value={category} onChange={event => setCategory(event.target.value)}>
                <option value="">All categories</option>
                {groups.map(group => <option key={group}>{group}</option>)}
              </select>
            </label>
            <span role="status">{searching ? 'Searching…' : `${settings.data?.total ?? 0} of ${available} settings`}</span>
          </div>
          {!settings.error && !searching && !shown.length && <EmptyState title="No matching settings" message="Try a different search or category."
            action={<Button onClick={() => { setSearch(''); setCategory(''); }}>Reset filters</Button>} />}
          {searching ? <Card flush><TableSkeleton rows={5} columns={2} /></Card> : <div className={styles.groups}>
            {groups.map(group => {
              const items = shown.filter(item => item.group === group);
              if (!items.length) return null;
              return (
                <Card key={group} title={group}>
                  <ul className={styles.list}>
                    {items.map(item => (
                      <li key={item.key} className={styles.row} data-cue-clear="">
                        <div className={styles.details}>
                          <h3>{item.label}</h3>
                          <p>{item.help}</p>
                          {item.locked_reason && <p>{item.locked_reason}</p>}
                        </div>
                        <div className={styles.value}>
                          {item.value === null ? <Badge tone="warning">Value withheld</Badge> : item.value || <span className="text-muted">Not set</span>}
                        </div>
                        {canEdit && !item.locked_reason && (
                          <Button variant="ghost" aria-label={`Edit ${item.label}`} icon={<Pencil size={15} aria-hidden="true" />}
                            onClick={() => setEditing(item)}>Edit</Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>}
        </>
      ) : !settings.error && <EmptyState title="No settings available" message="There are no supported settings on this site yet." />}
      {editing && canEdit && (
        <EditSetting initial={editing} close={() => setEditing(null)} reload={async () => {
          const fresh = await settings.refetch({ throwOnError: true });
          const current = fresh.data?.rows.find(item => item.key === editing.key);
          if (current || !filtered) return current;
          // A concurrent change can move the setting outside the current search.
          const all = await siteConfigApi.read(new AbortController().signal);
          return all.rows.find(item => item.key === editing.key);
        }} />
      )}
    </>
  );
}

interface EditSettingProps {
  initial: SiteSetting;
  close: () => void;
  reload: () => Promise<SiteSetting | undefined>;
}

/**
 * Holds one reviewed revision while editing so a refresh cannot silently replace a draft.
 * @param props - Original setting and callbacks for closing or reloading the editor.
 * @returns A labelled input, guidance and save feedback in the shared modal.
 */
function EditSetting({ initial, close, reload }: EditSettingProps) {
  const client = useQueryClient();
  const [setting, setSetting] = useState(initial);
  const [draft, setDraft] = useState(initial.value ?? '');
  const [error, setError] = useState('');
  const [reloading, setReloading] = useState(false);
  const submitting = useRef(false);
  const save = useMutation({
    mutationFn: async (value: string) => {
      await client.cancelQueries({ queryKey: settingsKey });
      return siteConfigApi.update(setting, value);
    },
    onSuccess: ({ setting: saved, related }) => {
      client.setQueryData<SiteSettings>(settingsKey, current => current && {
        ...current,
        rows: current.rows.map(item => item.key === saved.key ? saved : related?.key === item.key ? related : item),
      });
      void client.invalidateQueries({ queryKey: [...settingsKey, 'filtered'] });
      close();
    },
  });
  const busy = save.isPending || reloading;
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const changed = draft !== (setting.value ?? '');

  /**
   * Validates the draft and submits the reviewed revision once.
   * @returns A promise settling after the save attempt.
   */
  const submit = async () => {
    if (submitting.current || busy) return;
    const value = draft.trim();
    const issue = validateSetting(setting, value);
    setError(issue);
    if (issue) return;
    submitting.current = true;
    try {
      await save.mutateAsync(value);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      submitting.current = false;
    }
  };

  /**
   * Replaces a conflicting draft only on the administrator's explicit request.
   * @returns A promise settling after the latest setting has been loaded.
   */
  const loadCurrent = async () => {
    if (busy || submitting.current) return;
    submitting.current = true;
    setReloading(true);
    try {
      const current = await reload();
      if (!current) return setError('This setting is no longer available.');
      setSetting(current);
      setDraft(current.value ?? '');
      save.reset();
      setError('');
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      submitting.current = false;
      setReloading(false);
    }
  };

  return (
    <Modal open title={`Edit ${setting.label}`} description="Changes can take a few minutes to appear on the website and in the app."
      busy={busy} onClose={close}
      footer={<>
        <Button disabled={busy} onClick={close}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} disabled={reloading} onClick={() => void submit()}>Save changes</Button>
      </>}>
      <Field label={setting.label} required={setting.required}
        hint={setting.kind === 'integer' ? `${setting.help} Enter ${setting.min} to ${setting.max}.` : setting.help} error={error}>
        {({ id, invalid, describedBy }) => {
          const shared = {
            id, maxLength: setting.max_length, value: draft, disabled: busy, required: setting.required,
            'aria-describedby': describedBy, 'aria-invalid': invalid || undefined,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              setDraft(event.target.value);
              if (!conflict) setError('');
            },
          };
          return setting.kind === 'textarea' ? <textarea {...shared} className={textareaClassName} rows={4} />
            : <input {...shared} className={inputClassName} type={setting.kind === 'abn' || setting.kind === 'integer' ? 'text' : setting.kind}
                inputMode={['abn', 'tel', 'integer'].includes(setting.kind) ? 'numeric' : undefined} />;
        }}
      </Field>
      <div className={styles.feedback}>
        <span role="status">{busy ? reloading ? 'Loading current value…' : 'Saving…' : changed ? 'Unsaved change' : ''}</span>
        <span>{draft.length} / {setting.max_length}</span>
      </div>
      {setting.value === null && <p>The stored value could not be shown safely. Enter a replacement to update it.</p>}
      {conflict && <Button loading={reloading} onClick={() => void loadCurrent()}>Load current value</Button>}
    </Modal>
  );
}
