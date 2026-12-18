import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, History, Monitor, PanelLeftClose, PanelLeftOpen, Smartphone, Tablet } from 'lucide-react';
import { Link } from 'react-router';
import { StudioDockContext } from './studioDock';
import type { CanvasDevice } from './VisualCanvas';
import fields from './EditorFields.module.css';
import styles from './Studio.module.css';

/**
 * The one screen every page, header, footer and saved design is viewed and edited on. It covers the
 * admin window, so the page being built gets the room and its tools are always in the same place.
 *
 * @param props - The bar, the notices and the work area.
 * @returns The full-window screen.
 */
export function Studio({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [hidden, setHidden] = useState(false);
  const dock = useMemo(() => ({ host, setHost, hidden, setHidden }), [host, hidden]);
  return <StudioDockContext.Provider value={dock}>
    <div className={`${styles.studio} ${fields.fields}`}>{children}</div>
  </StudioDockContext.Provider>;
}

interface BarProps {
  back: string;
  backLabel?: string;
  title: string;
  /** The small line under the name: what is saved, and what visitors see. */
  status?: ReactNode;
  tools?: ReactNode;
  centre?: ReactNode;
  /** Undo, history, preview and the like: small buttons that a narrow screen keeps with the tools. */
  quick?: ReactNode;
  /** What the admin came to do: save, publish, edit. Always in sight beside the name. */
  actions?: ReactNode;
  /** False where the page is only looked at. */
  editing?: boolean;
}

/**
 * Keeps the way back, the page's name, its tools and the publishing buttons in one row. On a narrow screen
 * the name and the publishing buttons stay on the first row and the tools become one strip under them.
 *
 * @param props - The page's name and the controls for each end of the bar.
 * @returns The bar at the top of the screen.
 */
export function StudioBar({ back, backLabel = 'Back to pages', title, status, tools, centre, quick, actions, editing = true }: BarProps) {
  useEffect(() => {
    document.title = `${editing ? 'Edit ' : ''}${title} · Pages · SniffSpace Admin`;
  }, [editing, title]);
  return <div className={styles.bar} role="group" aria-label={editing ? 'Page editing tools' : 'Page tools'}>
    <div className={styles.start}>
      <Link to={back} className={styles.back} aria-label={backLabel} title={backLabel}><ArrowLeft size={18} aria-hidden="true" /></Link>
      <div className={styles.title}>
        <h1 title={title}>{title}</h1>
        {status}
      </div>
    </div>
    {(tools || centre || quick) && <div className={styles.strip}>
      {tools && <div className={styles.tools}>{tools}</div>}
      {centre && <div className={styles.centre}>{centre}</div>}
      {quick && <div className={styles.quick}>{quick}</div>}
    </div>}
    {actions && <div className={styles.end}>{actions}</div>}
  </div>;
}

/**
 * Says in a few words how the work compares with what is saved and what visitors see.
 *
 * @param props - The words and what they mean for the admin.
 * @returns A line that is also read out when it changes.
 */
export function StudioStatus({ children, tone = 'quiet' }: { children: ReactNode; tone?: 'quiet' | 'unsaved' | 'live' }) {
  return <p className={styles.status} data-tone={tone} role="status">{children}</p>;
}

const deviceChoices = [['desktop', 'Desktop', Monitor], ['tablet', 'Tablet', Tablet], ['phone', 'Phone', Smartphone]] as const;

/**
 * Chooses the screen the page is drawn for.
 *
 * @param props - The chosen device and what a new choice does.
 * @returns Three buttons with the same names on every screen.
 */
export function StudioDevices({ device, choose }: { device: CanvasDevice; choose: (device: CanvasDevice) => void }) {
  return <div className={styles.devices} role="group" aria-label="Canvas width">
    {deviceChoices.map(([key, name, Icon]) =>
      <button key={key} type="button" aria-label={name} title={name} aria-pressed={device === key} onClick={() => choose(key)}>
        <Icon size={18} aria-hidden="true" />
      </button>)}
  </div>;
}

/**
 * Hides the side panel to see the page at its full width, and shows it again. A tool that opens later
 * brings the panel back by itself.
 *
 * @param props - Closes the tool that is open in the panel, so it is not left running out of sight.
 * @returns One button for both.
 */
export function StudioPanelSwitch({ closeTool }: { closeTool?: () => void }) {
  const dock = useContext(StudioDockContext);
  const open = !dock?.hidden;
  const Icon = open ? PanelLeftClose : PanelLeftOpen;
  const label = open ? 'Hide panel' : 'Show panel';
  const toggle = () => { if (open) closeTool?.(); dock?.setHidden(open); };
  return <button type="button" className={styles.panelSwitch} aria-label={label} title={label} onClick={toggle}>
    <Icon size={18} aria-hidden="true" />
  </button>;
}

/**
 * Leads from an editor to what is known about its page, opened on the earlier versions.
 *
 * @param props - The page's own screen.
 * @returns A link drawn as one of the bar's icons.
 */
export function StudioHistoryLink({ to }: { to: string }) {
  return <Link className={styles.iconButton} to={to} state={{ tab: 'history' }} aria-label="Page history" title="Page history and details">
    <History size={18} aria-hidden="true" />
  </Link>;
}

interface WorkProps {
  /** What the side panel shows while no tool is open in it. */
  side?: ReactNode;
  /** False while the page is previewed: the panel keeps its place in the work but takes no room. */
  open?: boolean;
  /** The part a phone shows, because it has no room for two. */
  pane?: 'side' | 'canvas';
  children: ReactNode;
}

/**
 * Puts the side panel beside the page. A tool opens inside the panel, so it never covers the page.
 *
 * @param props - The panel's content, the page and what a phone shows.
 * @returns The two columns, or one of them on a phone.
 */
export function StudioWork({ side, open = true, pane = 'canvas', children }: WorkProps) {
  const dock = useContext(StudioDockContext);
  return <div className={styles.work} data-panel={side && open && !dock?.hidden ? 'open' : 'closed'} data-pane={pane}>
    {side && <div className={styles.side} data-studio="side">{side}</div>}
    <div className={styles.dock} data-studio="dock" ref={dock?.setHost} />
    {children}
  </div>;
}
