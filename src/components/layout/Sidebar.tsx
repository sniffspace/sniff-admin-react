import { ScrollCue } from '@/components/common/ScrollCue';
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { useScrollHint } from '@/hooks/useScrollHint';
import {
  ChevronsLeft,
  ChevronsRight,
  Circle,
  X,
  BadgeCheck,
  BadgePercent,
  Banknote,
  BellRing,
  ClipboardPlus,
  CalendarCheck,
  CalendarDays,
  Dog,
  FileText,
  Gift,
  KeyRound,
  Landmark,
  LayoutDashboard,
  MessagesSquare,
  Receipt,
  ScrollText,
  Send,
  Settings2,
  ShieldCheck,
  Star,
  Table2,
  TreePine,
  Undo2,
  History,
  Newspaper,
  Users,
  UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { buildNav } from '@/data/nav';
import paw from '@/assets/paw.svg';
import logo from '@/assets/sniffspace-logo.webp';
import styles from './Sidebar.module.css';

/* An explicit map, not `import * as icons`: the wildcard pulled all ~1,500 lucide
   icons into the first chunk (1.1 MB). A module whose icon is missing here shows a circle. */
const ICONS: Record<string, LucideIcon> = {
  BadgeCheck,
  BadgePercent,
  Banknote,
  BellRing,
  ClipboardPlus,
  CalendarCheck,
  CalendarDays,
  Dog,
  FileText,
  Gift,
  KeyRound,
  Landmark,
  LayoutDashboard,
  MessagesSquare,
  Receipt,
  History,
  Newspaper,
  ScrollText,
  Send,
  Settings2,
  ShieldCheck,
  Star,
  Table2,
  TreePine,
  Undo2,
  Users,
  UsersRound,
};

function ModuleIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon size={size} aria-hidden="true" />;
}

export interface SidebarProps {
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export default function Sidebar({ collapsed, onCollapse, mobileOpen, onMobileClose }: SidebarProps) {
  const { can } = useAuth();
  /* The menu scrolls on its own, so it carries its own cue. */
  const menuArea = useRef<HTMLDivElement>(null);
  const menuScroll = useScrollHint<HTMLElement>(menuArea);
  const sections = buildNav(can);
  const location = useLocation();
  const closeButton = useRef<HTMLButtonElement>(null);

  /* CHANGE-2826 - exactly ONE item is lit: the one whose path is the longest match for
     the address. React Router's own `isActive` is a prefix test, so on /bookings/calendar
     both "Bookings" and "Booking calendar" lit up; a record page (/bookings/47062) still
     lights "Bookings", because no longer item path matches it. */
  const activePath = sections
    .flatMap((s) => s.items.map((i) => i.path))
    .filter((path) => (path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`)))
    .sort((a, b) => b.length - a.length)[0];

  useEffect(() => {
    onMobileClose();
  }, [location.pathname, onMobileClose]);

  useEffect(() => {
    if (!mobileOpen) return;
    const opener = document.getElementById('admin-menu-toggle');
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMobileClose();
    };
    const breakpoint = window.matchMedia?.('(max-width: 900px)');
    const onResize = (event: MediaQueryListEvent) => {
      if (!event.matches) onMobileClose();
    };
    document.addEventListener('keydown', onKey);
    breakpoint?.addEventListener('change', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      breakpoint?.removeEventListener('change', onResize);
      opener?.focus({ preventScroll: true });
    };
  }, [mobileOpen, onMobileClose]);

  return (
    <>
      {mobileOpen ? <button type="button" className={styles.scrim} tabIndex={-1} aria-label="Close menu" onClick={onMobileClose} /> : null}
      <aside
        id="admin-navigation"
        className={[styles.sidebar, collapsed ? styles.collapsed : '', mobileOpen ? styles.mobileOpen : ''].filter(Boolean).join(' ')}
        aria-label="Main navigation"
      >
        <div className={styles.brand}>
          {/* Owner, 26 Nov 2026: the SniffSpace logo at the top (the app's own main-logo), on its own - no "Admin" tag beside it; the paw on the narrow rail. */}
          <Link to="/" className={styles.brandLink} aria-label="SniffSpace Admin - dashboard">
            {collapsed ? <img src={paw} alt="" width={28} height={28} /> : <img className={styles.logo} src={logo} alt="" width={154} height={74} />}
          </Link>
          <button ref={closeButton} type="button" className={styles.mobileClose} onClick={onMobileClose} aria-label="Close menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.menuArea} ref={menuArea}>
          <nav id="admin-menu-items" aria-label="Admin menu" ref={menuScroll.scrollRef} className={styles.nav}>
            <div>
              {sections.map((section) => (
                <div key={section.group} className={styles.group}>
                  {/* The dashboard heads the menu on its own; a heading over it would only repeat it. */}
                  {section.group === 'Overview' ? null : !collapsed ? <p className={styles.groupLabel}>{section.group}</p> : <hr className={styles.groupRule} />}
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.key}>
                        {/* A plain Link: NavLink would add its own prefix-matched aria-current on top. */}
                        <Link
                          to={item.path}
                          className={`${styles.link} ${item.path === activePath ? styles.active : ''}`}
                          aria-current={item.path === activePath ? 'page' : undefined}
                          title={collapsed ? item.label : undefined}
                        >
                          <ModuleIcon name={item.icon} />
                          {!collapsed ? <span>{item.label}</span> : <span className="visually-hidden">{item.label}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
          {menuScroll.direction && <div className={styles.menuDock}>
            <ScrollCue scope="menu" indicatorRef={menuScroll.indicatorRef} controls="admin-menu-items" direction={menuScroll.direction} onClick={menuScroll.scroll}
              downLabel="Scroll down the menu" upLabel="Back to the top of the menu" />
          </div>}
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.collapseButton}
            onClick={() => onCollapse(!collapsed)}
            aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand the menu' : undefined}
          >
            {collapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}
            {!collapsed ? <span>Collapse menu</span> : null}
          </button>
        </div>
      </aside>
    </>
  );
}
