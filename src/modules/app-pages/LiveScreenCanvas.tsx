import type { HomeCardSelection } from './nativeDesign';
import type { CellChange } from '../builder/tableCells';
import { CardOrder } from './cardOrder';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLinkedLayout } from './linkedLayout';
import { DESIGN_PATH } from './nativeDesign';
import { Button } from '@/components/ui';
import { AppFrame } from './AppFrame';
import studio from '../builder/Studio.module.css';
import type { AppPage } from './api';
import { withoutIds } from './listOps';
import { currentOf, isChanged, type Device, type Value, type Values } from './pageParts';
import { liveChange, liveTargets, type LiveTarget } from './liveTargets';

type Props = {
  src: string;
  fallback?: React.ReactNode;
  page: AppPage;
  device: Device;
  values: Values;
  onSelect: (path: string) => void;
  onText: (path: string, value: Value) => void;
  history?:{side:'before'|'after';ids:string[]};reveal?:string;
  onCell?:(edit:CellChange)=>void;
  onHomeCard?:(card:HomeCardSelection)=>void;
  onBrochure?: (id: number) => void;
  onInsert?:(mode:string)=>void;
  onLayerFocus?: (id:string)=>void;
  onKey?: (key:string,shift:boolean,id?:string)=>void;
  onAction?:(path:string,action:string,x:number,y:number)=>void;
  onInspect?: (path:string,childId?:string)=>void;
  onPicture?: (target: LiveTarget, file: File) => void;
};

