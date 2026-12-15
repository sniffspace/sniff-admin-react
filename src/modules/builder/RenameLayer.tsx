import { useId } from 'react';
import { Button } from '@/components/ui';
import { EditorPopover } from './EditorPopover';
import styles from './DesignTools.module.css';

type Props = {section:boolean; value:string; change:(value:string)=>void; save:(value:string)=>void; close:()=>void};

/**
 * Names a layer without changing the content that visitors read.
 *
 * @param props - Name, layer type and editor actions.
 * @returns A keyboard-accessible form shared by both editors.
 */
export function RenameLayer({section,value,change,save,close}:Props) {
  const hint = useId();
  const clean = value.trim();
  const problem = !clean ? 'Enter a name.' : /[<>]/.test(clean) ? 'Remove angle brackets from the name.' : '';
  return <EditorPopover open title={section ? 'Rename section' : 'Rename layer'} onClose={close}>
    <form onSubmit={event=>{event.preventDefault();if (!problem) save(clean);}}>
      <label className={styles.insertPosition}>Layer name
        <input value={value} maxLength={100} required aria-describedby={hint} aria-invalid={!!problem}
          onFocus={event=>event.currentTarget.select()} onChange={event=>change(event.target.value)} />
      </label>
      <p id={hint} aria-live="polite">{problem || 'This changes the name in Layers. Visitors still see the same wording.'}</p>
      <Button variant="primary" type="submit" disabled={!!problem}>Save name</Button>
    </form>
  </EditorPopover>;
}
