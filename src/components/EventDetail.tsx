import { useState } from 'react';
import { useEventWeather, useJourney, useNow, usePlace } from '../hooks';
import {
  ATTENDEE_STATUS,
  type CalendarEvent,
  eventFacts,
  isHomePlace,
  isMaybe,
  mapPlace,
  WHO_LABEL,
  whoOf,
} from '../lib/calendar';
import { type Journey, leaveIn } from '../lib/journey';
import { mapsUrl, type Point, placeLines } from '../lib/places';
import { formatClock } from '../lib/time';
import { symbolIcon, symbolWord, temp, type WeatherPoint, WINDY_MS, windName } from '../lib/weather';
import { EventIcon } from './EventIcon';
import { Icon } from './Icon';
import { MovableMap } from './MovableMap';
import { MapSkeleton } from './PlaceMap';
import { CloseButton } from './CloseButton';
import { MatchView } from './MatchView';
import { MovieView } from './MovieView';
import { TripDetails } from './TripDetails';

type Props = {
  event: CalendarEvent;
  when: string;
  /** Back to the calendar. */
  onClose: () => void;
  /** Straight to the main screen (a tap on the title). */
  onHome: () => void;
  /** In the calendar, in place of the day list (larger screens), not a page of its own. */
  inline?: boolean;
  /** Home, for the trip to the event. */
  home?: Point;
  /** Opens the edit form; none for events that cannot be changed (football, trips). */
  onEdit?: () => void;
};

