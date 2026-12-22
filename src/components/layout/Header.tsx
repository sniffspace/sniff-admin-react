import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ChevronDown, KeyRound, ShieldCheck, LogOut, Menu, Moon, Plus, Sun, UserRound } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { authAppSignInUrl } from '@/modules/auth/api';
import { useTheme } from '@/context/useTheme';
import { MODULES, moduleForPath, screenLabel } from '@/data/modules';
import logo from '@/assets/sniffspace-logo.webp';
import styles from './Header.module.css';

export default function Header({ onMenuClick, menuOpen = false }: { onMenuClick: () => void; menuOpen?: boolean }) {
  const { user, can, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [userOpen, setUserOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const userRef = useRef<HTMLDivElement>(null);
  const createRef = useRef<HTMLDivElement>(null);

  const current = moduleForPath(pathname);
  /* "Users" on the list; "New user", "View user" or "Edit user" on one record's screens. */
  const label = screenLabel(pathname) ?? current?.label;
  const quickCreates = MODULES.filter((m) => m.quickCreate && can(m.permission) && can(m.quickCreate.permission));

  /* Click outside / Escape closes either menu. */
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (userRef.current && !userRef.current.contains(event.target as Node)) setUserOpen(false);
      if (createRef.current && !createRef.current.contains(event.target as Node)) setCreateOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserOpen(false);
        setCreateOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleSignOut = async () => {
    setUserOpen(false);
    await signOut();
    if (!authAppSignInUrl()) navigate('/sign-in?reason=signed-out', { replace: true });
  };

  return (
    <header className={styles.header}>
      <button type="button" id="admin-menu-toggle" className={styles.menuButton} onClick={onMenuClick}
        aria-label="Open menu" aria-controls="admin-navigation" aria-expanded={menuOpen}>
        <Menu size={20} aria-hidden="true" />
      </button>
      {/* On a phone the sidebar is hidden, so the SniffSpace logo sits at the top here. */}
      <Link to="/" className={styles.mobileLogo} aria-label="SniffSpace Admin - dashboard">
        <img src={logo} alt="" width={154} height={74} />
      </Link>
      <div className={styles.where}>
        {current ? <span className={styles.module}>{label}</span> : null}
        {current?.key === 'dashboard'
          ? <div className={styles.section} id="dashboard-subtitle" />
          : current && label !== current.label ? <span className={styles.section}>{current.label}</span>
          : current && current.group !== current.label ? <span className={styles.section}>{current.group}</span> : null}
      </div>

      <div className={styles.spacer} />
      {current?.key === 'dashboard' ? <div className={styles.toolbar} id="dashboard-toolbar" /> : null}

      {/* The access strip of the page on screen is drawn here (IdentityAccessBar), so it takes no room in the page. */}
      <div id="identity-access-slot" className={styles.identitySlot} />
      <div id="page-cue-slot" className={styles.cueSlot} />
      {quickCreates.length ? (
        <div className={styles.menuWrap} ref={createRef}>
          <button
            type="button"
            className={styles.createButton}
            onClick={() => setCreateOpen((open) => !open)}
            aria-label="New"
            aria-haspopup="menu"
            aria-expanded={createOpen}
          >
            <Plus size={16} aria-hidden="true" />
            <span>New</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          {createOpen ? (
            <ul className={styles.menu} role="menu">
              {quickCreates.map((m) => (
                <li key={m.key} role="none">
                  <Link role="menuitem" to={m.quickCreate!.path} className={styles.menuItem} onClick={() => setCreateOpen(false)}>
                    {m.quickCreate!.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        className={styles.iconButton}
        onClick={toggle}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      >
        {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      </button>

      <div className={styles.menuWrap} ref={userRef}>
        <button
          type="button"
          className={styles.userButton}
          aria-label={`Account menu for ${user?.avatar ?? '?'} ${user?.name ?? 'Admin'} ${user?.role.name ?? ''}`.trim()}
          onClick={() => setUserOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={userOpen}
        >
          <span className={styles.avatar} aria-hidden="true">
            {user?.avatar ?? '?'}
          </span>
          <span className={styles.userText}>
            <span className={styles.userName}>{user?.name ?? 'Admin'}</span>
            <span className={styles.userRole}>{user?.role.name ?? ''}</span>
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        {userOpen ? (
          <ul className={styles.menu} role="menu">
            <li role="none">
              <Link role="menuitem" to="/profile" className={styles.menuItem} onClick={() => setUserOpen(false)}>
                <UserRound size={16} aria-hidden="true" /> My profile
              </Link>
            </li>
            {can('admins.view') && <>
              <li role="none">
                <Link role="menuitem" to="/admins" className={styles.menuItem} onClick={() => setUserOpen(false)}>
                  <ShieldCheck size={16} aria-hidden="true" /> Admin users
                </Link>
              </li>
              <li role="none">
                <Link role="menuitem" to="/roles" className={styles.menuItem} onClick={() => setUserOpen(false)}>
                  <KeyRound size={16} aria-hidden="true" /> Roles and permissions
                </Link>
              </li>
            </>}
            <li role="none">
              <button role="menuitem" type="button" className={styles.menuItem} onClick={handleSignOut}>
                <LogOut size={16} aria-hidden="true" /> Sign out
              </button>
            </li>
          </ul>
        ) : null}
      </div>
    </header>
  );
}
