import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { type Departure, fetchDepartures } from '../lib/entur';
import { formatDeparture } from '../lib/time';
import { useFlip, usePolling } from '../hooks';

type Props = { board: BoardConfig; now: Date; airportBus?: boolean; onOpen?: () => void };

// The full view of one stop closes by itself, so the iPad goes back to the boards.
export const STOP_AUTO_CLOSE_MS = 2 * 60_000;
// How many departures the full view asks for.
export const STOP_FULL_COUNT = 40;

// Hidden Flybussen lines (such as "…-FB5-Oslo lufthavn") show again when the
// calendar has a Flybussen trip.
const isAirportLine = (key: string) => /-FB\d*-/.test(key);

function useStop(board: BoardConfig, now: Date, airportBus: boolean, count: number) {
  const hidden = useMemo(
    () => (airportBus ? board.hiddenLines?.filter((h) => !isAirportLine(h)) : board.hiddenLines),
    [board.hiddenLines, airportBus],
  );
  const showsAirport = airportBus && (board.hiddenLines ?? []).some(isAirportLine);
  const load = useCallback(
    (signal: AbortSignal) => fetchDepartures(board.stopPlaceId, count, { hidden, quayIds: board.quayIds, signal }),
    [board.stopPlaceId, count, board.quayIds, hidden],
  );
  const { data, error } = usePolling(load, refresh.departuresMs);
  // Drop departures that have left since the last fetch.
  const upcoming = data?.departures.filter((d) => d.expected.getTime() > now.getTime() - 30_000) ?? [];
  // On a Flybussen day the next two airport buses go first, so they never fall off the list.
  const departures = showsAirport ? pinAirport(upcoming) : upcoming;
  return { data, error, departures, showsAirport };
}

export function Board({ board, now, airportBus = false, onOpen }: Props) {
  // The list shows as many rows as fit on the screen (see styles.css).
  const { data, error, departures, showsAirport } = useStop(board, now, airportBus, board.departures);

  return (
    <section className="card board tappable" aria-label={board.title}>
      {/* One button over the whole card: tap anywhere for all departures from the stop. */}
      {onOpen && (
        <button
          type="button"
          className="wp-open"
          onClick={onOpen}
          aria-label={`Vis alle avganger fra ${board.title}`}
        />
      )}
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
      <DepartureRows departures={departures} now={now} showsAirport={showsAirport} />
      {/* Always there, empty or not, so every card has the same room for rows. */}
      <p className="card-foot situations">{data ? data.situations.join(' · ') : ''}</p>
    </section>
  );
}

function DepartureRows({
  departures,
  now,
  showsAirport,
}: {
  departures: Departure[];
  now: Date;
  showsAirport: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  return (
    <ol className="departures" ref={list}>
      {departures.map((d) => {
        const time = d.cancelled ? 'Innstilt' : formatDeparture(d.expected, now);
        return (
          <li
            key={d.id}
            data-key={d.id}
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
              {/* A new key on each change, so the new time fades in. */}
              <span key={time} className="tick">
                {time}
                {!d.realtime && !d.cancelled && <small className="planned">ca.</small>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type FullProps = { board: BoardConfig; now: Date; airportBus?: boolean; onClose: () => void };

/** All departures from one stop, full screen, in as many columns as fit. */
export function StopFull({ board, now, airportBus = false, onClose }: FullProps) {
  const { data, error, departures, showsAirport } = useStop(board, now, airportBus, STOP_FULL_COUNT);

  useEffect(() => {
    const id = setTimeout(onClose, STOP_AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className="overlay stop-full" role="dialog" aria-modal="true" aria-label={board.title}>
      <header className="overlay-head">
        <h1>
          {board.title}
          {showsAirport && <span className="airport-tag">Flybussen</span>}
        </h1>
        <div className="overlay-actions">
          {error ? (
            <span className="stale" title={error}>
              Ikke oppdatert
            </span>
          ) : (
            board.walkMinutes !== undefined && (
              <span className="walk" title="Gåtid hjemmefra">
                <WalkIcon /> {board.walkMinutes} min
              </span>
            )
          )}
          <button type="button" className="pill" onClick={onClose}>
            Lukk
          </button>
        </div>
      </header>
      <section className="card board stop-full-card">
        {!data && !error && <p className="muted">Henter avganger …</p>}
        {data && departures.length === 0 && <p className="muted">Ingen avganger</p>}
        <DepartureRows departures={departures} now={now} showsAirport={showsAirport} />
        {data && data.situations.length > 0 && (
          <ul className="situations">
            {data.situations.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}
      </section>
      <p className="credit">Avganger fra Entur</p>
    </div>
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
