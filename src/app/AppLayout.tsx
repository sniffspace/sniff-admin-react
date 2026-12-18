import { Suspense, useCallback, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import Sidebar from '@/components/layout/Sidebar';
import { PageCue } from '@/components/common/PageCue';
import { ColumnProvider } from '@/components/columns/ColumnProvider';
import Header from '@/components/layout/Header';
import { GlobalLoader, ScreenLoader } from '@/components/common/ScreenLoader';

const COLLAPSE_KEY = 'sniff-admin-sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AppLayout() {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobileMenu = useCallback(() => setMobileOpen(false), []);

  const handleCollapse = useCallback((value: boolean) => {
    setCollapsed(value);
    try {
      localStorage.setItem(COLLAPSE_KEY, String(value));
    } catch {
      /* storage blocked */
    }
  }, []);

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={collapsed && !mobileOpen}
        onCollapse={handleCollapse}
        mobileOpen={mobileOpen}
        onMobileClose={closeMobileMenu}
      />
      <div className={`app-body${collapsed ? ' app-body--sidebar-sm' : ''}`} inert={mobileOpen}>
        <Header onMenuClick={() => setMobileOpen(true)} menuOpen={mobileOpen} />
        <main className="app-main" id="main">
          {/* Each module is its own chunk; the paw shows while one loads. */}
          <Suspense key={pathname} fallback={<ScreenLoader visible label="Opening the page" />}>
            <ColumnProvider><Outlet /></ColumnProvider>
          </Suspense>
        </main>
      </div>
      {/* The page's own scroll cue, on every screen (owner, 4 Dec 2026). */}
      <PageCue key={pathname} />
      <GlobalLoader />
    </div>
  );
}
