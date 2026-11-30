import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import {
  ChevronsLeft,
  ChevronsRight,
  Circle,
  X,
  BadgePercent,
  Banknote,
  BellRing,
  ClipboardPlus,
  CalendarCheck,
  CalendarDays,
  Dog,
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
  BadgePercent,
  Banknote,
  BellRing,
  ClipboardPlus,
  CalendarCheck,
  CalendarDays,
  Dog,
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
  const sections = buildNav(can);
  const location = useLocation();

  /* CHANGE-2826 - exactly ONE item is lit: the one whose path is the longest match for
     the address. React Router's own `isActive` is a prefix test, so on /bookings/calendar
     both "Bookings" and "Booking calendar" lit up; a record page (/bookings/47062) still
     lights "Bookings", because no longer item path matches it. */
  const activePath = sections
    .flatMap((s) => s.items.map((i) => i.path))
    .filter((path) => (path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`)))
    .sort((a, b) => b.length - a.length)[0];

  /* Navigating closes the mobile drawer. */
  useEffect(() => {
    onMobileClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <>
      {mobileOpen ? <button type="button" className={styles.scrim} aria-label="Close menu" onClick={onMobileClose} /> : null}
      <aside
        className={[styles.sidebar, collapsed ? styles.collapsed : '', mobileOpen ? styles.mobileOpen : ''].filter(Boolean).join(' ')}
        aria-label="Main navigation"
      >
        <div className={styles.brand}>
          {/* Owner, 26 Nov 2026: the SniffSpace logo at the top (the app's own main-logo), on its own - no "Admin" tag beside it; the paw on the narrow rail. */}
          <Link to="/" className={styles.brandLink} aria-label="SniffSpace Admin - dashboard">
            {collapsed ? <img src={paw} alt="" width={28} height={28} /> : <img className={styles.logo} src={logo} alt="" width={154} height={74} />}
          </Link>
          <button type="button" className={styles.mobileClose} onClick={onMobileClose} aria-label="Close menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.nav}>
          {sections.map((section) => (
            <div key={section.group} className={styles.group}>
              {!collapsed ? <p className={styles.groupLabel}>{section.group}</p> : <hr className={styles.groupRule} />}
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
        </nav>

        <button
          type="button"
          className={styles.collapseButton}
          onClick={() => onCollapse(!collapsed)}
          aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}
          {!collapsed ? <span>Collapse</span> : null}
        </button>
      </aside>
    </>
  );
}
