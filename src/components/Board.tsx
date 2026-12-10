import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { type Departure, fetchDepartures } from '../lib/entur';
import { formatDeparture } from '../lib/time';
import { useFlip, usePolling } from '../hooks';
import { SkeletonCard, SkeletonRows } from './Skeleton';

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
      {/* The placeholder takes the place of the list, so it gets the full height. */}
      {!data && !error ? (
        <SkeletonRows label={`Henter avganger fra ${board.title}`} />
      ) : (
        <>
          {data && departures.length === 0 && <p className="muted">Ingen avganger</p>}
          <DepartureRows departures={departures} now={now} showsAirport={showsAirport} />
        </>
      )}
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
                {!d.realtime && !d.cancelled && <small className="planned">ca.</small>}
                {time}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type FullProps = { board: BoardConfig; now: Date; airportBus?: boolean; onClose: () => void };

type Side = { key: string; title: string; departures: Departure[] };

/** "Mot Tjuvholmen, Helsfyr": the most common destinations, in order of the next bus. */
function sideTitle(list: Departure[]): string {
  const names: string[] = [];
  for (const d of list) if (!names.includes(d.destination)) names.push(d.destination);
  return `Mot ${names.slice(0, 2).join(', ')}`;
}

/**
 * Two boards from one stop: one per side of the street (quay). A stop with one
 * quay is split by destination instead: the first one, and the rest.
 */
export function splitSides(list: Departure[]): Side[] {
  const quays: string[] = [];
  for (const d of list) if (!quays.includes(d.quayId)) quays.push(d.quayId);
  let groups: Departure[][];
  if (quays.length >= 2) {
    groups = [list.filter((d) => d.quayId === quays[0]), list.filter((d) => d.quayId !== quays[0])];
  } else {
    const first = list[0]?.destination;
    groups = [list.filter((d) => d.destination === first), list.filter((d) => d.destination !== first)];
  }
  return groups
    .filter((g) => g.length > 0)
    .map((g, i) => ({ key: `${i}-${g[0].quayId}`, title: sideTitle(g), departures: g }));
}

/** All departures from one stop: two boards side by side, built like the main screen. */
export function StopFull({ board, now, airportBus = false, onClose }: FullProps) {
  const { data, error, departures, showsAirport } = useStop(board, now, airportBus, STOP_FULL_COUNT);
  const sides = splitSides(departures);

  useEffect(() => {
    const id = setTimeout(onClose, STOP_AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const head = (title: string) => (
    <>
      <header className="card-head">
        <h2>{title}</h2>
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
      </header>
      <div className="departures-head" aria-hidden>
        <span>Linje</span>
        <span>Destinasjon</span>
        <span>Avgang</span>
      </div>
    </>
  );

  return (
    <div className="overlay stop-full" role="dialog" aria-modal="true" aria-label={board.title}>
      <header className="overlay-head">
        <h1>
          {board.title}
          {showsAirport && <span className="airport-tag">Flybussen</span>}
        </h1>
        <button type="button" className="pill" onClick={onClose}>
          Lukk
        </button>
      </header>
      <div className="boards stop-boards">
        {!data &&
          !error &&
          [0, 1].map((i) => (
            <SkeletonCard
              key={i}
              labels={['Linje', 'Destinasjon', 'Avgang']}
              label={`Henter avganger fra ${board.title}`}
            />
          ))}
        {(data || error) && sides.length === 0 && (
          <section className="card board">
            {head(board.title)}
            <p className="muted">{error ? 'Fikk ikke hentet avganger' : 'Ingen avganger'}</p>
            <p className="card-foot situations" />
          </section>
        )}
        {sides.map((side) => (
          <section key={side.key} className="card board" aria-label={side.title}>
            {head(side.title)}
            <DepartureRows departures={side.departures} now={now} showsAirport={showsAirport} />
            <p className="card-foot situations">{data ? data.situations.join(' · ') : ''}</p>
          </section>
        ))}
      </div>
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
