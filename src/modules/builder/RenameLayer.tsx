import { useId, useRef } from 'react';
import { Button } from '@/components/ui';
import { EditorPopover } from './EditorPopover';
import styles from './DesignTools.module.css';

type Props = {section:boolean; value:string; change:(value:string)=>void; save:(value:string)=>void; close:()=>void;
  /** Where the back button leads, when it is not the Layers list. */
  backLabel?:string};

/**
 * Names a layer without changing the content that visitors read.
 *
 * @param props - Name, layer type and editor actions.
 * @returns A keyboard-accessible form shared by both editors.
 */
export function RenameLayer({section,value,change,save,close,backLabel}:Props) {
  const hint = useId();
  const field = useRef<HTMLInputElement>(null);
  const clean = value.trim();
  const problem = !clean ? 'Enter a name.' : /[<>]/.test(clean) ? 'Remove angle brackets from the name.' : '';
  return <EditorPopover open title={section ? 'Rename section' : 'Rename layer'} backLabel={backLabel} onClose={close}>
    {/* The button always works: a name that cannot be saved sends the keyboard to the field, where the line under it says why. */}
    <form className={styles.renameForm} noValidate onSubmit={event=>{event.preventDefault();if (problem) field.current?.focus(); else save(clean);}}>
      <label className={styles.insertPosition}>Layer name
        <input data-initial-focus="" ref={field} value={value} maxLength={100} required aria-describedby={hint} aria-invalid={!!problem}
          onFocus={event=>event.currentTarget.select()} onChange={event=>change(event.target.value)} />
      </label>
      <p id={hint} aria-live="polite" data-problem={problem ? 'true' : undefined}>{problem || 'This changes the name in Layers. Visitors still see the same wording.'}</p>
      <Button variant="primary" type="submit">Save name</Button>
    </form>
  </EditorPopover>;
}
