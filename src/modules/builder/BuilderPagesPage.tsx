import { useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Link2 } from 'lucide-react';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath } from './api';
import styles from './Builder.module.css';

const ADDRESS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/**
 * Starts a new page as a private draft in the existing Pages manager.
 *
 * @returns The page details form or a read-only access message.
 */
export default function BuilderPagesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const addressInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState<{ field?: 'name' | 'slug'; message: string }>();
  const path = slug.trim();
  const validPath = ADDRESS.test(path) && path.length <= 100;

  /**
   * Validates the address syntax before the server checks reserved and occupied paths.
   *
   * @param event - The page creation form submission.
   * @returns A promise that resolves after the editor opens or the error is shown.
   */
  async function create(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (!name.trim() || name.trim().length > 150 || /[<>]/.test(name)) {
      setError({ field: 'name', message: 'Enter a page name of up to 150 characters without angle brackets.' });
      nameInput.current?.focus();
      return;
    }
    if (!validPath) {
      setError({ field: 'slug', message: 'Use lower-case letters, numbers and hyphens. Add a slash only between parts of the address.' });
      addressInput.current?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const created = await builderApi.create(name.trim(), path);
      void cache.invalidateQueries({ queryKey: ['app-pages'] });
      toast.success('Draft created');
      void navigate(builderPath + '/' + encodeURIComponent(created.key) + '/edit', { replace: true });
    } catch (failure) {
      setError({ message: failure instanceof Error ? failure.message : 'The draft could not be created. Try again.' });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <>
    <PageHead title="New page" crumbs={[{ label: 'Marketing' }, { label: 'Pages', to: builderPath }, { label: 'New page' }]} />
    {can('builder.edit') && can('builder.view') ? (
      <Card title="Page details" description="Create a draft, then add content in the editor. Visitors will see the page once you publish it.">
        <form className={styles.createPage} onSubmit={create} noValidate>
          <div className={styles.newFields}>
            <div className={styles.field}>
              <label htmlFor={id + '-name'}>Page name</label>
              <input id={id + '-name'} ref={nameInput} value={name} maxLength={150} required readOnly={busy}
                placeholder="Quiet parks for dogs" aria-invalid={error?.field === 'name'}
                aria-describedby={error?.field === 'name' ? id + '-error' : undefined}
                onChange={event => { setName(event.target.value); setError(undefined); }} />
            </div>
            <div className={styles.field}>
              <label htmlFor={id + '-address'}>Page address</label>
              <input id={id + '-address'} ref={addressInput} value={slug} maxLength={100} required readOnly={busy}
                placeholder="walks/quiet-parks" autoCapitalize="none" spellCheck={false}
                aria-invalid={error?.field === 'slug'} aria-describedby={id + (error?.field === 'slug' ? '-error' : '-hint')}
                onChange={event => { setSlug(event.target.value); setError(undefined); }} />
              <small id={id + '-hint'}>Use lower-case letters, numbers and hyphens. A slash separates sections.</small>
            </div>
          </div>
          {validPath && <div className={styles.address}><Link2 size={16} aria-hidden="true" /><span>/{path}</span></div>}
          {error && <p className={styles.error} id={id + '-error'} role="alert">{error.message}</p>}
          <div className={styles.formActions}>
            {!busy && <LinkButton to={builderPath}>Cancel</LinkButton>}
            <Button type="submit" loading={busy} variant="primary" iconRight={<ArrowRight size={16} aria-hidden="true" />}>Create draft</Button>
          </div>
        </form>
      </Card>
    ) : (
      <Card><p>You need permission to create pages.</p><LinkButton to={builderPath}>Back to pages</LinkButton></Card>
    )}
  </>;
}
