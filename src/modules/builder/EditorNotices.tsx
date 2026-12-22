import { CloudOff, History, Info, TriangleAlert, Users } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import type { PageProblem } from './pageCheck';
import styles from './EditorNotices.module.css';

interface Props {
  online: boolean;
  /** Whether this browser could keep the unsaved work. */
  kept: boolean;
  other: boolean;
  /** Unsaved work found when the editor opened. */
  found: { at: number; changed: boolean } | null;
  saveButton: RefObject<HTMLButtonElement | null>;
  restore: () => void;
  discard: () => void;
}

/**
 * Shows what an editor must know before continuing: recovered work, a lost connection or another editor.
 *
 * @param props - The current notices and the recovery actions.
 * @returns The notices that apply, or nothing.
 */
export function EditorNotices({ online, kept, other, found, saveButton, restore, discard }: Props) {
  return <>
    {found && <div className={styles.notice} role="status">
      <History size={18} aria-hidden="true" />
      <p>You have unsaved changes from {formatDateTime(new Date(found.at))}.
        {found.changed && ' The page was saved again since then, so check your changes before you save.'}</p>
      <div className={styles.actions}>
        <Button size="sm" variant="primary" onClick={() => { restore(); saveButton.current?.focus(); }}>Restore my changes</Button>
        <Button size="sm" variant="ghost" onClick={() => { discard(); saveButton.current?.focus(); }}>Discard my changes</Button>
      </div>
    </div>}
    {!online && <div className={styles.notice} data-tone="warning" role="status">
      <CloudOff size={18} aria-hidden="true" />
      <p>You are offline. {kept ? 'Your changes are kept on this computer. Save them when you are connected again.'
        : 'This browser could not keep a copy, so leave this page open until you are connected again.'}</p>
    </div>}
    {other && <div className={styles.notice} data-tone="warning" role="status">
      <Users size={18} aria-hidden="true" />
      <p>Another admin is editing this page. Agree on who saves first, because the second save will be stopped.</p>
    </div>}
  </>;
}

/**
 * Lists the blocks that stop a page from being saved or published.
 *
 * @param props - The problems, a heading and the action that opens a block.
 * @returns The list, or nothing when there is no problem.
 */
export function PageProblems({ title, problems, open }: { title: string; problems: PageProblem[]; open: (id: string) => void }) {
  if (!problems.length) return null;
  return <div className={styles.notice} data-tone="danger" role="alert">
    <TriangleAlert size={18} aria-hidden="true" />
    <div>
      <p>{title}</p>
      <ul className={styles.problems}>{problems.map((problem, index) => <li key={index}>
        {problem.id ? <button type="button" onClick={() => open(problem.id)}>{problem.message}</button> : problem.message}
      </li>)}</ul>
    </div>
  </div>;
}

/**
 * Says one thing about the page that the person should know before going on.
 *
 * @param props - The words, and whether they warn.
 * @returns A notice that is read out when it appears.
 */
export function EditorNotice({ tone, children }: { tone?: 'warning'; children: ReactNode }) {
  return <div className={styles.notice} data-tone={tone} role="status">
    {tone ? <TriangleAlert size={18} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
    <p>{children}</p>
  </div>;
}

/**
 * Says why the last save or publish did not go through, with the ways to continue beside it.
 *
 * @param props - The server's reason and any recovery buttons.
 * @returns A notice that is read out as soon as it appears.
 */
export function EditorError({ children }: { children: ReactNode }) {
  return <div className={styles.notice} data-tone="danger" role="alert">
    <TriangleAlert size={18} aria-hidden="true" />
    <div className={styles.reason}>{children}</div>
  </div>;
}

/** Adds the advice of the page check to the publish question. */
export function PublishAdvice({ message, warnings }: { message: string; warnings: PageProblem[] }) {
  if (!warnings.length) return message;
  // The same link can be in many blocks: it is said once.
  const advice = [...new Set(warnings.map(warning => warning.message))];
  return <>
    <p>{message}</p>
    <p>Worth checking first:</p>
    <ul className={styles.advice}>{advice.slice(0, 8).map(words => <li key={words}>{words}</li>)}</ul>
    {advice.length > 8 && <p>And {advice.length - 8} more.</p>}
  </>;
}
