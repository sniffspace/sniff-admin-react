import { CanvasSelectionContext } from './selection-focus';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading2, Heading3, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Quote, Redo2, Strikethrough, Underline, Undo2 } from 'lucide-react';
import { inputClassName } from '@/components/ui';
import { ALLOWED_URI, cleanHtml } from './richHtml';
import styles from './AppPages.module.css';

const LINK_PROBLEM = 'Enter a web address starting with https://, an email as mailto:name@example.com, a phone number as tel:0400000000, or a page of the site such as /faq.';

export interface RichTextEditorProps {
  /** The field's label, e.g. "Description": the editing area's name. */
  label: string;
  /** "the description": names the toolbar ("Formatting for the description"). */
  theLabel: string;
  /** The HTML the editor starts from. */
  value: string;
  /** Called with the new HTML on every change ("" when nothing is written). */
  onChange: (html: string) => void;
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
  /**
   * What is written here. "full" (the default): any formatting the app can show. "paragraphs": one
   * piece of writing whose paragraphs are entries of a list - words, bold, italic and links, Enter for
   * the next paragraph. "list": the points of one list - Enter for the next point, and a point can be
   * made a sub-point.
   */
  mode?: 'full' | 'paragraphs' | 'list';
  /** Whether the editing area takes the focus when it appears (the default). Off for the second editor of a form. */
  focusOnOpen?: boolean;
}

/**
 * One toolbar button: a real button, named for what it does, pressed while its formatting is on.
 *
 * @param {object} props - The button's name, icon, state and action.
 * @returns {JSX.Element} The button.
 */
function Tool({ name, icon, pressed, disabled, onPress }: { name: string; icon: ReactNode; pressed?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      className={styles.tool}
      aria-label={name}
      title={name}
      aria-pressed={pressed === undefined ? undefined : pressed}
      disabled={disabled}
      // Keeps the words chosen in the editor chosen while the button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      {icon}
    </button>
  );
}

/**
 * The rich text editor for a page's long text: only the formatting the app can show (bold, italic,
 * underline, strikethrough, two heading sizes, lists, quotes and safe links). Its HTML is cleaned
 * again by the server before it is stored.
 *
 * @param {RichTextEditorProps} props - The field and its value.
 * @returns {JSX.Element} The toolbar and the editing area.
 */
