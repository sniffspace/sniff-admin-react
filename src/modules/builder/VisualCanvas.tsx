import type { CellChange } from './tableCells';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { builderApi } from './api';
import frameStyles from '../app-pages/AppFrame.module.css';
import { useCanvasFrame } from './useCanvasFrame';
import type { BuilderContent } from './layers';
import styles from './Builder.module.css';
import { ContentBlock } from './ContentBlock';
import { SiteContentSummary } from './SiteContentSummary';

const deviceWidths = { desktop: 1280, tablet: 768, phone: 390 } as const;
export type CanvasDevice = keyof typeof deviceWidths;
type Props = {
  src: string; device: CanvasDevice; content: BuilderContent; selected: string;
  previewSignedIn?: boolean;
  pageKey: string; pageName: string; sharedPart?: 'header'|'footer'; onText: (id: string, value: string) => void;
  onCell?:(edit:CellChange)=>void;
  history?:{side:'before'|'after';ids:string[]};reveal?:string;onCanvasInsert?:(mode:string)=>void;onAction?:(id:string,action:string,x:number,y:number)=>void;
  onLayerFocus?: (id:string)=>void;
  onKey?: (key: string, shift: boolean, id?: string) => void;
  preview: boolean; onSelect: (id: string, childId?: string) => void; onInsert: (id: string) => void;
};

/**
 * Reads the exact HTTP origin of the configured visitor frame.
 *
 * @param address - The visitor URL supplied by the admin API.
 * @returns Its origin, or an empty string when the address is unavailable.
 */
function visitorOrigin(address: string) {
  try {
    const url = new URL(address);
    return ['https:', 'http:'].includes(url.protocol) ? url.origin : '';
  } catch {
    return '';
  }
}

/**
 * Displays the visitor renderer and synchronises the open draft with its own frame.
 *
 * @param props - Configured visitor URL, draft content, viewport and selection.
 * @returns The scaled visitor page and its connection status.
 */
export function VisualCanvas({ src, device, content, selected, preview, onSelect, onInsert, pageKey, pageName, sharedPart, previewSignedIn, onText, onCell,onCanvasInsert,onAction,onLayerFocus,onKey,reveal,history }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const origin = visitorOrigin(src);
  const savedKeys = [...new Set(content.sections.filter(n=>n.type==='saved_section').map(n=>n.props?.key).filter((key): key is string => typeof key==='string' && /^[a-z0-9_-]{1,100}$/.test(key)))].slice(0,50).sort().join(',');
  const references = useQuery({queryKey:['builder-canvas-parts',pageKey,savedKeys],queryFn:({signal})=>builderApi.parts(pageKey,savedKeys,signal),enabled:Boolean(origin),staleTime:savedKeys ? 0 : 30000});
  const width = deviceWidths[device];
  const { holder, scale, frameWidth, frameHeight } = useCanvasFrame(width, 640, true, 0, device === 'desktop');
  useEffect(() => {
    if (!origin) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'sniff:builder-ready') setReady((version) => version + 1);
      if (!preview && event.data?.type === 'sniff:builder-focus' && typeof event.data.id === 'string') {
        onLayerFocus?.(event.data.id);
        return;
      }
      if(!preview && event.data?.type==='sniff:canvas-insert'){onCanvasInsert?.(event.data.mode);return;}
      if (!preview && event.data?.type === 'sniff:builder-key' && typeof event.data.key === 'string') {
        if (typeof event.data.id === 'string') onKey?.(event.data.key, event.data.shift === true, event.data.id);
        else onKey?.(event.data.key, event.data.shift === true);
        return;
      }
      if (preview || typeof event.data?.id !== 'string') return;
      if(event.data.type==='sniff:table-cell'){onCell?.(event.data);return;}
      if(event.data.type==='sniff:builder-action'){const r=frame.current!.getBoundingClientRect();onAction?.(event.data.id,event.data.action,r.left+Number(event.data.x||0)*scale,r.top+Number(event.data.y||0)*scale);return;}
      if (event.data.type === 'sniff:builder-text' && typeof event.data.value === 'string') onText(event.data.id,event.data.value);
      if (event.data.type === 'sniff:builder-select') {
        if (typeof event.data.childId === 'string') onSelect(event.data.id, event.data.childId);
        else onSelect(event.data.id);
      }
      if (event.data.type === 'sniff:builder-add') onInsert(event.data.id);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [origin, onSelect, onInsert, onText, preview,onCell,onCanvasInsert,onAction,onLayerFocus,onKey,scale]);
  useEffect(() => {
    if (!ready || !origin) return;
    frame.current?.contentWindow?.postMessage({ type: 'sniff:builder-document', sections: content.sections, selected, preview, device, name:pageName, parts:references.data, sharedPart, navigation:content.navigation, notice:content.notice, brand:content.brand, social:content.social, footerSettings:content.footer_settings, phoneMenus:content.phone_menus, previewSignedIn, history }, origin);
  }, [origin, ready, content.sections, selected, preview, device, pageName, references.data, sharedPart, content.navigation, content.notice, content.brand, content.social, content.footer_settings, content.phone_menus, previewSignedIn, history]);
  useEffect(() => {
    if (ready || !origin) return;
    const timer = window.setTimeout(() => setTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, [ready, origin, attempt]);
  useEffect(()=>{if(!reveal||!ready)return;const timer=setTimeout(()=>frame.current?.contentWindow?.postMessage({type:'sniff:reveal-layer',id:reveal},origin),160);return()=>clearTimeout(timer);},[origin,ready,reveal]);
  const offline = <div className={styles.canvasStatus}>
    <p role="status">Content preview · Connect the visitor app to see the live layout.</p>
    {sharedPart && <SiteContentSummary part={sharedPart} document={content} member={previewSignedIn} phone={device === 'phone'}
      edit={preview || history ? undefined : target => onSelect('@site:' + target)} />}
    {content.sections.map((block, index) => <ContentBlock key={block.id} block={block} index={index} selected={selected}
      menu={preview || history ? undefined : (id, x, y) => onAction?.(id, 'menu', x, y)}
      select={preview || history ? undefined : onSelect} insert={preview || history ? undefined : onInsert} />)}
  </div>;
  return <div className={styles.canvasRoom} ref={holder}>
    {references.error && <p role="alert">Shared page content could not be loaded. <button type="button" onClick={()=>void references.refetch()}>Try again</button></p>}
    {!origin ? offline : <>
      {!ready && timedOut && <div role="status" className={styles.canvasStatus}>The visitor app has not connected. <button type="button" onClick={() => { setTimedOut(false); setAttempt(attempt + 1); }}>Try again</button></div>}
      {!ready && timedOut && offline}
      <div hidden={!ready && timedOut} className={styles.frameWindow} data-frame="" style={{ width: frameWidth * scale, height: Math.floor(frameHeight * scale) }}>
        <iframe inert={!ready || undefined} key={attempt} ref={frame} width={frameWidth} height={frameHeight} title="Page canvas" src={src}
          referrerPolicy="origin" style={{ transform: `scale(${scale})` }}
          onLoad={() => frame.current?.contentWindow?.postMessage({ type: 'sniff:builder-hello' }, origin)} />
        {!ready && !timedOut && <div role="status" className={frameStyles.loading} aria-label="Opening page canvas">
          <span /><span /><span />
        </div>}
      </div>
    </>}
  </div>;
}
