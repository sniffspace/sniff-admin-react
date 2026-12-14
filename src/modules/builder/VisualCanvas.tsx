import type { CellChange } from './tableCells';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { builderApi } from './api';
import type { BuilderContent } from './layers';
import styles from './Builder.module.css';

const deviceWidths = { desktop: 1280, tablet: 768, phone: 390 } as const;
export type CanvasDevice = keyof typeof deviceWidths;
type Props = {
  src: string; device: CanvasDevice; content: BuilderContent; selected: string;
  previewSignedIn?: boolean;
  pageKey: string; pageName: string; sharedPart?: 'header'|'footer'; onText: (id: string, value: string) => void;
  onCell?:(edit:CellChange)=>void;
  history?:{side:'before'|'after';ids:string[]};reveal?:string;onCanvasInsert?:(mode:string)=>void;onAction?:(id:string,action:string,x:number,y:number)=>void;
  preview: boolean; onSelect: (id: string) => void; onInsert: (id: string) => void;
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
export function VisualCanvas({ src, device, content, selected, preview, onSelect, onInsert, pageKey, pageName, sharedPart, previewSignedIn, onText, onCell,onCanvasInsert,onAction,reveal,history }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [ready, setReady] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const origin = visitorOrigin(src);
  const savedKeys = [...new Set(content.sections.filter(n=>n.type==='saved_section').map(n=>n.props?.key).filter((key): key is string => typeof key==='string' && /^[a-z0-9_-]{1,100}$/.test(key)))].slice(0,50).sort().join(',');
  const references = useQuery({queryKey:['builder-canvas-parts',pageKey,savedKeys],queryFn:({signal})=>builderApi.parts(pageKey,savedKeys,signal),enabled:Boolean(origin),staleTime:30000});
  const width = deviceWidths[device];
  const scale = room ? Math.min(1, room / width) : 1;
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const resize = () => setRoom(el.clientWidth);
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);
  useEffect(() => {
    if (!origin) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'sniff:builder-ready') setReady((version) => version + 1);
      if(!preview && event.data?.type==='sniff:canvas-insert'){onCanvasInsert?.(event.data.mode);return;}
      if (preview || typeof event.data?.id !== 'string') return;
      if(event.data.type==='sniff:table-cell'){onCell?.(event.data);return;}
      if(event.data.type==='sniff:builder-action'){const r=frame.current!.getBoundingClientRect();onAction?.(event.data.id,event.data.action,r.left+Number(event.data.x||0)*scale,r.top+Number(event.data.y||0)*scale);return;}
      if (event.data.type === 'sniff:builder-text' && typeof event.data.value === 'string') onText(event.data.id,event.data.value);
      if (event.data.type === 'sniff:builder-select') onSelect(event.data.id);
      if (event.data.type === 'sniff:builder-add') onInsert(event.data.id);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [origin, onSelect, onInsert, onText, preview,onCell,onCanvasInsert,onAction,scale]);
  useEffect(() => {
    if (!ready || !origin) return;
    frame.current?.contentWindow?.postMessage({ type: 'sniff:builder-document', sections: content.sections, selected, preview, device, name:pageName, parts:references.data, sharedPart, navigation:content.navigation, notice:content.notice, brand:content.brand, social:content.social, phoneMenus:content.phone_menus, previewSignedIn, history }, origin);
  }, [origin, ready, content.sections, selected, preview, device, pageName, references.data, sharedPart, content.navigation, content.notice, content.brand, content.social, content.phone_menus, previewSignedIn, history]);
  useEffect(() => {
    if (ready || !origin) return;
    const timer = window.setTimeout(() => setTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, [ready, origin, attempt]);
  useEffect(()=>{if(!reveal||!ready)return;const timer=setTimeout(()=>frame.current?.contentWindow?.postMessage({type:'sniff:reveal-layer',id:reveal},origin),160);return()=>clearTimeout(timer);},[origin,ready,reveal]);
  return <div className={styles.canvasRoom} ref={holder}>
    {references.error && <p role="alert">Shared page content could not be loaded. <button type="button" onClick={()=>void references.refetch()}>Try again</button></p>}
    {!origin ? <p role="status">Set the visitor app address to open the page canvas.</p> : <>
      {!ready && <div role="status" className={styles.canvasStatus}>{timedOut ? <>The visitor app has not connected. <button type="button" onClick={() => { setTimedOut(false); setAttempt(attempt + 1); }}>Try again</button></> : 'Opening page canvas…'}</div>}
      <div className={styles.frameWindow} style={{ width: width * scale }}>
        <iframe key={attempt} ref={frame} width={width} height={Math.ceil(640 / scale)} title="Page canvas" src={src}
          referrerPolicy="origin" style={{ transform: `scale(${scale})` }}
          onLoad={() => frame.current?.contentWindow?.postMessage({ type: 'sniff:builder-hello' }, origin)} />
      </div>
    </>}
  </div>;
}
