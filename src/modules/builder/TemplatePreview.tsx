import { BuilderLoading } from './BuilderLoading';
import { useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Image as Photo, LayoutTemplate } from 'lucide-react';
import { recoverArticleSections } from './articleTemplate';
import { templateVersion } from './templateVersion';
import { wordsOf } from '../app-pages/listOps';
import { PictureBase } from './BuilderPictureField';
import type { Layer } from './layers';
import css from './TemplatePreview.module.css';

export type Choice = { name: string; key: string } & ({ sections: Layer[] } | { version: number });

/**
 * Loads only pictures belonging to the configured library.
 * @param props - A saved picture reference and the admin's media base.
 * @returns A decorative thumbnail with a placeholder if unavailable.
 */
function Picture({ src, base }: { src: unknown; base: string | null }) {
  const [failed, setFailed] = useState('');
  let url = '';
  if (base && typeof src === 'string' && src && !src.includes('..')) {
    if (src.startsWith(base)) url = src;
    else if (!/[:\\]/.test(src)) url = base + src.split('/').map(encodeURIComponent).join('/');
  }
  return <span className={css.picture} aria-hidden="true">
    {url && url !== failed
      ? <img alt="" src={url} referrerPolicy="no-referrer" onError={() => setFailed(url)} />
      : <Photo size={18} />}
  </span>;
}

/**
 * Draws a non-interactive sample without mounting links, scripts or another visitor frame.
 * @param props - The block, current depth, position in the section and media base.
 * @returns A bounded sample of the content and column order.
 */
export function Sample({ node, depth, index, base }: { node: Layer; depth: number; index: number; base: string | null }) {
  if (!node || depth > 6 || node.advanced?.hidden === true) return null;
  const { props = {}, type } = node;
  if (Array.isArray(node.blocks)) {
    const first = node.blocks[0];
    if (type === 'carousel' && first) return <div className={css.group}>
      <Sample node={first} depth={depth + 1} index={0} base={base} />
      <span className={css.position}>1 of {node.blocks.length}</span>
    </div>;
    if (type === 'tabs' && first) return <div className={css.group}>
      <div className={css.labels}>{Array.isArray(props.labels) && props.labels.slice(0, 4).map((label, i) =>
        <span key={i}>{String(label).slice(0, 60)}</span>)}</div>
      <Sample node={first} depth={depth + 1} index={0} base={base} />
    </div>;
    const multicolumn = type === 'columns' || type === 'grid';
    const columns = multicolumn ? Math.min(3, Math.max(1, Number(props.columns ?? props.count) || 2)) : 1;
    const right = props.image_position === 'right' || (props.image_position === 'auto' && index % 2 === 1);
    const content = <div className={css.group} data-kind={type} data-right={right}
      style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))' }}>
      {node.blocks.slice(0, 6).map((child, i) =>
        <Sample key={child?.id ?? i} node={child} depth={depth + 1} index={i} base={base} />)}
    </div>;
    return props.background_picture ? <div className={css.cover}>
      <Picture src={props.background_picture} base={base} />{content}
    </div> : content;
  }
  const text = String(props.text ?? props.title ?? props.label ?? props.quote ?? '').slice(0, 180);
  const items = Array.isArray(props.items) ? props.items.slice(0, 3) : [];
  switch (type) {
    case 'heading': return <strong>{text}</strong>;
    case 'rich_text': return <span>{wordsOf(String(props.html ?? '').slice(0, 2500)).slice(0, 220)}</span>;
    case 'video': return <div>
      {props.poster ? <Picture src={props.poster} base={base} /> : null}
      <span className={css.action}>{text ? 'Play ' + text : 'Video'}</span>
    </div>;
    case 'picture': return <Picture src={props.src} base={base} />;
    case 'button': case 'link': return <span className={css.action}>{text}</span>;
    case 'spacer': case 'divider': return <div className={css.divider} />;
    case 'list': {
      const List = props.ordered ? 'ol' : 'ul';
      return <List>{items.map((item, i) => <li key={i}>{String(item?.text ?? '').slice(0, 90)}</li>)}</List>;
    }
    case 'quote': return <figure className={css.quote}>
      <blockquote>{text}</blockquote>
      <figcaption>{[props.name, props.role].filter(Boolean).map(String).join(' · ')}</figcaption>
    </figure>;
    case 'table': {
      const rows = Array.isArray(props.rows) ? props.rows.slice(0, 4) : [];
      if (!rows.length) return <span>Table</span>;
      return <table aria-label="Table preview" className={css.table}><tbody>
        {rows.map((row, i) => {
          const header = Boolean(props.header && !i);
          const cells: unknown[] = Array.isArray(row?.cells) ? row.cells.slice(0, 4) : [];
          return <tr key={i}>{cells.map((cell, j) => header
            ? <th key={j} scope="col">{String(cell ?? '').slice(0, 40)}</th>
            : <td key={j}>{String(cell ?? '').slice(0, 40)}</td>)}</tr>;
        })}
      </tbody></table>;
    }
    case 'home_feed': {
      const source = String(props.source ?? 'homepage section');
      const tabs = source === 'FAQs' || source === 'Testimonials';
      return <>
        <span className={css.feed}>Live {source}</span>
        {props.show_title !== false && text && <strong>{text}</strong>}
        {source === 'Testimonials' && props.show_subtitle !== false && <span>{String(props.subtitle ?? '')}</span>}
        {tabs && <span>{String(props.guest_label || 'Guest')} · {String(props.host_label || 'Host')}</span>}
        {source === 'FAQs'
          ? <div className={css.questions} aria-hidden="true"><i /><i /><i /></div>
          : <div className={css.cards} aria-hidden="true">
            {[0, 1, 2].map(i => <div key={i}>{source === 'Statistics' ? <strong>—</strong>
              : source === 'Testimonials' ? <strong>“ ”</strong> : <Picture src={null} base={base} />}<i /></div>)}
          </div>}
        {source === 'Latest spaces' && props.show_cta !== false && Boolean(props.cta_label) && <span className={css.action}>{String(props.cta_label)}</span>}
      </>;
    }
    case 'news_list': case 'gallery':
      return <>
        {type === 'news_list' && <span className={css.feed}>Live Blog articles</span>}
        {type === 'news_list' && props.show_title !== false && <strong>{text || 'Latest articles'}</strong>}
        <div className={css.cards}>
          {(type === 'gallery' ? items : [null, null, null]).map((item, i) =>
            <div key={i}><Picture src={item?.src} base={base} />{type === 'news_list' && <i />}</div>)}
        </div>
        {props.show_cta !== false && Boolean(props.cta_label) && <span className={css.action}>{String(props.cta_label)}</span>}
      </>;
    default: return <span>{text || type.replaceAll('_', ' ')}</span>;
  }
}

