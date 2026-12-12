import { useCallback } from 'react';
import { refresh } from '../config';
import { usePolling } from '../hooks';
import { type Departure, fetchTrip } from '../lib/entur';
import { formatClock } from '../lib/time';
import { Icon } from './Icon';
import { SkeletonRows } from './Skeleton';

type Props = { departure: Departure; now: Date; onBack: () => void };

/** One trip: every stop with its live time, built like a board. The tapped stop is marked. */
export function TripView({ departure: d, now, onBack }: Props) {
  const load = useCallback((signal: AbortSignal) => fetchTrip(d.journeyId, d.date, signal), [d.journeyId, d.date]);
  const { data, error } = usePolling(load, refresh.departuresMs);
  const from = data ? data.findIndex((s) => s.quayId === d.quayId) : -1;
  return (
    <section className="card board trip" aria-label={`Linje ${d.line} mot ${d.destination}`}>
      <header className="card-head trip-head">
        <button type="button" className="pill round trip-back" onClick={onBack}>
          <Icon name="chevron-left" label="Tilbake til avgangene" />
        </button>
        <span
          className={`line mode-${d.mode}`}
          style={d.colour ? { background: `#${d.colour}`, color: `#${d.textColour ?? 'FFFFFF'}` } : undefined}
        >
          {d.line}
        </span>
        <h2>{d.destination}</h2>
      </header>
      {!data && !error && <SkeletonRows count={10} badge="time" label="Henter stoppene" />}
      {!data && error && <p className="stale">Fikk ikke hentet stoppene.</p>}
      {data && (
        <ol className="departures trip-stops">
          {data.map((s, i) => {
            const delay = Math.floor((s.expected.getTime() - s.aimed.getTime()) / 60_000);
            const passed = s.expected.getTime() < now.getTime() - 30_000;
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: a loop line passes the same quay twice
                key={`${s.quayId}-${i}`}
                className={[
                  i < from ? 'before' : '',
                  i === from ? 'here' : '',
                  passed ? 'passed' : '',
                  s.cancelled ? 'cancelled' : '',
                ].join(' ')}
              >
                <span className="trip-dot" aria-hidden="true" />
                <span className="destination">{s.name}</span>
                <span className="time">
                  <span>
                    {!s.cancelled && delay >= 2 && <small className="delay">+{delay}</small>}
                    {s.cancelled ? 'Innstilt' : formatClock(s.expected)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
