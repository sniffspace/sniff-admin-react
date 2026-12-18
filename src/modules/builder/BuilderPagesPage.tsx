import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Link2 } from 'lucide-react';
import { Button, Card, Field, inputClassName, LinkButton, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError } from '@/lib/http';
import { builderApi, builderPath } from './api';
import styles from './Builder.module.css';

const ADDRESS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
/** The server's reasons that are about the address, so they are shown at its box. */
const ADDRESS_REFUSALS = ['address_taken', 'invalid_address'];

/**
 * Makes a page address from the page's name.
 *
 * @param name - The name as typed, in any language or style.
 * @returns Lower-case words joined by hyphens, up to the 100 characters an address may have.
 */
function addressFrom(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/&/g, ' and ').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');
}

/**
 * Starts a new page as a private draft in the existing Pages manager.
 *
 * @returns The page details form or a read-only access message.
 */
export default function BuilderPagesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const nameInput = useRef<HTMLInputElement>(null);
  const addressInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  // The address follows the name until somebody types an address of their own.
  const [ownAddress, setOwnAddress] = useState(false);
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
      const message = failure instanceof Error ? failure.message : 'The draft could not be created. Try again.';
      if (failure instanceof ApiError && ADDRESS_REFUSALS.includes(failure.type)) {
        setError({ field: 'slug', message });
        addressInput.current?.focus();
      } else setError({ message });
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
            <Field label="Page name" required hint="Shown in the Pages list and as the page’s first heading." error={error?.field === 'name' ? error.message : undefined}>
              {({ id, describedBy, invalid }) => (
                <input id={id} ref={nameInput} className={inputClassName} value={name} maxLength={150} required readOnly={busy}
                  placeholder="Quiet parks for dogs" aria-invalid={invalid} aria-describedby={describedBy}
                  onChange={event => {
                    setName(event.target.value);
                    if (!ownAddress) setSlug(addressFrom(event.target.value));
                    setError(undefined);
                  }} />
              )}
            </Field>
            <Field label="Page address" required hint="Use lower-case letters, numbers and hyphens. A slash separates sections."
              error={error?.field === 'slug' ? error.message : undefined}>
              {({ id, describedBy, invalid }) => (
                <input id={id} ref={addressInput} className={inputClassName} value={slug} maxLength={100} required readOnly={busy}
                  placeholder="walks/quiet-parks" autoCapitalize="none" autoComplete="off" spellCheck={false}
                  aria-invalid={invalid} aria-describedby={describedBy}
                  onChange={event => { setSlug(event.target.value); setOwnAddress(event.target.value !== ''); setError(undefined); }} />
              )}
            </Field>
          </div>
          {validPath && <p className={styles.address}><Link2 size={16} aria-hidden="true" /><span>/{path}</span></p>}
          {error && !error.field && <p className={styles.error} role="alert">{error.message}</p>}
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
