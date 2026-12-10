import { useCallback } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { fetchDepartures } from '../lib/entur';
import { delayMinutes, formatClock, formatDeparture } from '../lib/time';
import { usePolling } from '../hooks';

type Props = { board: BoardConfig; now: Date };

export function Board({ board, now }: Props) {
  const load = useCallback(
    (signal: AbortSignal) =>
      fetchDepartures(board.stopPlaceId, board.departures, {
        hidden: board.hiddenLines,
        quayIds: board.quayIds,
        signal,
      }),
    [board],
  );
  // The list shows as many rows as fit on the screen (see styles.css).
  const { data, error } = usePolling(load, refresh.departuresMs);
  // Drop departures that have left since the last fetch.
  const departures = data?.departures.filter((d) => d.expected.getTime() > now.getTime() - 30_000) ?? [];

  return (
    <section className="card board" aria-label={board.title}>
      <header className="card-head">
        <h2>{board.title}</h2>
        {error && (
          <span className="stale" title={error}>
            Ikke oppdatert
          </span>
        )}
        {!error && board.walkMinutes !== undefined && (
          <span className="walk" title="Gåtid hjemmefra">
            <span aria-hidden>🚶</span> {board.walkMinutes} min
          </span>
        )}
      </header>
      <div className="departures-head" aria-hidden>
        <span>Linje</span>
        <span>Destinasjon</span>
        <span>Avgang</span>
      </div>
      {!data && !error && <p className="muted">Henter avganger …</p>}
      {data && departures.length === 0 && <p className="muted">Ingen avganger</p>}
      <ol className="departures">
        {departures.map((d) => {
          const delay = delayMinutes(d.aimed, d.expected);
          return (
            <li key={d.id} className={d.cancelled ? 'cancelled' : undefined}>
              <span
                className={`line mode-${d.mode}`}
                style={d.colour ? { background: `#${d.colour}`, color: `#${d.textColour ?? 'FFFFFF'}` } : undefined}
              >
                {d.line}
              </span>
              <span className="destination">{d.destination}</span>
              <span className="time">
                <span>
                  {d.cancelled ? 'Innstilt' : formatDeparture(d.expected, now)}
                  {!d.realtime && !d.cancelled && <small className="planned">ca.</small>}
                </span>
                {/* The planned time, struck out, when the bus is late or early. */}
                {!d.cancelled && Math.abs(delay) >= 1 && <s className="aimed">{formatClock(d.aimed)}</s>}
              </span>
            </li>
          );
        })}
      </ol>
      {data && data.situations.length > 0 && (
        <ul className="situations">
          {data.situations.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