export function RichTextEditor({ label, theLabel, value, onChange, describedBy, invalid, disabled, mode = 'full', focusOnOpen = true }: RichTextEditorProps) {
  const linkId = useId();
  const [linkOpen, setLinkOpen] = useState(false);
  const linkInput = useRef<HTMLInputElement>(null);
  // The address box takes the focus when the admin opens it with the Link button - only then, never on load.
  useEffect(() => {
    if (linkOpen) linkInput.current?.focus();
  }, [linkOpen]);
  const [address, setAddress] = useState('');
  const [linkProblem, setLinkProblem] = useState('');
  const attributes = (): Record<string, string> => ({
    class: styles.richInput ?? '',
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': label,
    'aria-invalid': String(Boolean(invalid)),
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
  });
  const fromCanvas = useContext(CanvasSelectionContext);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        code: false,
        codeBlock: false,
        horizontalRule: false,
        trailingNode: false,
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: false,
          HTMLAttributes: { rel: null, target: null },
          isAllowedUri: (url) => ALLOWED_URI.test(url),
        },
      }),
    ],
    content: cleanHtml(value),
    editable: !disabled,
    autofocus: focusOnOpen && !fromCanvas ? 'end' : false,
    editorProps: { attributes: attributes() },
    onUpdate: ({ editor: changed }) => onChange(changed.isEmpty ? '' : changed.getHTML()),
  });

  // The error state and its description change after the editor is made.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setOptions({ editorProps: { attributes: attributes() } });
    // No update event: only the admin's typing is a change (an event here wiped the problems just shown).
    editor.setEditable(!disabled, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- attributes() reads only these props
  }, [editor, invalid, describedBy, label, disabled]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            strike: e.isActive('strike'),
            h2: e.isActive('heading', { level: 2 }),
            h3: e.isActive('heading', { level: 3 }),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            sink: e.can().sinkListItem('listItem'),
            lift: e.can().liftListItem('listItem'),
            href: String(e.getAttributes('link').href ?? ''),
            undo: e.can().undo(),
            redo: e.can().redo(),
          }
        : null,
  });

  const run = (step: (chain: ReturnType<NonNullable<typeof editor>['chain']>) => ReturnType<NonNullable<typeof editor>['chain']>) => {
    if (!editor) return;
    step(editor.chain().focus()).run();
  };
  const openLink = () => {
    setAddress(state?.href ?? '');
    setLinkProblem('');
    setLinkOpen(true);
  };
  const applyLink = () => {
    const href = address.trim();
    if (!href) {
      run((chain) => chain.extendMarkRange('link').unsetLink());
      setLinkOpen(false);
      return;
    }
    if (!ALLOWED_URI.test(href)) {
      setLinkProblem(LINK_PROBLEM);
      return;
    }
    run((chain) => chain.extendMarkRange('link').setLink({ href }));
    setLinkOpen(false);
  };
  const linkKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter here sets the link; it must never send the page's form.
    if (event.key === 'Enter') {
      event.preventDefault();
      applyLink();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setLinkOpen(false);
      editor?.commands.focus();
    }
  };

  const off = disabled || !editor;
  return (
    <div className={styles.richEditor}>
      <div role="toolbar" aria-label={`Formatting for ${theLabel}`} className={styles.toolbar}>
        <Tool name="Bold" icon={<Bold size={16} aria-hidden="true" />} pressed={state?.bold} disabled={off} onPress={() => run((c) => c.toggleBold())} />
        <Tool name="Italic" icon={<Italic size={16} aria-hidden="true" />} pressed={state?.italic} disabled={off} onPress={() => run((c) => c.toggleItalic())} />
        <Tool name="Underline" icon={<Underline size={16} aria-hidden="true" />} pressed={state?.underline} disabled={off} onPress={() => run((c) => c.toggleUnderline())} />
        <Tool name="Strikethrough" icon={<Strikethrough size={16} aria-hidden="true" />} pressed={state?.strike} disabled={off} onPress={() => run((c) => c.toggleStrike())} />
        <span className={styles.toolGap} aria-hidden="true" />
        {mode === 'full' ? (
          <>
            <Tool name="Heading" icon={<Heading2 size={16} aria-hidden="true" />} pressed={state?.h2} disabled={off} onPress={() => run((c) => c.toggleHeading({ level: 2 }))} />
            <Tool name="Smaller heading" icon={<Heading3 size={16} aria-hidden="true" />} pressed={state?.h3} disabled={off} onPress={() => run((c) => c.toggleHeading({ level: 3 }))} />
            <Tool name="Bulleted list" icon={<List size={16} aria-hidden="true" />} pressed={state?.bullet} disabled={off} onPress={() => run((c) => c.toggleBulletList())} />
            <Tool name="Numbered list" icon={<ListOrdered size={16} aria-hidden="true" />} pressed={state?.ordered} disabled={off} onPress={() => run((c) => c.toggleOrderedList())} />
            <Tool name="Quote" icon={<Quote size={16} aria-hidden="true" />} pressed={state?.quote} disabled={off} onPress={() => run((c) => c.toggleBlockquote())} />
          </>
        ) : null}
        {mode === 'list' ? (
          <>
            <Tool name="Make a sub-point" icon={<IndentIncrease size={16} aria-hidden="true" />} disabled={off || !state?.sink} onPress={() => run((c) => c.sinkListItem('listItem'))} />
            <Tool name="Back to a main point" icon={<IndentDecrease size={16} aria-hidden="true" />} disabled={off || !state?.lift} onPress={() => run((c) => c.liftListItem('listItem'))} />
          </>
        ) : null}
        <Tool name="Link" icon={<Link2 size={16} aria-hidden="true" />} pressed={state?.link} disabled={off} onPress={openLink} />
        <span className={styles.toolGap} aria-hidden="true" />
        <Tool name="Undo" icon={<Undo2 size={16} aria-hidden="true" />} disabled={off || !state?.undo} onPress={() => run((c) => c.undo())} />
        <Tool name="Redo" icon={<Redo2 size={16} aria-hidden="true" />} disabled={off || !state?.redo} onPress={() => run((c) => c.redo())} />
      </div>
      {linkOpen ? (
        <div className={styles.linkRow}>
          <label htmlFor={linkId} className={styles.pictureLabel}>
            Link address
          </label>
          <input
            id={linkId}
            type="text"
            inputMode="url"
            className={inputClassName}
            value={address}
            placeholder="https://www.sniffspace.com.au/faq"
            aria-invalid={Boolean(linkProblem)}
            aria-describedby={linkProblem ? `${linkId}-problem` : undefined}
            maxLength={2000}
            ref={linkInput}
            onChange={(event) => {
              setAddress(event.target.value);
              setLinkProblem('');
            }}
            onKeyDown={linkKeys}
          />
          <div className={styles.pictureActions}>
            <button type="button" className={styles.smallButton} onClick={applyLink}>
              {address.trim() ? 'Set link' : 'Remove link'}
            </button>
            <button type="button" className={styles.smallButton} onClick={() => setLinkOpen(false)}>
              Cancel
            </button>
          </div>
          {linkProblem ? (
            <p id={`${linkId}-problem`} className={styles.linkProblem} role="alert">
              {linkProblem}
            </p>
          ) : null}
        </div>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}
