import { useCallback } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { fetchDepartures } from '../lib/entur';
import { delayMinutes, formatDeparture } from '../lib/time';
import { usePolling } from '../hooks';

type Props = { board: BoardConfig; now: Date };

export function Board({ board, now }: Props) {
  const load = useCallback(
    (signal: AbortSignal) => fetchDepartures(board.stopPlaceId, board.departures, board.hiddenLines, signal),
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
      </header>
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
              {d.platform && <span className="platform">{d.platform}</span>}
              <span className="time">
                {d.cancelled ? 'Innstilt' : formatDeparture(d.expected, now)}
                {!d.cancelled && delay >= 2 && <small className="delay">+{delay}</small>}
                {!d.realtime && !d.cancelled && <small className="planned">ca.</small>}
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
