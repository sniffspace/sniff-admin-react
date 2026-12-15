import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MoreHorizontal, Plus, LayoutTemplate, FileUp, Bookmark} from 'lucide-react';
import {Button} from '@/components/ui';
import type {LibraryMode} from './DesignLibrary';
import styles from './DesignTools.module.css';

export type LayerAction={name:string;run:()=>void;danger?:boolean;disabled?:boolean};
export type MenuPoint={x:number;y:number;id:string};

/** Opens the same block and template tools in each editor. */
export function DesignButtons({open,disabled=false,compact=false}:{open:(mode:LibraryMode)=>void;disabled?:boolean;compact?:boolean}){
  return <div className={styles.designButtons} data-compact={compact} role="group" aria-label="Design library">
    {([['blocks','Add block',Plus],['templates','Templates',LayoutTemplate],['import','Import',FileUp],['save','Save template',Bookmark]] as const).map(([mode,label,Icon])=>
      <Button size="sm" key={mode} variant={mode==='blocks'?'primary':'secondary'} disabled={disabled} icon={<Icon size={15} aria-hidden="true"/>} onClick={()=>open(mode)}>{label}</Button>)}
  </div>;
}

/** Gives mouse, touch and keyboard users the same layer actions. */
export function MoreActions({name,open}:{name:string;open:(x:number,y:number)=>void}){
  return <button type="button" aria-haspopup="menu" title={'Actions for '+name} aria-label={'Actions for '+name} className={styles.more} onClick={event=>{const r=event.currentTarget.getBoundingClientRect();open(r.left,r.bottom);}}><MoreHorizontal size={16} aria-hidden="true"/></button>;
}

/** Positions a keyboard-operable context menu inside the visible viewport. */
export function LayerActions({point,actions,close}:{point:MenuPoint;actions:LayerAction[];close:()=>void}){
  const ref=useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [pos,setPos]=useState({x:point.x,y:point.y});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const current = document.activeElement;
    if (current instanceof HTMLElement && !el.contains(current)) trigger.current = current;
    const edge = 8;
    setPos({
      x: Math.max(edge, Math.min(point.x, window.innerWidth - el.offsetWidth - edge)),
      y: Math.max(edge, Math.min(point.y, window.innerHeight - el.offsetHeight - edge)),
    });
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [point]);
  useEffect(() => {
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return;
      close();
    };
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [close]);
  /**
   * Gives keyboard focus back to the control that opened this menu.
   *
   * @returns Nothing.
   */
  function finish() {
    if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
    close();
  }
  return createPortal(<div ref={ref} className={styles.actionsMenu} role="menu" tabIndex={-1} aria-label="Layer actions" style={{left:pos.x,top:pos.y}} onKeyDown={e=>{
    if(e.key==='Escape'||e.key==='Tab'){
      if (e.key === 'Escape') e.preventDefault();
      e.stopPropagation();
      finish();
      return;
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();const buttons=Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);if(!buttons.length)return;
    const current=buttons.indexOf(document.activeElement as HTMLButtonElement);const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[index]?.focus();
  }}>{actions.map(action=><button type="button" role="menuitem" key={action.name} disabled={action.disabled} data-danger={action.danger} onClick={()=>{finish();action.run();}}>{action.name}</button>)}</div>,document.body);
}