/** Displays a real visitor route and sends its unsaved field changes to that frame only. */
export function LiveScreenCanvas({ fallback, src, page, device, values, onSelect, onText, onPicture, onInspect, onCell,onHomeCard,onBrochure,onInsert,onAction,onLayerFocus,onKey, reveal,history }: Props) {
  const move = useContext(CardOrder);
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(0);
  const origin = new URL(src).origin;
  const original = useMemo(() => currentOf(page), [page]);
  const linked = useLinkedLayout(page.key, values[DESIGN_PATH]);
  const payload = useMemo(() => {
    const targets = liveTargets(page, values);
    const fields = Object.entries(values)
      .filter(([path, value]) => (path === DESIGN_PATH && linked) || isChanged(value, original[path]))
      .map(([path, value]) => ({ path, value: path === DESIGN_PATH && linked ? linked.value : Array.isArray(value) ? withoutIds(value) : value }));
    return { type: 'sniff:screen-fields', key: page.key, fields, targets,history };
  }, [original, page, values,history,linked]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      if (event.data?.type === 'sniff:screen-ready') {
        setReady((n) => n + 1);
        return;
      }
      if(history)return;
      if (event.data?.type === 'sniff:builder-focus' && typeof event.data.id === 'string') {
        onLayerFocus?.(event.data.id);
        return;
      }
      if (event.data?.type === 'sniff:move-entry') {
        const {from, to, side, path} = event.data;
        if (typeof path === 'string' && typeof from === 'string' && typeof to === 'string' &&
            (side === 'before' || side === 'after') && payload.targets.some(t => t.field === path && t.entryId === from && t.movable)) {
          move?.({path,from,to,side});
        }
        return;
      }
      if (event.data?.type === 'sniff:builder-key' && typeof event.data.key === 'string') {
        if (typeof event.data.id === 'string') onKey?.(event.data.key, event.data.shift === true, event.data.id);
        else onKey?.(event.data.key, event.data.shift === true);
        return;
      }
      if (page.key === 'brochure' && event.data?.type === 'sniff:add-brochure') {
        onBrochure?.(0);
        return;
      }
      if (page.key === 'brochure' && event.data?.type === 'sniff:edit-brochure') {
        if (Number.isSafeInteger(event.data.id) && event.data.id > 0) onBrochure?.(event.data.id);
        return;
      }
      if(event.data?.type==='sniff:table-cell' && typeof event.data.id==='string'){onCell?.(event.data);return;}
      const card=event.data?.card;
      if(event.data?.type==='sniff:home-card' && page.key==='home' && typeof card?.name==='string' && typeof card.image === 'string' && /^(locations_section|activity_section|stats_section)\.[a-z0-9_-]{1,120}$/.test(card.key)){onHomeCard?.(card);return;}
      if(event.data?.type==='sniff:screen-action' && typeof event.data.path==='string'){
        if (event.data.entryId && !payload.targets.some(item => item.path === event.data.path && item.entryId === event.data.entryId)) return;
        const bounds=frame.current!.getBoundingClientRect();const scale=bounds.width/(frame.current!.offsetWidth||1);
        onAction?.(event.data.path,event.data.action,bounds.left+Number(event.data.x||0)*scale,bounds.top+Number(event.data.y||0)*scale);return;
      }
      if(event.data?.type==='sniff:builder-add' && typeof event.data.id==='string'){onInsert?.('block:'+event.data.id);return;}
      if(event.data?.type==='sniff:canvas-insert'){onInsert?.(event.data.mode);return;}
      if (event.data?.type === 'sniff:screen-inspect' && typeof event.data.path === 'string') {
        const match = payload.targets.find(item => item.path === event.data.path);
        if (!event.data.entryId || event.data.entryId === match?.entryId) {
          if (typeof event.data.childId === 'string') onInspect?.(event.data.path, event.data.childId);
          else onInspect?.(event.data.path);
        }
        return;
      }
      const target = payload.targets.find((t) => t.path === event.data?.path);
      if (!target || (event.data.entryId && event.data.entryId !== target.entryId)) return;
      if (event.data.type === 'sniff:screen-picture' && target.kind === 'picture' && event.data.file instanceof File) onPicture?.(target,event.data.file);
      if (event.data.type === 'sniff:screen-select') onSelect(target.path);
      if (event.data.type === 'sniff:screen-text' && typeof event.data.value === 'string') {
        const updated = liveChange(values, target, event.data.value, event.data.format === 'html' ? 'html' : 'text');
        if (updated !== undefined) onText(target.field, updated);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [origin, onSelect, onText, onPicture, onInspect, onHomeCard,onBrochure,onCell,onInsert,onAction,onLayerFocus,onKey,move, page.key,payload.targets, values,history]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage(payload, origin);
  }, [origin, payload, ready]);
  useEffect(()=>{if(!ready||!reveal)return;const timer=setTimeout(()=>frame.current?.contentWindow?.postMessage({type:'sniff:reveal-layer',id:reveal},origin),160);return()=>clearTimeout(timer);},[reveal,origin,ready]);
  const [late, setLate] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  useEffect(() => {
    if (ready || useFallback) return;
    const timer = window.setTimeout(() => setLate(true), 10000);
    return () => window.clearTimeout(timer);
  }, [ready, useFallback]);
  if (useFallback && fallback) return <>
    <p className={studio.hint}><Button size="sm" onClick={() => { setLate(false); setUseFallback(false); }}>Reconnect live preview</Button></p>
    {fallback}
  </>;
  return (
    <>
      {linked?.missing && <p role="alert" className={studio.hint}>A linked section is unavailable. Check its publication in Saved sections before publishing this page.</p>}
      {late && !ready && (
        <p role="status" className={studio.hint}>
          The visitor app has not connected for live editing. Check its app address and allowed admin origin.
          {fallback && <Button size="sm" onClick={() => setUseFallback(true)}>Edit in content preview</Button>}
        </p>
      )}
      <AppFrame
        src={history?src+(src.includes('?')?'&':'?')+'builder_history=1':src}
        device={device}
        title={page.name + ' live editor'}
        frameRef={frame}
        liveEdit
        waiting={!ready && !late}
        onLoad={() => frame.current?.contentWindow?.postMessage({ type: 'sniff:screen-hello' }, origin)}
      />
    </>
  );
}
