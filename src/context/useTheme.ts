import { createContext, useContext } from 'react';

export type Theme = 'light' | 'dark';

/* Shared with the inline script in index.html; change both together. */
export const THEME_KEY = 'sniff-admin-theme';
export const THEME_ATTRIBUTE = 'data-theme';

export interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
}

export const ThemeContext = createContext<ThemeState | null>(null);

export function useTheme(): ThemeState {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>');
  return value;
}
