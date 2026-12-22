import type { ReactNode } from 'react';
import { formatDateTime, formatWallClock, SITE_ZONE } from '../../lib/format';
import { instantOf, instantOfWall } from '../../lib/zones';
import { timeConversionEnabled } from '../../lib/features';
import { DateTimeStack } from './DateTimeStack';
import { TimeConversion } from './TimeConversion';

export interface TimestampProps {
  /** The time as the server sent it. */
  value?: string | null;
  /**
   * The value is a legacy wall-clock reading - dtm_user, dtm_log and dtm_rolls keep the Sydney
   * clock PHP's date() wrote, and the API hands it over as if it were UTC - so it is shown
   * exactly as stored and converted by reading it AS the Sydney clock, never shifted twice.
   */
  wall?: boolean;
  /** The clock the value was read on, when that is not the site's own. */
  zone?: string;
  /** The space's own clock, so its row is marked in the conversion card. */
  spaceZone?: string | null;
  /** Date over time, for a list's narrow date column. */
  stack?: boolean;
  /** Text to show in place of the formatted time. */
  children?: ReactNode;
  /** What to show when there is no time: an em dash by default. */
  empty?: ReactNode;
  title?: string;
  className?: string;
}

/**
 * One moment, shown the way this admin has always shown it - and, when the build switches the
 * conversion card on (VITE_TIME_CONVERSION, off by default since 22 Dec 2026), on hover, on
 * keyboard focus or on a tap, the same moment in the admin's own computer clock,
 * in every Australian state and territory, and in UTC (owner, 4 Dec 2026).
 *
 * Every date and time on every screen goes through this one component, so the
 * card is the same everywhere and a screen never has to work a zone out itself.
 *
 * @param {TimestampProps} props - The value, how to read it, and what to show.
 * @returns {JSX.Element} The time, with its conversion card when one can be worked out.
 */
export function Timestamp({ value, wall = false, zone, spaceZone, stack = false, children, empty = '—', title, className }: TimestampProps) {
  const label = wall ? formatWallClock(value) : formatDateTime(value, zone);
  const instant = wall ? instantOfWall(value, zone ?? SITE_ZONE) : instantOf(value);
  const content: ReactNode = children ?? (stack && label !== '—' ? <DateTimeStack text={label} /> : label);

  if (!value || !instant) {
    /* No time, or nothing a clock can be read from: the screen says so, with no card to open. */
    return (
      <span className={className} title={title}>
        {children ?? (label === '—' ? empty : label)}
      </span>
    );
  }

  if (!timeConversionEnabled()) {
    /* The conversion card is switched off (VITE_TIME_CONVERSION): the time stays readable by machines, with nothing to open. */
    return (
      <time className={className} dateTime={instant.toISOString()} title={title}>
        {content}
      </time>
    );
  }

  return (
    <TimeConversion instant={instant} spaceZone={spaceZone} className={className}>
      <time dateTime={instant.toISOString()} title={title}>
        {content}
      </time>
    </TimeConversion>
  );
}
