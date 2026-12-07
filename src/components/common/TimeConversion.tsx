import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { http } from '@/lib/http';
import { browserZone } from '../../lib/zones';
import { HoverCard } from './HoverCard';
import styles from './TimeConversion.module.css';

export interface TimeConversionProps {
  /** The moment being shown. */
  instant: Date;
  /** The space's own clock, when this time belongs to one, so its row is marked. */
  spaceZone?: string | null;
  /** The time exactly as the screen already shows it. */
  children: ReactNode;
  className?: string;
}

/** The card's own table: every clock this site cares about, read at one moment. */
function Conversions({ instant, spaceZone }: { instant: Date; spaceZone?: string | null }) {
  const computerZone = browserZone();
  const at = instant.toISOString();
  const { data, isError } = useQuery({
    queryKey: ['time-conversions', at, computerZone, spaceZone],
    queryFn: ({ signal }) => http.get<{ rows: Array<{ kind: 'computer' | 'state' | 'space' | 'utc'; code: string; note: string; time: string; date: string }> }>(
      '/time-conversions', { params: { instant: at, computer_zone: computerZone, space_zone: spaceZone }, signal }),
    staleTime: Infinity,
    retry: false,
  });
  return (
    <>
      <p className={styles.title}>Time conversion</p>
      {data?.rows ? <table className={styles.table} aria-label="Time conversion">
        <tbody>
          {data.rows.map(row => (
            <tr
              key={`${row.kind}-${row.code}`}
              className={[row.kind === 'computer' ? styles.here : '', row.kind === 'utc' ? styles.divider : ''].filter(Boolean).join(' ') || undefined}
            >
              <th scope="row" className={styles.clock}>
                <span className={styles.clockLabel}>
                  <strong className={styles.code}>{row.code}</strong>
                  {row.note && <span className={styles.note}>{row.note}</span>}
                </span>
              </th>
              <td className={styles.time}>{row.time}</td>
              <td className={styles.date}>{row.date}</td>
            </tr>
          ))}
        </tbody>
      </table> : <p role="status">{isError ? 'Time conversion is unavailable.' : 'Loading time conversion…'}</p>}
    </>
  );
}

/**
 * A time with its conversion card: the same text the screen always showed, and -
 * on hover, on keyboard focus or on a tap - what that moment reads as on the
 * admin's own computer, in every Australian state and territory, and in UTC
 * (owner, 4 Dec 2026). The rows are worked out only when the card opens.
 *
 * @param {TimeConversionProps} props - The instant, the space's clock and the text to show.
 * @returns {JSX.Element} The time, with its card when open.
 */
export function TimeConversion({ instant, spaceZone, children, className }: TimeConversionProps) {
  return (
    <HoverCard className={className} cardClassName={styles.card} content={<Conversions instant={instant} spaceZone={spaceZone} />}>
      {children}
    </HoverCard>
  );
}
