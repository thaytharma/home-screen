import { useNow } from '../hooks';
import { formatClock, formatDayMonth, formatWeekday } from '../lib/time';
// Loading placeholders shaped like the real views: the same cards and
// row grid, with grey bars where the text will be. Only opacity pulses, so it is
// cheap on the old iPad. Off with reduced motion.

// Varied widths, so the rows look like text and not like a grid.
const WIDTHS = [62, 48, 70, 55, 66, 44, 58, 72, 50, 64, 46, 60, 68];

type RowsProps = { count?: number; badge?: 'line' | 'hour' | 'time'; label: string; hold?: boolean };

/** Departure-board rows: badge | text | right value. Cut like real rows by the card. */
export function SkeletonRows({ count = 13, badge = 'line', label, hold = false }: RowsProps) {
  return (
    <ol className={hold ? 'departures skeleton hold' : 'departures skeleton'} aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
        <li key={i} style={{ animationDelay: `${(i % 6) * 0.12}s` }}>
          <span className={`sk sk-badge sk-${badge}`} />
          <span className="sk sk-text" style={{ width: `${WIDTHS[i % WIDTHS.length]}%` }} />
          <span className="sk sk-value" />
        </li>
      ))}
    </ol>
  );
}

type CardProps = { title?: string; badge?: 'line' | 'hour' | 'time'; label: string; hold?: boolean };

/** A whole board card while it loads: the real title when known. */
export function SkeletonCard({ title, badge, label, hold = false }: CardProps) {
  return (
    <section className={hold ? 'card board skeleton hold' : 'card board'} aria-label={title ?? label}>
      <header className="card-head">
        {title ? <h2>{title}</h2> : <span className="sk sk-title" />}
        <span className="sk sk-meta" />
      </header>
      <SkeletonRows badge={badge} label={label} hold={hold} />
      <p className="card-foot situations" />
    </section>
  );
}

/** The main screen before the login check is done: clock row and four cards. */
export function SkeletonDashboard() {
  const now = useNow();
  return (
    <main className="screen" aria-busy="true" aria-label="Åpner">
      <header className="top">
        <div className="when">
          {/* The time and the date come from the device: they show at once, never as bars. */}
          <div className="top-row sk-static">
            <time className="clock" dateTime={now.toISOString()}>
              {formatClock(now)}
            </time>
            <span className="date">
              <span className="weekday-name">{formatWeekday(now)}</span>
              <span>{formatDayMonth(now)}</span>
            </span>
          </div>
        </div>
      </header>
      <div className="boards">
        <SkeletonCard label="Henter avganger" />
        <SkeletonCard label="Henter avganger" />
        <SkeletonCard label="Henter avganger" />
        <SkeletonCard badge="hour" label="Henter været" />
      </div>
    </main>
  );
}
