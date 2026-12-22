import {Fragment,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {
  ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Blocks, Bookmark, ClipboardPaste, Copy, CopyPlus, Ellipsis, FolderInput,
  Paintbrush, PaintBucket, PaintRoller, Pencil, PencilLine, Plus, TextCursorInput, Trash2, type LucideIcon,
} from 'lucide-react';
import styles from './Layers.module.css';

export type LayerAction={name:string;run:()=>void;danger?:boolean;disabled?:boolean};
export type MenuPoint={x:number;y:number;id:string};

/** What an action looks like, and which of its neighbours it belongs with. */
const LOOKS: readonly [pattern: RegExp, icon: LucideIcon, group: string][] = [
  [/^Edit/, Pencil, 'edit'], [/^Appearance/, Paintbrush, 'edit'], [/^Rename/, TextCursorInput, 'edit'], [/^Duplicate/, CopyPlus, 'edit'],
  [/^Copy style/, PaintRoller, 'copy'], [/^Paste style/, PaintBucket, 'copy'], [/^Copy/, Copy, 'copy'], [/^Paste/, ClipboardPaste, 'copy'],
  [/^Add above/, ArrowUpToLine, 'add'], [/^Add below/, ArrowDownToLine, 'add'], [/^Add/, Plus, 'add'],
  [/^Move up/, ArrowUp, 'move'], [/^Move down/, ArrowDown, 'move'], [/^Move/, FolderInput, 'move'], [/^Convert/, Blocks, 'move'],
  [/^Save as/, Bookmark, 'save'], [/^(Delete|Remove)/, Trash2, 'delete'],
];
const lookOf = (name: string) => LOOKS.find(([pattern]) => pattern.test(name));
const GROUPS = ['edit', 'copy', 'add', 'move', 'save', 'delete'];
// An action this list does not know yet sits with the moves, never ahead of Edit.
const place = (action: LayerAction) => GROUPS.indexOf(lookOf(action.name)?.[2] ?? 'move');

/** Gives mouse, touch and keyboard users the same layer actions. */
export function MoreActions({name,open,expanded}:{name:string;open:(x:number,y:number)=>void;expanded:boolean}){
  return <button type="button" aria-haspopup="menu" aria-expanded={expanded} title={'Actions for '+name} aria-label={'Actions for '+name} className={styles.act} onClick={event=>{event.currentTarget.focus({preventScroll:true});const r=event.currentTarget.getBoundingClientRect();open(r.left,r.bottom);}}><Ellipsis size={17} aria-hidden="true"/></button>;
}

/**
 * Offers a section or block a name of its own, on the row it has in Layers.
 *
 * @param props - The part's present name, what a press opens, and whether the editor is busy.
 * @returns A rename button for the layer row.
 */
export function RenameAction({ name, open, disabled }: { name: string; open: () => void; disabled?: boolean }) {
  return <button type="button" aria-haspopup="dialog" title="Rename" aria-label={'Rename ' + name} className={styles.act + ' ' + styles.rename} disabled={disabled} onClick={open}><PencilLine size={15} aria-hidden="true" /></button>;
}

/** Positions a keyboard-operable context menu inside the visible viewport. */
export function LayerActions({point,actions,close}:{point:MenuPoint;actions:LayerAction[];close:()=>void}){
  const ref=useRef<HTMLDivElement>(null);
  // Actions that belong together stand together, whichever editor lists them.
  const ordered = actions.toSorted((a, b) => place(a) - place(b));
  const trigger = useRef<HTMLElement | null>(null);
  const triggerRect = useRef<DOMRect | null>(null);
  const [pos,setPos]=useState({x:point.x,y:point.y});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const current = document.activeElement;
    if (current instanceof HTMLElement && !el.contains(current)) trigger.current = current;
    triggerRect.current = trigger.current?.getBoundingClientRect() ?? null;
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
      if (event.type === 'scroll' && event.target instanceof Element && trigger.current) {
        if (!event.target.contains(trigger.current)) return;
        // A queued scroll can arrive after clicking a row that has already moved into view.
        const before = triggerRect.current;
        const now = trigger.current.getBoundingClientRect();
        if (before && before.left === now.left && before.top === now.top) return;
      }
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
  return createPortal(<div ref={ref} className={styles.menu} role="menu" tabIndex={-1} aria-label="Layer actions" style={{left:pos.x,top:pos.y}} onKeyDown={e=>{
    if(e.key==='Escape'||e.key==='Tab'){
      if (e.key === 'Escape') e.preventDefault();
      e.stopPropagation();
      finish();
      return;
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();const buttons=Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);if(!buttons.length)return;
    const current=buttons.indexOf(document.activeElement as HTMLButtonElement);const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[index]?.focus();
  }}>{ordered.map((action, index) => {
    const [, Icon, group] = lookOf(action.name) ?? [];
    const before = ordered[index - 1];
    return <Fragment key={action.name}>
      {before && group !== lookOf(before.name)?.[2] && <div role="separator" />}
      <button type="button" role="menuitem" disabled={action.disabled} data-danger={action.danger} onClick={() => { finish(); action.run(); }}>
        {Icon && <Icon size={16} aria-hidden="true" />}{action.name}
      </button>
    </Fragment>;
  })}</div>,document.body);
}