/**
 * Shows the latest hovered or focused tile, debouncing saved reads during pointer travel.
 * @param props - The selected tile, if any.
 * @returns A stationary panel that does not move the tiles or change the draft.
 */
export function TemplatePreview({ choice }: { choice: Choice | null }) {
  const base = useContext(PictureBase);
  const [settled, setSettled] = useState<Choice | null>(null);
  const saved = choice && 'version' in choice ? choice : null;
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSettled(saved), 180);
    return () => window.clearTimeout(timer);
  }, [saved]);
  const enabled = Boolean(saved && saved === settled);
  const version = useQuery({ ...templateVersion(saved?.key ?? '', saved?.version ?? 0), enabled });
  const sections = choice && 'sections' in choice ? choice.sections : version.data?.content?.sections;
  return <section className={css.preview} aria-label="Template preview">
    <div className={css.caption}><LayoutTemplate size={16} aria-hidden="true" />{choice?.name ?? 'Template preview'}</div>
    {!choice ? <p><span className={css.pointerHint}>Hover or use Tab for a quick look. </span>Select a template to preview it on the page.</p>
      : saved && (!enabled || version.isLoading) ? <BuilderLoading label="Loading preview…" />
      : saved && version.isError ? <p>Preview unavailable. Select the template to try again.</p>
      : !Array.isArray(sections) || sections.length === 0 ? <p>This template has no visible sections.</p>
      : <div className={css.paper}>
        {recoverArticleSections(sections.slice(0, 3)).map((node, i) => <Sample key={node?.id ?? i} node={node} depth={0} index={i} base={base} />)}
      </div>}
  </section>;
}
