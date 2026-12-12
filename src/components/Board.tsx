import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardConfig } from '../config';
import { refresh } from '../config';
import { type Departure, fetchDepartures, fetchLastDeparture, type Situation } from '../lib/entur';
import { formatClock, formatDeparture, rollChars, rollDirection } from '../lib/time';
import { SKELETON_DELAY_MS, useAutoClose, useFlip, usePolling, useSkeleton } from '../hooks';
import {
  DELAY_SHOWN_MIN,
  delayMinutes,
  isAirportBus,
  isLate,
  leaveText,
  pinAirport,
  reach,
  STOP_AUTO_CLOSE_MS,
  STOP_FULL_COUNT,
  splitSides,
} from '../lib/departures';
import { TripView } from './TripView';
import { Icon } from './Icon';
import { SkeletonCard, SkeletonRows } from './Skeleton';
import { CloseButton } from './CloseButton';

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
  // The last bus tonight: only asked for in the evening (a longer time range), else no request.
  const loadLast = useCallback(
    (signal: AbortSignal) => {
      const at = new Date();
      return isLate(at)
        ? fetchLastDeparture(board.stopPlaceId, at, { hidden, quayIds: board.quayIds, signal })
        : Promise.resolve(null);
    },
    [board.stopPlaceId, board.quayIds, hidden],
  );
  const lastPoll = usePolling(loadLast, LAST_POLL_MS);
  // Drop departures that have left since the last fetch.
  const upcoming = data?.departures.filter((d) => d.expected.getTime() > now.getTime() - 30_000) ?? [];
  // On a Flybussen day the next two airport buses go first, so they never fall off the list.
  const departures = showsAirport ? pinAirport(upcoming) : upcoming;
  const late = isLate(now) && lastPoll.updated !== null;
  const last = lastPoll.data && lastPoll.data.expected.getTime() > now.getTime() - 30_000 ? lastPoll.data : null;
  const lastText = !late ? '' : last ? `Siste avgang ${formatClock(last.expected)}` : 'Siste avgang har gått';
  return { data, error, departures, showsAirport, lastText };
}

const LAST_POLL_MS = 5 * 60_000;

/** The footer line: the last bus in the evening, then the short Ruter notices. */
const footText = (lastText: string, situations: Situation[] = []) =>
  [lastText, ...situations.map((x) => x.summary)].filter(Boolean).join(' · ');

// Memoised: opening or closing a view renders the app again, but the cards behind it need not.
export const Board = memo(function Board({
  board,
  now,
  airportBus = false,
  onOpen,
  skeleton = false,
  onSettled,
}: Props) {
  // The list shows as many rows as fit on the screen (see styles.css).
  const { data, error, departures, showsAirport, lastText } = useStop(board, now, airportBus, board.departures);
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
          <DepartureRows
            departures={departures}
            now={now}
            showsAirport={showsAirport}
            walkMinutes={board.walkMinutes}
          />
        </>
      )}
      {/* Always there, empty or not, so every card has the same room for rows. */}
      <p className="card-foot situations">{data && !loading ? footText(lastText, data.situations) : ''}</p>
    </section>
  );
});

type RowsProps = {
  departures: Departure[];
  now: Date;
  showsAirport: boolean;
  /** Walk from home: buses you cannot reach are dimmed, the next one gets "Gå om 3 min". */
  walkMinutes?: number;
  /** Stop view: a tap on a row opens the trip with all its stops. */
  onTrip?: (d: Departure) => void;
};

function DepartureRows({ departures, now, showsAirport, walkMinutes, onTrip }: RowsProps) {
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  const { missed, next } = reach(departures, walkMinutes, now);
  return (
    <ol className="departures" ref={list}>
      {departures.map((d) => {
        const time = d.cancelled ? 'Innstilt' : formatDeparture(d.expected, now);
        const delay = delayMinutes(d);
        const cells = (
          <>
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
                {delay >= DELAY_SHOWN_MIN && <small className="delay">+{delay}</small>}
                <RollingText text={time} />
              </span>
              {d.cancelled && <s className="aimed">{formatClock(d.aimed)}</s>}
              {next?.id === d.id && <span className="aimed leave">{leaveText(next.leaveIn)}</span>}
            </span>
          </>
        );
        const className = [
          d.cancelled ? 'cancelled' : '',
          showsAirport && isAirportBus(d) ? 'airport' : '',
          missed.has(d.id) ? 'missed' : '',
          next?.id === d.id ? 'next' : '',
          onTrip ? 'trip-row' : '',
        ].join(' ');
        return (
          <li key={d.id} data-key={d.id} className={className}>
            {onTrip ? (
              // Safari 12 ignores grid on a button, so the row layout is on the inner span.
              <button
                type="button"
                className="dep-open"
                onClick={() => onTrip(d)}
                aria-label={`Linje ${d.line} mot ${d.destination}, ${time}. Vis stoppene`}
              >
                <span className="dep-row">{cells}</span>
              </button>
            ) : (
              cells
            )}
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
  const { data, error, departures, showsAirport, lastText } = useStop(board, now, airportBus, STOP_FULL_COUNT);
  const sides = splitSides(departures);
  const phase = useSkeleton(!data && !error, { delay: SKELETON_DELAY_MS });
  // A tapped row: its trip with every stop, in place of the boards.
  const [trip, setTrip] = useState<Departure | null>(null);
  const situations = data?.situations ?? [];

  useAutoClose(onClose, STOP_AUTO_CLOSE_MS, trip);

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
          <CloseButton onClick={onClose} />
        </div>
      </header>
      <div className={`boards stop-boards${trip ? ' trip-open' : ''}`}>
        {trip && <TripView departure={trip} now={now} onBack={() => setTrip(null)} />}
        {!trip &&
          phase !== 'done' &&
          [0, 1].map((i) => (
            <SkeletonCard key={i} hold={phase === 'wait'} label={`Henter avganger fra ${board.title}`} />
          ))}
        {!trip && phase === 'done' && sides.length === 0 && (
          <section className="card board">
            {head(board.title)}
            <p className="muted">{error ? 'Fikk ikke hentet avganger' : 'Ingen avganger'}</p>
            <p className="card-foot situations" />
          </section>
        )}
        {!trip &&
          phase === 'done' &&
          sides.map((side) => (
            <section key={side.key} className="card board" aria-label={side.title}>
              {head(side.title)}
              <DepartureRows
                departures={side.departures}
                now={now}
                showsAirport={showsAirport}
                walkMinutes={board.walkMinutes}
                onTrip={setTrip}
              />
              {/* The notices have their full text under the boards; here only the last bus. */}
              <p className="card-foot situations">{lastText}</p>
            </section>
          ))}
      </div>
      {!trip && situations.length > 0 && (
        <section className="card notices" aria-label="Meldinger fra Ruter">
          {situations.map((x) => (
            <div key={x.summary} className="notice">
              <Icon name="siren" className="notice-icon" />
              <p>
                <strong>{x.summary}</strong>
                {x.description && <span>{x.description}</span>}
              </p>
            </div>
          ))}
        </section>
      )}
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
