import { Suspense, useCallback, useState } from 'react';
import { Outlet } from 'react-router';
import Sidebar from '@/components/layout/Sidebar';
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
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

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
        collapsed={collapsed}
        onCollapse={handleCollapse}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
      <div className={`app-body${collapsed ? ' app-body--sidebar-sm' : ''}`}>
        <Header onMenuClick={() => setMobileOpen((open) => !open)} />
        <main className="app-main" id="main">
          {/* Each module is its own chunk; the paw shows while one loads. */}
          <Suspense fallback={<ScreenLoader visible label="Opening the page" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <GlobalLoader />
    </div>
  );
}
