import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { THEME_ATTRIBUTE, THEME_KEY, ThemeContext } from '@/context/useTheme';
import type { Theme, ThemeState } from '@/context/useTheme';

function readInitial(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* storage blocked */
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitial);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const changed = root.getAttribute(THEME_ATTRIBUTE) !== theme;
    if (changed) root.setAttribute('data-theme-changing', '');
    root.setAttribute(THEME_ATTRIBUTE, theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage blocked */
    }
    if (!changed) return;
    // Apply foregrounds and backgrounds in the same frame, then restore hover transitions.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => root.removeAttribute('data-theme-changing'));
    });
    return () => {
      cancelAnimationFrame(frame);
      root.removeAttribute('data-theme-changing');
    };
  }, [theme]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggle = useCallback(() => setThemeState((t) => (t === 'dark' ? 'light' : 'dark')), []);

  const value = useMemo<ThemeState>(() => ({ theme, setTheme, toggle }), [theme, setTheme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
