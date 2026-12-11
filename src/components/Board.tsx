import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { type Departure, fetchDepartures } from '../lib/entur';
import { formatDeparture, rollChars, rollDirection } from '../lib/time';
import { SKELETON_DELAY_MS, useAutoClose, useFlip, usePolling, useSkeleton } from '../hooks';
import { isAirportBus, pinAirport, STOP_AUTO_CLOSE_MS, STOP_FULL_COUNT, splitSides } from '../lib/departures';
import { Icon } from './Icon';
import { SkeletonCard, SkeletonRows } from './Skeleton';

type Props = {
  board: BoardConfig;
  now: Date;
  airportBus?: boolean;
  onOpen?: () => void;
  /** The main screen keeps every card on the skeleton until all sections have loaded. */
  skeleton?: boolean;
  /** Called once the first load has data or an error. */
  onSettled?: () => void;
};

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

export function Board({ board, now, airportBus = false, onOpen, skeleton = false, onSettled }: Props) {
  // The list shows as many rows as fit on the screen (see styles.css).
  const { data, error, departures, showsAirport } = useStop(board, now, airportBus, board.departures);
  const settled = Boolean(data || error);
  useEffect(() => {
    if (settled) onSettled?.();
  }, [settled, onSettled]);
  const loading = skeleton || !settled;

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
        {!loading && error && (
          <span className="stale" title={error}>
            Ikke oppdatert
          </span>
        )}
        {(loading || !error) && board.walkMinutes !== undefined && (
          <span className="walk" title="Gåtid hjemmefra">
            <WalkIcon /> {board.walkMinutes} min
          </span>
        )}
      </header>
      {/* The placeholder takes the place of the list, so it gets the full height. */}
      {loading ? (
        <SkeletonRows label={`Henter avganger fra ${board.title}`} />
      ) : (
        <>
          {data && departures.length === 0 && <p className="muted">Ingen avganger</p>}
          <DepartureRows departures={departures} now={now} showsAirport={showsAirport} />
        </>
      )}
      {/* Always there, empty or not, so every card has the same room for rows. */}
      <p className="card-foot situations">{data && !loading ? data.situations.join(' · ') : ''}</p>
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
              <span>
                {!d.realtime && !d.cancelled && <small className="planned">ca.</small>}
                <RollingText text={time} />
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A time that rolls like a counter: only the characters that change slide in, the old ones slide out. */
function RollingText({ text }: { text: string }) {
  const [state, setState] = useState<{ text: string; prev?: string }>({ text });
  if (state.text !== text) setState({ text, prev: state.text });
  const chars = rollChars(state.prev, state.text);
  const dir = state.prev === undefined ? 'down' : rollDirection(state.prev, state.text);
  return (
    <span className="roll">
      <span className="sr-only">{text}</span>
      {chars.map((c, i) => {
        const pos = chars.length - i;
        if (c.prev === undefined) {
          return (
            <span key={pos} className="roll-char" aria-hidden="true">
              {c.char}
            </span>
          );
        }
        return (
          // A new key on each change restarts the animation.
          <span key={`${pos}:${c.prev}>${c.char}`} className={`roll-char roll-${dir}`} aria-hidden="true">
            <span className="roll-in">{c.char}</span>
            {c.prev && <span className="roll-out">{c.prev}</span>}
          </span>
        );
      })}
    </span>
  );
}

type FullProps = {
  board: BoardConfig;
  now: Date;
  airportBus?: boolean;
  onClose: () => void;
  /** Opens the e-scooters near home. */
  onScooters?: () => void;
};

/** All departures from one stop: two boards side by side, built like the main screen. */
export function StopFull({ board, now, airportBus = false, onClose, onScooters }: FullProps) {
  const { data, error, departures, showsAirport } = useStop(board, now, airportBus, STOP_FULL_COUNT);
  const sides = splitSides(departures);
  const phase = useSkeleton(!data && !error, { delay: SKELETON_DELAY_MS });

  useAutoClose(onClose, STOP_AUTO_CLOSE_MS);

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
    </>
  );

  return (
    <section className="overlay stop-full page" aria-label={board.title}>
      <header className="overlay-head">
        {/* The title also goes back to the main screen. */}
        <h1>
          <button type="button" className="title-button" onClick={onClose}>
            {board.title}
            {showsAirport && <span className="airport-tag">Flybussen</span>}
          </button>
        </h1>
        <div className="overlay-actions">
          {onScooters && (
            <button type="button" className="pill round" onClick={onScooters} aria-label="Vis sparkesykler">
              <Icon name="scooter" label="Sparkesykler" />
            </button>
          )}
          <button type="button" className="pill" onClick={onClose}>
            Lukk
          </button>
        </div>
      </header>
      <div className="boards stop-boards">
        {phase !== 'done' &&
          [0, 1].map((i) => (
            <SkeletonCard key={i} hold={phase === 'wait'} label={`Henter avganger fra ${board.title}`} />
          ))}
        {phase === 'done' && sides.length === 0 && (
          <section className="card board">
            {head(board.title)}
            <p className="muted">{error ? 'Fikk ikke hentet avganger' : 'Ingen avganger'}</p>
            <p className="card-foot situations" />
          </section>
        )}
        {phase === 'done' &&
          sides.map((side) => (
            <section key={side.key} className="card board" aria-label={side.title}>
              {head(side.title)}
              <DepartureRows departures={side.departures} now={now} showsAirport={showsAirport} />
              <p className="card-foot situations">{data ? data.situations.join(' · ') : ''}</p>
            </section>
          ))}
      </div>
      <p className="credit">Avganger fra Entur</p>
    </section>
  );
}

// A thin line figure in the text colour.
export function WalkIcon() {
  return (
    <svg className="walk-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="13" cy="4" r="2" />
      <path d="M12 7.5 10.5 13M10.5 13 8.5 17.5 6 21M10.5 13l3 3 1 5M11.8 8.5 8.5 10.5 7 13M11.8 8.5l2.7 2.5 2.5 1" />
    </svg>
  );
}
