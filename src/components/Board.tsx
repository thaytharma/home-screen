import { useCallback, useMemo } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { type Departure, fetchDepartures } from '../lib/entur';
import { delayMinutes, formatClock, formatDeparture } from '../lib/time';
import { usePolling } from '../hooks';

type Props = { board: BoardConfig; now: Date; airportBus?: boolean };

// Hidden Flybussen lines (such as "…-FB5-Oslo lufthavn") show again when the
// calendar has a Flybussen trip.
const isAirportLine = (key: string) => /-FB\d*-/.test(key);

export function Board({ board, now, airportBus = false }: Props) {
  const hidden = useMemo(
    () => (airportBus ? board.hiddenLines?.filter((h) => !isAirportLine(h)) : board.hiddenLines),
    [board.hiddenLines, airportBus],
  );
  const showsAirport = airportBus && (board.hiddenLines ?? []).some(isAirportLine);
  const load = useCallback(
    (signal: AbortSignal) =>
      fetchDepartures(board.stopPlaceId, board.departures, {
        hidden,
        quayIds: board.quayIds,
        signal,
      }),
    [board.stopPlaceId, board.departures, board.quayIds, hidden],
  );
  // The list shows as many rows as fit on the screen (see styles.css).
  const { data, error } = usePolling(load, refresh.departuresMs);
  // Drop departures that have left since the last fetch.
  const upcoming = data?.departures.filter((d) => d.expected.getTime() > now.getTime() - 30_000) ?? [];
  // On a Flybussen day the next two airport buses go first, so they never fall off the list.
  const departures = showsAirport ? pinAirport(upcoming) : upcoming;

  return (
    <section className="card board" aria-label={board.title}>
      <header className="card-head">
        <h2>
          {board.title}
          {showsAirport && <span className="airport-tag">Flybussen</span>}
        </h2>
        {error && (
          <span className="stale" title={error}>
            Ikke oppdatert
          </span>
        )}
        {!error && board.walkMinutes !== undefined && (
          <span className="walk" title="Gåtid hjemmefra">
            <WalkIcon /> {board.walkMinutes} min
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
            <li
              key={d.id}
              className={[d.cancelled ? 'cancelled' : '', showsAirport && isAirportBus(d) ? 'airport' : ''].join(' ')}
            >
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

const isAirportBus = (d: Departure) => /^FB/i.test(d.line);

export function pinAirport(list: Departure[], count = 2): Departure[] {
  const airport = list.filter(isAirportBus).slice(0, count);
  return [...airport, ...list.filter((d) => !airport.includes(d))];
}

// A thin line figure in the text colour, instead of the 🚶 emoji.
function WalkIcon() {
  return (
    <svg className="walk-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="13" cy="4" r="2" />
      <path d="M12 7.5 10.5 13M10.5 13 8.5 17.5 6 21M10.5 13l3 3 1 5M11.8 8.5 8.5 10.5 7 13M11.8 8.5l2.7 2.5 2.5 1" />
    </svg>
  );
}