/** One event: the details, and with a place a big map. The map and the place open Google Maps. */
export function EventDetail({ event, when, onClose, onHome, inline = false, home, onEdit }: Props) {
  const { who, title } = whoOf(event.title);
  // Man Utd matches get no map: the stadium only shows as a detail.
  const location = mapPlace(event) ?? '';
  const { point, done } = usePlace({ ...event, location, geo: location ? event.geo : undefined });
  const url = mapsUrl(location);
  const journey = useJourney(event, home, point);
  const weather = useEventWeather(event, point);
  const facts = eventFacts(event);
  // A match shows the full match view; the plain notes only when ESPN gives nothing.
  const [matchFailed, setMatchFailed] = useState(false);
  const showMatch = !!event.match && !matchFailed;
  if (!location && event.location)
    facts.splice(1, 0, {
      label: 'Sted',
      value: isHomePlace(event.location) ? 'Hjemme' : placeLines(event.location)[0],
    });
  const details = (
    <>
      {(weather || journey) && (
        <div className="event-plan">
          {weather && <EventWeather point={weather} />}
          {journey && <JourneyBlock journey={journey} />}
        </div>
      )}
      {event.tripPage && <TripDetails page={event.tripPage} />}
      {event.movie && <MovieView movie={event.movie} />}
      {event.match && !matchFailed && (
        <MatchView league={event.match.league} id={event.match.id} onFail={() => setMatchFailed(true)} />
      )}
      {event.notes && !showMatch && (
        <div className="event-notes">
          {event.notes
            .trim()
            .split(/\n\s*\n+/)
            .map((para, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed text, never reordered
              <p key={i}>{para}</p>
            ))}
        </div>
      )}
      {event.url && (
        <a className="event-link" href={event.url} target="_blank" rel="noreferrer">
          {event.url.replace(/^https?:\/\/(www\.)?/, '')}
        </a>
      )}
      {event.attendees && (
        <ul className="event-people" aria-label="Deltakere">
          {event.attendees.map((a) => (
            <li key={a.name} className={`att-${a.status}`}>
              <span>{a.name}</span>
              <span className="muted">{ATTENDEE_STATUS[a.status] ?? a.status}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="event-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );

  const subtitle = (
    <p>
      {who && <span className="event-who">{WHO_LABEL[who]}</span>}
      {who && ' · '}
      {when}
      {(isMaybe(event.title) || event.tentative) && ' · kanskje'}
    </p>
  );
  const address = (
    <a className="event-address" href={url} target="_blank" rel="noreferrer">
      <address>
        {placeLines(location).map((l) => (
          <span key={l}>{l}</span>
        ))}
        {event.address && !location.includes(event.address.split(',')[0]) && (
          <span className="muted">{event.address}</span>
        )}
      </address>
      <span className="event-maps">Åpne i Google Maps ›</span>
    </a>
  );

  const editButton = onEdit && (
    <button type="button" className="pill round edit-event" onClick={onEdit}>
      <Icon name="pencil" label="Endre avtalen" />
    </button>
  );

  if (inline) {
    return (
      <section className={`card event-panel who-${who ?? 'other'}`} aria-label={title}>
        <header className="event-panel-head">
          <button type="button" className="pill round" onClick={onClose}>
            <Icon name="chevron-left" label="Tilbake til dagen" />
          </button>
          <div className="event-detail-title">
            <h2>
              <EventIcon event={event} />
              {title}
            </h2>
            {subtitle}
          </div>
          {editButton}
        </header>
        <div className="event-panel-body">
          {location &&
            (point ? (
              <MovableMap
                point={point}
                className="panel"
                href={url}
                label={`${placeLines(location)[0]}, åpne i Google Maps`}
              />
            ) : done ? (
              <div className="place-map panel empty">
                <span className="muted">Fant ikke stedet på kartet</span>
              </div>
            ) : (
              <MapSkeleton className="panel" />
            ))}
          {location && address}
          {details}
        </div>
      </section>
    );
  }

  return (
    <section className={`event-detail page who-${who ?? 'other'}`} aria-label={title}>
      <header className="overlay-head">
        <div className="event-detail-title">
          <h1>
            <button type="button" className="title-button" onClick={onHome}>
              <EventIcon event={event} />
              {title}
            </button>
          </h1>
          {subtitle}
        </div>
        <div className="overlay-actions">
          {editButton}
          <CloseButton onClick={onClose} />
        </div>
      </header>
      {location ? (
        <div className="event-detail-body">
          {point ? (
            <MovableMap
              point={point}
              className="big"
              href={url}
              label={`${placeLines(location)[0]}, åpne i Google Maps`}
            />
          ) : done ? (
            <div className="place-map big empty">
              <span className="muted">Fant ikke stedet på kartet</span>
            </div>
          ) : (
            <MapSkeleton className="big" />
          )}
          <aside className="card event-detail-side">
            {address}
            {details}
          </aside>
        </div>
      ) : (
        <div className="event-detail-body">
          <section className="card event-detail-only">{details}</section>
        </div>
      )}
    </section>
  );
}

const MODE_LABEL: Record<string, string> = {
  bus: 'Buss',
  tram: 'Trikk',
  metro: 'T-bane',
  rail: 'Tog',
  water: 'Båt',
  coach: 'Buss',
};

/** When to leave home: a board row with the leave time, the arrival and the rides as line badges. */
function JourneyBlock({ journey }: { journey: Journey }) {
  const now = useNow(30_000);
  const late = journey.leave.getTime() <= now.getTime();
  const left = leaveIn(journey.leave, now);
  const rides = journey.legs.filter((l) => l.mode !== 'foot');
  return (
    <div className={`event-plan-row journey${late ? ' late' : ''}`}>
      <span className="plan-tile">
        <Icon name={rides.length ? 'bus' : 'footprints'} />
      </span>
      <span className="plan-text">
        <span className="plan-main">
          Dra {formatClock(journey.leave)}
          {left && <span className="journey-in">{left}</span>}
        </span>
        <span className="plan-sub">
          Fram {formatClock(journey.arrive)} · {journey.minutes} min
        </span>
      </span>
      {rides.length > 0 ? (
        <ol className="journey-legs" aria-label="Reisen">
          {rides.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: legs keep their order
            <li key={i} className="journey-ride">
              <span
                className={`line mode-${l.mode}`}
                style={l.colour ? { background: `#${l.colour}`, color: `#${l.textColour ?? 'FFFFFF'}` } : undefined}
                title={MODE_LABEL[l.mode]}
              >
                {l.line ?? MODE_LABEL[l.mode] ?? l.mode}
              </span>
              <span className="journey-stop">{l.from}</span>
            </li>
          ))}
        </ol>
      ) : (
        <span className="journey-walk">Gå hele veien</span>
      )}
    </div>
  );
}

/** The forecast at the place when the event starts: symbol, temperature, words, rain and wind. */
function EventWeather({ point }: { point: WeatherPoint }) {
  const icon = symbolIcon(point.symbol);
  const word = symbolWord(point.symbol);
  // Wind only when you notice it (laber bris, 5.5 m/s, and up); rain only when there is some.
  const parts = [
    word,
    point.precipitation >= 0.1 ? `${point.precipitation.toFixed(1).replace('.', ',')} mm` : null,
    point.wind >= WINDY_MS ? `${windName(point.wind).toLowerCase()} ${Math.round(point.wind)} m/s` : null,
  ].filter(Boolean);
  return (
    <div className="event-plan-row event-weather">
      <span className="plan-tile">{icon && <Icon name={icon} />}</span>
      <span className="plan-text">
        <span className="plan-main">
          <span className="event-weather-temp">{temp(point.temperature)}</span>
          {word && <span className="event-weather-word">{word}</span>}
        </span>
        <span className="plan-sub">{[`Kl. ${formatClock(point.time)}`, ...parts.slice(1)].join(' · ')}</span>
      </span>
    </div>
  );
}
