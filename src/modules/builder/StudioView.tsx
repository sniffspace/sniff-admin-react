import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { SectionSkeleton } from '@/components/common/States';
import { formatNumber } from '@/lib/format';
import { Studio, StudioBar, StudioDevices, StudioPanelSwitch, StudioStatus, StudioWork } from './Studio';
import type { CanvasDevice } from './VisualCanvas';
import styles from './Studio.module.css';

export interface StudioTab {
  key: string;
  label: string;
  count?: number;
  body: ReactNode;
}

/**
 * Shows what is known about a page, one part at a time.
 *
 * @param props - The parts and the one to open on.
 * @returns Tabs that the arrow keys, Home and End move between.
 */
function StudioTabs({ tabs, first }: { tabs: StudioTab[]; first?: string }) {
  const id = useId();
  const [chosen, setChosen] = useState<string>();
  const shown = tabs.find(tab => tab.key === chosen) ?? tabs.find(tab => tab.key === first) ?? tabs[0]!;
  const onKey = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1;
    const next = { Home: 0, End: last, ArrowLeft: index ? index - 1 : last, ArrowRight: index === last ? 0 : index + 1 }[event.key];
    const tab = next === undefined ? undefined : tabs[next];
    if (!tab) return;
    event.preventDefault();
    setChosen(tab.key);
    document.getElementById(`${id}-${tab.key}`)?.focus();
  };
  return <>
    <div className={styles.tabs} role="tablist" aria-label="About this page">
      {tabs.map((tab, index) => <button key={tab.key} type="button" role="tab" id={`${id}-${tab.key}`} aria-controls={id + '-panel'}
        aria-selected={tab === shown} tabIndex={tab === shown ? 0 : -1} onClick={() => setChosen(tab.key)} onKeyDown={event => onKey(event, index)}>
        {tab.label}{tab.count !== undefined && <>{' '}<span className={styles.count}>{formatNumber(tab.count)}</span></>}
      </button>)}
    </div>
    <div className={styles.sideBody} id={id + '-panel'} role="tabpanel" aria-labelledby={`${id}-${shown.key}`} tabIndex={0}>{shown.body}</div>
  </>;
}

interface Place {
  back: string;
  backLabel?: string;
}

interface Props extends Place {
  title: string;
  /** What visitors see, in two or three words. */
  status: string;
  tone?: 'quiet' | 'unsaved' | 'live';
  /** Offered while a draft waits beside something visitors already see. */
  versions?: { draft: boolean; live: string; choose: (draft: boolean) => void };
  device: CanvasDevice;
  choose: (device: CanvasDevice) => void;
  quick?: ReactNode;
  actions?: ReactNode;
  notices?: ReactNode;
  tabs: StudioTab[];
  /** The details to open on. */
  first?: string;
  children: ReactNode;
}

/**
 * Shows a page, the header, the footer or a saved design on the same screen as its editor: the page drawn
 * large, with what is known about it in the side panel.
 *
 * @param props - The page's name and state, its details and the page itself.
 * @returns The full-window screen.
 */
export function StudioView({ back, backLabel, title, status, tone = 'quiet', versions, device, choose, quick, actions, notices, tabs, first, children }: Props) {
  // A phone shows the page or its details, never both.
  const asked = (useLocation().state as { tab?: string } | null)?.tab;
  const [details, setDetails] = useState(Boolean(asked));
  return <Studio>
    <StudioBar editing={false} back={back} backLabel={backLabel} title={title} status={<StudioStatus tone={tone}>{status}</StudioStatus>}
      tools={<>
        <StudioPanelSwitch />
        {versions && <div className={styles.segment} role="group" aria-label="Version shown">
          <button type="button" aria-pressed={versions.draft} onClick={() => versions.choose(true)}>Draft</button>
          <button type="button" aria-pressed={!versions.draft} onClick={() => versions.choose(false)}>{versions.live}</button>
        </div>}
      </>}
      centre={<StudioDevices device={device} choose={next => { choose(next); setDetails(false); }} />} quick={quick} actions={actions} />
    <div className={styles.notices}>{notices}</div>
    <StudioWork pane={details ? 'side' : 'canvas'} side={<StudioTabs tabs={tabs} first={asked ?? first} />}>
      <section data-builder-canvas="" aria-label="Page preview" className={styles.canvas} data-device={device}>{children}</section>
    </StudioWork>
    <div className={styles.panes} role="group" aria-label="View panels">
      <button type="button" aria-pressed={details} onClick={() => setDetails(true)}>Details</button>
      <button type="button" aria-pressed={!details} onClick={() => setDetails(false)}>Page</button>
    </div>
  </Studio>;
}

