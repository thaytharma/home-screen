// Loading placeholders shaped like the real views: the same cards, labels and
// row grid, with grey bars where the text will be. Only opacity pulses, so it is
// cheap on the old iPad. Off with reduced motion.

// Varied widths, so the rows look like text and not like a grid.
const WIDTHS = [62, 48, 70, 55, 66, 44, 58, 72, 50, 64, 46, 60, 68];

type RowsProps = { count?: number; badge?: 'line' | 'hour' | 'time'; label: string };

/** Departure-board rows: badge | text | right value. Cut like real rows by the card. */
export function SkeletonRows({ count = 13, badge = 'line', label }: RowsProps) {
  return (
    <ol className="departures skeleton" aria-busy="true" aria-label={label}>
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

type CardProps = { title?: string; labels: [string, string, string]; badge?: 'line' | 'hour' | 'time'; label: string };

/** A whole board card while it loads: the real title and labels when known. */
export function SkeletonCard({ title, labels, badge, label }: CardProps) {
  return (
    <section className="card board" aria-label={title ?? label}>
      <header className="card-head">
        {title ? <h2>{title}</h2> : <span className="sk sk-title" />}
        <span className="sk sk-meta" />
      </header>
      <div className="departures-head" aria-hidden>
        {labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
      <SkeletonRows badge={badge} label={label} />
      <p className="card-foot situations" />
    </section>
  );
}

const BOARD_LABELS: [string, string, string] = ['Linje', 'Destinasjon', 'Avgang'];
const WEATHER_LABELS: [string, string, string] = ['Tid', 'Vær', 'Temp'];

/** The main screen before the login check is done: clock row and four cards. */
export function SkeletonDashboard() {
  return (
    <main className="screen" aria-busy="true" aria-label="Åpner">
      <header className="top">
        <div className="when">
          <div className="clock-button sk-static">
            <span className="sk sk-clock" />
            <span className="date">
              <span className="sk sk-date" />
              <span className="sk sk-date short" />
            </span>
          </div>
        </div>
      </header>
      <div className="boards">
        <SkeletonCard labels={BOARD_LABELS} label="Henter avganger" />
        <SkeletonCard labels={BOARD_LABELS} label="Henter avganger" />
        <SkeletonCard labels={BOARD_LABELS} label="Henter avganger" />
        <SkeletonCard labels={WEATHER_LABELS} badge="hour" label="Henter været" />
      </div>
    </main>
  );
}

/** The full weather view while it loads: now, the next 12 hours and the days. */
export function SkeletonWeatherFull() {
  return (
    <section className="skeleton-weather" aria-busy="true" aria-label="Henter været">
      <section className="full-now">
        <span className="sk sk-icon" />
        <span className="sk sk-temp" />
        <span className="sk-facts">
          <span className="sk sk-fact" />
          <span className="sk sk-fact" />
          <span className="sk sk-fact" />
        </span>
      </section>
      <ol className="full-hours skeleton">
        {Array.from({ length: 12 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
          <li key={i} style={{ animationDelay: `${(i % 6) * 0.12}s` }}>
            <span className="sk sk-small" />
            <span className="sk sk-hour-icon" />
            <span className="sk sk-small" />
          </li>
        ))}
      </ol>
      <ol className="full-days skeleton">
        {Array.from({ length: 9 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
          <li key={i} style={{ animationDelay: `${(i % 6) * 0.12}s` }}>
            <span className="sk sk-text" style={{ width: `${30 + (i % 3) * 10}%` }} />
            <span className="sk sk-day-icon" />
            <span />
            <span className="sk sk-value" />
          </li>
        ))}
      </ol>
    </section>
  );
}
