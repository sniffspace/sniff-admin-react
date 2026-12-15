import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { formatDay, SITE_ZONE, zoneAbbreviation } from '@/lib/format';
import { exportOverview, periodName } from './overviewFormat';
import type { DashboardSummary, FilterOptions, Period } from './api';
import styles from './Overview.module.css';

interface ToolbarProps {
  summary?: DashboardSummary;
  period: Period;
  periods?: FilterOptions['periods'];
  changePeriod: (period: Period) => void;
  disabled: boolean;
  failed: boolean;
  busy: boolean;
  filtersOpen: boolean;
  toggleFilters: () => void;
}

const shortcuts: Period[] = ['last_7_days', 'this_month', 'this_quarter', 'this_year'];

/**
 * Places the current reporting scope and actions in the admin header.
 *
 * @param props - Current server choices and URL filter handlers.
 * @returns The toolbar and its date subtitle, with an inline fallback outside the shell.
 */
export function DashboardToolbar({ summary, period, periods, changePeriod, busy, disabled, failed,
  filtersOpen, toggleFilters }: ToolbarProps) {
  const { can } = useAuth();
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [subtitle, setSubtitle] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setToolbar(document.getElementById('dashboard-toolbar'));
    setSubtitle(document.getElementById('dashboard-subtitle'));
  }, []);
  const scope = summary?.filters;
  const day = summary?.today || new Date().toLocaleDateString('en-CA', { timeZone: SITE_ZONE });
  const periodLabel = scope?.period === 'custom' ? formatDay(scope.from) + ' – ' + formatDay(scope.to)
    : scope && periodName(scope.period, scope.from, true);
  const meta = scope && !failed
    ? [periodLabel, scope.state, zoneAbbreviation(SITE_ZONE, new Date(day + 'T00:00:00Z'))].filter(Boolean).join(' · ')
    : disabled ? 'Choose dates' : failed ? 'Report unavailable' : 'Loading…';
  const controls = <div className={styles.toolbar}>
    {periods && <div className={styles.shortcuts} role="group" aria-label="Quick dates">
      {shortcuts.map(value => {
        const choice = periods.find(option => option.value === value);
        const caption = periodName(value, day);
        return choice && <button key={value} type="button" aria-label={caption + ' · ' + choice.label} title={choice.label}
          aria-pressed={period === value} onClick={() => changePeriod(value)}>{caption}</button>;
      })}
    </div>}
    <div className={styles.actions}>
      <button type="button" aria-label="Filters" title="Filters" aria-expanded={filtersOpen}
        data-active={!!scope?.state || !shortcuts.includes(period)} onClick={toggleFilters}>
        <SlidersHorizontal size={16} aria-hidden="true" />
      </button>
      {can('finance.view', 'finance.export') && <button type="button" aria-label="Export dashboard CSV" title="Export dashboard CSV"
        disabled={!summary?.overview || busy || failed || disabled} onClick={() => summary && exportOverview(summary)}>
        <Download size={16} aria-hidden="true" />
      </button>}
    </div>
  </div>;
  return <>
    {subtitle ? createPortal(meta, subtitle) : <span className="text-muted">{meta}</span>}
    {toolbar ? createPortal(controls, toolbar) : controls}
  </>;
}
