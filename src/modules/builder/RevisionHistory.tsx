import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GitCompareArrows } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { ErrorState, SectionSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import type { AppPage, AppPageEdit } from '../app-pages/api';
import { withIds, type LocalList } from '../app-pages/listOps';
import { isList, originalOf, pictureSrc, type Values } from '../app-pages/pageParts';
import { LiveScreenCanvas } from '../app-pages/LiveScreenCanvas';
import { PageCanvas } from '../app-pages/PageCanvas';
import { layerName } from '../app-pages/nativeDesign';
import { StudioDevices } from './Studio';
import { VisualCanvas, type CanvasDevice } from './VisualCanvas';
import type { BuilderContent, Layer } from './layers';
import type { BuilderKind } from './api';
import fields from './EditorFields.module.css';
import styles from './RevisionHistory.module.css';

type Snapshot = BuilderContent | AppPageEdit[];
interface Mark { id: string; label: string; value: string }
interface Marks { side: 'before' | 'after'; ids: string[] }
interface Props {
  focusVersion?: number | null;
  initialPage?: number;
  onDismiss?: () => void;
  kind?: BuilderKind;
  pageKey: string;
  name: string;
  src?: string | null;
  native?: AppPage;
  sharedPart?: 'header' | 'footer';
}

const unchanged = () => {};
const versionName = (version: number) => version ? 'Version ' + version : 'Original';
const versionsOf = (kind: BuilderKind, key: string) => `/builder/${kind}/${encodeURIComponent(key)}/versions`;

/**
 * Maps the stored changes of an earlier version back onto this page's original values.
 *
 * @param page - The page as it is now.
 * @param edits - What that version changed.
 * @returns The value of every field at that version.
 */
function historicValues(page: AppPage, edits: AppPageEdit[]): Values {
  const values = originalOf(page);
  const fields = [...(page.page_fields ?? []), ...page.sections.flatMap(section => section.fields)];
  for (const edit of edits) {
    if (!Object.hasOwn(values, edit.path)) continue;
    const field = fields.find(item => item.path === edit.path);
    if (field && isList(field) && Array.isArray(edit.value)) values[edit.path] = withIds(field, edit.value as LocalList);
    else if (typeof edit.value === 'string' || typeof edit.value === 'boolean') values[edit.path] = edit.value;
  }
  return values;
}

/**
 * Lists every part of a version by its own id, so a part that only moved is still matched.
 *
 * @param document - The stored version.
 * @param page - The original page it belongs to, when it is not made of blocks only.
 * @returns Each part's name and value, with its parent and place.
 */
function partsOf(document: Snapshot, page?: AppPage): Map<string, Mark> {
  const result = new Map<string, Mark>();
  const add = (id: string, label: string, value: unknown) => result.set(id, {
    id, label, value: JSON.stringify(value, (_key, child) =>
      child && typeof child === 'object' && !Array.isArray(child)
        ? Object.fromEntries(Object.keys(child).sort().map(key => [key, child[key]])) : child),
  });
  const blocks = (list: Layer[], parent: string) => list.forEach((node, index) => {
    const { blocks: children, ...own } = node;
    add((page ? 'design/' : '') + node.id, layerName(node), [parent, index, own]);
    if (children) blocks(children, node.id);
  });
  if (!Array.isArray(document)) {
    blocks(document.sections, '');
    const settings = {
      footer_settings: 'footer settings', navigation: 'navigation', notice: 'notice', brand: 'branding',
      social: 'social links', phone_menus: 'phone menu', old_app: 'older app settings',
    };
    for (const [key, label] of Object.entries(settings)) {
      const setting = document[key as keyof typeof settings];
      if (setting !== undefined) add('@settings/' + key, label, setting);
    }
    return result;
  }
  const fields = page ? [...(page.page_fields ?? []), ...page.sections.flatMap(section => section.fields)] : [];
  for (const edit of document) {
    if (edit.path === 'page/builder_layout' && typeof edit.value === 'string') {
      try {
        const design = JSON.parse(edit.value);
        blocks(design.blocks, '');
        for (const section of page?.sections ?? []) {
          add(section.switch.path, section.label, [design.order.indexOf(section.id), design.hidden.includes(section.id), design.styles[section.id], design.names[section.id]]);
        }
      } catch { /* An older version can be without a layout. */ }
      continue;
    }
    add(edit.path, fields.find(field => field.path === edit.path)?.label || page?.sections.find(section => section.switch.path === edit.path)?.label || edit.path, edit.value);
  }
  return result;
}

/**
 * Draws two versions of the page beside each other and marks the parts that differ.
 *
 * @param props - The page and the two versions.
 * @returns The comparison, or why it cannot be shown.
 */
function Compare({ kind = 'page', pageKey, name, src, native, sharedPart, before, after, device, single }: Props & { single: boolean; before: number; after: number; device: CanvasDevice }) {
  const load = async (version: number, signal: AbortSignal): Promise<Snapshot> => {
    if (version === 0) return native ? [] : { sections: [] };
    const path = native ? `/pages/${encodeURIComponent(pageKey)}/versions` : versionsOf(kind, pageKey);
    return (await http.get<{ content: Snapshot }>(`${path}/${version}`, { signal })).content;
  };
  const source = native ? 'native' : kind;
  const old = useQuery({ queryKey: ['builder-revision', source, pageKey, before], staleTime: 30000, queryFn: ({ signal }) => load(before, signal) });
  const now = useQuery({ queryKey: ['builder-revision', source, pageKey, after], staleTime: 30000, queryFn: ({ signal }) => load(after, signal) });
  const changed = useMemo(() => {
    if (!old.data || !now.data) return undefined;
    const was = partsOf(old.data, native);
    const is = partsOf(now.data, native);
    const ids = [...new Set([...was.keys(), ...is.keys()])].filter(id => was.get(id)?.value !== is.get(id)?.value);
    return {
      labels: ids.map(id => {
        const previous = was.get(id);
        const next = is.get(id);
        if (native && !id.startsWith('design/') && !previous) return 'Changed ' + next?.label;
        if (native && !id.startsWith('design/') && !next) return 'Reset ' + previous?.label;
        if (!previous) return 'Added ' + next?.label;
        if (!next) return 'Removed ' + previous.label;
        return previous.label === next.label ? 'Changed ' + next.label : previous.label + ' → ' + next.label;
      }),
      before: { side: 'before', ids } as Marks,
      after: { side: 'after', ids } as Marks,
    };
  }, [old.data, now.data, native]);
  if (old.error || now.error) return <ErrorState compact error={old.error ?? now.error} onRetry={() => { void old.refetch(); void now.refetch(); }} />;
  if (!changed || !old.data || !now.data) return <div role="status" aria-label={single ? 'Loading version' : 'Loading both versions'}><SectionSkeleton /></div>;
  const frame = (data: Snapshot, marks: Marks) => {
    if (native && Array.isArray(data)) {
      const values = historicValues(native, data);
      return src ? <LiveScreenCanvas src={src} device={device} page={native} values={values} history={marks} onText={unchanged} onSelect={unchanged} />
        : <PageCanvas page={native} values={values} device={device} pictureUrl={picture => pictureSrc(native.picture_base, picture)} />;
    }
    if (!Array.isArray(data)) {
      if (!data.sections.length && !sharedPart) return <p>This version has no sections.</p>;
      return <VisualCanvas src={src ?? ''} device={device} content={data} selected="" preview history={marks} pageKey={pageKey} pageName={name} sharedPart={sharedPart}
        onSelect={unchanged} onInsert={unchanged} onText={unchanged} />;
    }
    return <p>Connect the visitor app to see this version.</p>;
  };
  if (single) return <div data-builder-canvas="" className={styles.frame}>{frame(now.data, changed.after)}</div>;
  return <>
    <p role="status">{changed.labels.length ? `${changed.labels.length} changed ${changed.labels.length === 1 ? 'part' : 'parts'}${src ? ', marked on the page' : ''}` : 'These versions are the same.'}</p>
    {changed.labels.length > 0 && <details open><summary>List of changed parts</summary><ul className={styles.changes}>
      {changed.labels.map((label, index) => <li key={index}>{label}</li>)}
    </ul></details>}
    <div className={styles.pair}>
      <section data-side="before"><h3>Before: {versionName(before)}</h3><div data-builder-canvas="" className={styles.frame}>{frame(old.data, changed.before)}</div></section>
      <section data-side="after"><h3>After: {versionName(after)}</h3><div data-builder-canvas="" className={styles.frame}>{frame(now.data, changed.after)}</div></section>
    </div>
  </>;
}

/**
 * Chooses two versions and compares them in a window of their own.
 *
 * @param props - The page and the name to show.
 * @returns The button that opens the comparison, and the window while it is open.
 */
export function RevisionHistory({ kind = 'page', pageKey, focusVersion = null, initialPage = 1, onDismiss, ...view }: Props) {
  const [open, setOpen] = useState(focusVersion !== null);
  const [single, setSingle] = useState(focusVersion !== null);
  const [page, setPage] = useState(initialPage);
  const [pair, setPair] = useState<[number, number] | null>(null);
  const [device, setDevice] = useState<CanvasDevice>('phone');
  const history = useQuery({
    queryKey: ['builder-history', kind, pageKey, page], enabled: open && !single && !view.native, staleTime: 30000,
    queryFn: ({ signal }) => http.get<{ rows: { version: number; state: string }[]; total: number }>(versionsOf(kind, pageKey), { params: { page, per_page: 25 }, signal }),
  });
  const rows = view.native?.history ?? history.data?.rows ?? [];
  const total = view.native ? rows.length : history.data?.total ?? 0;
  const chosen = focusVersion || rows[0]?.version || 0;
  const earlier = rows.find(row => row.version < chosen && (row.state === 'published' || row.state === 'archived'));
  const [before, after] = pair ?? [focusVersion === 0 ? 0 : earlier?.version ?? 0, chosen];
  const choices = [...new Set([0, ...rows.map(row => row.version), before, after])].sort((a, b) => b - a);
  const choice = (label: string, value: number, choose: (version: number) => void) => <label>{label}
    <select value={value} onChange={event => choose(Number(event.target.value))}>
      {choices.map(version => <option key={version} value={version}>{versionName(version)}</option>)}
    </select>
  </label>;
  return <>
    <Button icon={<GitCompareArrows size={16} aria-hidden="true" />} aria-haspopup="dialog" onClick={() => setOpen(true)}>Compare versions</Button>
    <Modal open={open} size="xl" title={single ? focusVersion ? 'Preview version ' + focusVersion : 'Preview the original page' : 'Compare versions'}
      onClose={() => { setOpen(false); onDismiss?.(); }}>
      {single ? <>
        <div className={styles.choices}>
          <StudioDevices device={device} choose={setDevice} />
          <Button onClick={() => setSingle(false)}>{focusVersion ? 'Show changes' : 'Compare versions'}</Button>
        </div>
        <Compare kind={kind} pageKey={pageKey} {...view} before={focusVersion ?? after} after={focusVersion ?? after} device={device} single />
      </> : !view.native && history.error ? <ErrorState compact error={history.error} onRetry={() => void history.refetch()} />
        : !history.data && !view.native ? <div role="status" aria-label="Loading versions"><SectionSkeleton /></div>
        : !rows.length ? <p>No saved versions yet.</p>
        : <>
          <div className={`${styles.choices} ${fields.fields}`}>
            {choice('Before', before, version => setPair([version, after]))}
            {choice('After', after, version => setPair([before, version]))}
            <StudioDevices device={device} choose={setDevice} />
            {!view.native && total > 25 && <div className={styles.pager}>
              <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer versions</Button>
              <Button size="sm" disabled={page * 25 >= total} onClick={() => setPage(page + 1)}>Older versions</Button>
            </div>}
          </div>
          <Compare kind={kind} pageKey={pageKey} {...view} before={before} after={after} device={device} single={false} />
        </>}
    </Modal>
  </>;
}
