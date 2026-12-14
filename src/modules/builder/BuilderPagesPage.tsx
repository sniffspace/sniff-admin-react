import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath } from './api';
import styles from './Builder.module.css';

/** Creates an unpublished page in the Pages manager. */
export default function BuilderPagesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');
  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await builderApi.create(name.trim(), slug.trim());
      void cache.invalidateQueries({ queryKey: ['app-pages'] });
      toast.success('Draft created');
      navigate(`${builderPath}/${created.key}/edit`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The draft could not be created.');
    } finally { setBusy(false); }
  }
  return <>
    <PageHead title="New page" crumbs={[{ label: 'Pages', to: builderPath }, { label: 'New page' }]} />
    {can('builder.edit') ? <Card title="Page details"><form onSubmit={create} className={styles.form}>
      <label>Page name<input value={name} maxLength={150} required pattern="[^<>]+" onChange={(e) => setName(e.target.value)} /></label>
      <label>Page address<input value={slug} maxLength={100} required placeholder="walks/quiet-parks" autoCapitalize="none" spellCheck={false} pattern="[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*" onChange={(e) => setSlug(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}<div><Button type="submit" loading={busy}>Create draft</Button></div>
    </form></Card> : <p>You need permission to create pages.</p>}
  </>;
}
