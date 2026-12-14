import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft, X} from 'lucide-react';
import styles from './DesignTools.module.css';

interface Props {open:boolean;title:string;children:ReactNode;onClose:()=>void;busy?:boolean;size?:'sm'|'md'|'lg';backLabel?:string}

/** Opens an editor over the canvas while keeping Layers, the toolbar and the draft available. */
export function EditorPopover({open,title,children,onClose,busy=false,size='md',backLabel='Back to Layers'}:Props){
  const heading=useId();const panel=useRef<HTMLDivElement>(null);
  const [position,setPosition]=useState<{left:number;width:number;top:number}|null>(null);
  const close=useRef(onClose);close.current=onClose;
  useLayoutEffect(()=>{
    if(!open)return;
    const canvas=document.querySelector<HTMLElement>('[data-builder-canvas]');
    const measure=()=>{const rect=canvas?.getBoundingClientRect();const mobile=window.innerWidth<=760;
      const left=mobile?8:Math.max(12,Math.min(rect?.left??12,window.innerWidth-330)+10);
      const available=Math.max(0,window.innerWidth-left-12);
      const width=Math.min(available,size==='lg'?720:410);
      setPosition({left,width,top:Math.max(8,Math.min(rect?.top??78,window.innerHeight-240))+8});
    };
    measure();const observer=canvas && typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;observer?.observe(canvas!);
    window.addEventListener('resize',measure);window.addEventListener('scroll',measure,true);
    return()=>{observer?.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('scroll',measure,true);};
  },[open,size]);
  useEffect(()=>{if(!open)return;const previous=document.activeElement;panel.current?.focus({preventScroll:true});
    return()=>{if(previous instanceof HTMLElement && previous.isConnected && (!document.activeElement||document.activeElement===document.body))previous.focus({preventScroll:true});};},[open]);
  useEffect(()=>{if(!open)return;const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy){e.preventDefault();close.current();}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[open,busy]);
  if(!open)return null;
  return createPortal(<div ref={panel} className={styles.editPopup} role="dialog" tabIndex={-1} aria-labelledby={heading} style={position??undefined}>
    <header><button type="button" disabled={busy} onClick={onClose} className={styles.popBack}><ArrowLeft size={16} aria-hidden="true"/>{backLabel}</button><button type="button" disabled={busy} onClick={onClose} aria-label="Close editor"><X size={17} aria-hidden="true"/></button></header>
    <h2 id={heading}>{title}</h2><div className={styles.popBody}>{children}</div></div>,document.body);
}