/**
 * Holds the place of a page that is still being read, so nothing moves when it arrives.
 *
 * @param props - Where Back leads, the page's name when it is known, and whether it opens to edit.
 * @returns The screen with placeholders for the panel and the page.
 */
export function StudioOpening({ back, backLabel, title = 'Opening…', editing = false }: Place & { title?: string; editing?: boolean }) {
  return <Studio>
    <StudioBar editing={editing} back={back} backLabel={backLabel} title={title} />
    <StudioWork side={<div className={styles.sideBody}><SectionSkeleton /><SectionSkeleton /></div>}>
      <div className={styles.canvas} role="status" aria-label={editing ? 'Opening editor' : 'Opening page'}>
        <div className={styles.opening}><SectionSkeleton /><SectionSkeleton /><SectionSkeleton /></div>
      </div>
    </StudioWork>
  </Studio>;
}

/**
 * Says on the same screen why a page cannot be opened, and what can be done about it.
 *
 * @param props - Where Back leads, the page's name when it is known, and the message.
 * @returns The screen with the message in the middle.
 */
export function StudioMessage({ back, backLabel, title = 'Page', editing = false, children }: Place & { title?: string; editing?: boolean; children: ReactNode }) {
  return <Studio>
    <StudioBar editing={editing} back={back} backLabel={backLabel} title={title} />
    <div className={styles.message}>{children}</div>
  </Studio>;
}

/**
 * Lists a page's facts as a name over its value.
 *
 * @param props - The facts to show, in order.
 * @returns A description list for the side panel.
 */
export function StudioFacts({ facts }: { facts: { name: string; value: ReactNode; detail?: ReactNode }[] }) {
  return <dl className={styles.facts}>{facts.map(fact => <div key={fact.name}>
    <dt>{fact.name}</dt>
    <dd><strong>{fact.value}</strong>{fact.detail && <span>{fact.detail}</span>}</dd>
  </div>)}</dl>;
}

interface VersionLine {
  version: number;
  name: string;
  /** Whether visitors see this version now. */
  live: boolean;
  detail: ReactNode;
  restore?: () => void;
  preview?: () => void;
}

/**
 * Lists published versions, with a way back to each one that visitors no longer see.
 *
 * @param props - The versions, newest first, and whether a change is running.
 * @returns One row for each version.
 */
export function StudioVersions({ lines, busy }: { lines: VersionLine[]; busy: boolean }) {
  return <ul className={styles.versions}>{lines.map(line => <li key={line.version}>
    <div>
      <strong>{line.name}</strong>
      {line.live && <span className={styles.liveNow}>Visitors see this</span>}
      <small>{line.detail}</small>
    </div>
    {line.preview && <button type="button" aria-haspopup="dialog" aria-label={line.version ? 'Preview version ' + line.version : 'Preview the original page'}
      onClick={line.preview}>Preview</button>}
    {line.restore && <button type="button" disabled={busy} aria-label={'Restore ' + (line.version ? 'version ' + line.version : 'the original page')} onClick={line.restore}>Restore</button>}
  </li>)}</ul>;
}
