import { useLocation, useParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { builderApi, builderPath } from './api';
import { BuilderCanvas } from './BuilderCanvas';
import type { BuilderContent } from './layers';

/** Opens the site header or footer using the same version and permission checks as a block page. */
export default function SharedPartPage() {
  const { part } = useParams();
  const active = part === 'header' || part === 'footer';
  const key = part === 'footer' ? 'site_footer' : 'site_header';
  const path = builderPath + '/site/' + part;
  const name = part === 'header' ? 'Header' : 'Footer';
  const editing = useLocation().pathname.endsWith('/edit');
  const { can } = useAuth();
  const cache = useQueryClient();
  const entry = useQuery({
    queryKey: ['builder-entry', 'shared_part', key],
    queryFn: ({ signal }) => builderApi.shared(key, signal),
    enabled: active && can('builder.view'),
  });
  const version = entry.data?.draft?.version || entry.data?.live_version || 0;
  const stored = useQuery({
    queryKey: ['site-part-document', key, version, entry.data?.draft?.hash],
    queryFn: async ({ signal }) => {
      const result = await builderApi.sharedVersion(key, version, signal);
      if (entry.data?.draft && result.hash !== entry.data.draft.hash)
        throw new Error('The draft changed. Reload the page to open the latest version.');
      return result.content;
    },
    enabled: active && editing && can('builder.edit') && version > 0,
  });
  const source = useQuery({
    queryKey: ['site-menu-source'],
    queryFn: ({ signal }) => builderApi.menus(signal),
    enabled:
      active &&
      editing &&
      can('builder.edit') &&
      entry.isSuccess &&
      (!version || (stored.isSuccess && (!stored.data?.navigation || (part === 'header' && !stored.data?.notice)))),
    staleTime: 60000,
  });
  const specs = useQuery({
    queryKey: ['builder-catalogue'],
    queryFn: ({ signal }) => builderApi.catalogue(signal),
    enabled: active && editing && can('builder.edit'),
  });
  const publish = useMutation({
    mutationFn: () => builderApi.publishShared(key, entry.data!.draft_token),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['builder-entry', 'shared_part', key] });
      toast.success(name + ' published');
    },
  });
  const err =
    entry.error || stored.error || specs.error || source.error || publish.error;
  const doc: BuilderContent | undefined =
    editing && (stored.data || !version) && (stored.data?.navigation || source.data?.[key])
      ? { ...(stored.data ?? { sections: [] }), navigation: stored.data?.navigation ?? source.data?.[key] }
      : undefined;
  return (
    <>
      <PageHead title={name} crumbs={[{ label: 'Pages', to: builderPath }, { label: name }]} />
      {!active || !can('builder.view') ? (
        <p>You need access to the site builder.</p>
      ) : err ? (
        <p role="alert">{err.message}</p>
      ) : !entry.data ? (
        <p role="status">Opening site design…</p>
      ) : editing && can('builder.edit') ? (
        doc && specs.data && (part !== 'header' || doc.notice || source.isSuccess) ? (
          <BuilderCanvas
            pictureBase={entry.data.picture_base} canPublish={can('builder.publish')} canSaveTemplate={can('builder.edit')}
            key={key + entry.data.draft_token}
            defaultNotice={source.data?.notice}
            initial={doc}
            marker={entry.data.draft_token}
            pageKey={key}
            sharedPart={part}
            catalogue={specs.data}
            frameUrl={entry.data.editor_frame_url}
          />
        ) : (
          <p role="status">Opening menus…</p>
        )
      ) : (
        <Card title="Publication">
          <p>
            {entry.data.live_version
              ? 'Published version ' + entry.data.live_version
              : 'Using the original site design'}
          </p>
          <div>
            {can('builder.edit') && <LinkButton to={path + '/edit'}>Edit {part}</LinkButton>}{' '}
            {entry.data.draft && can('builder.publish') && (
              <Button loading={publish.isPending} onClick={() => publish.mutate()}>
                Publish {part}
              </Button>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
