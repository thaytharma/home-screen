import { useState } from 'react';
import { usePlace } from '../hooks';
import { ATTENDEE_STATUS, type CalendarEvent, eventFacts, isMaybe, mapPlace, WHO_LABEL, whoOf } from '../lib/calendar';
import { mapsUrl, placeLines } from '../lib/places';
import { EventIcon } from './EventIcon';
import { Icon } from './Icon';
import { MapSkeleton, PlaceMap } from './PlaceMap';
import { CloseButton } from './CloseButton';
import { MatchView } from './MatchView';

type Props = {
  event: CalendarEvent;
  when: string;
  /** Back to the calendar. */
  onClose: () => void;
  /** Straight to the main screen (a tap on the title). */
  onHome: () => void;
  /** In the calendar, in place of the day list (larger screens), not a page of its own. */
  inline?: boolean;
};

/** One event: the details, and with a place a big map. The map and the place open Google Maps. */
export function EventDetail({ event, when, onClose, onHome, inline = false }: Props) {
  const { who, title } = whoOf(event.title);
  // Man Utd matches get no map: the stadium only shows as a detail.
  const location = mapPlace(event) ?? '';
  const { point, done } = usePlace({ ...event, location, geo: location ? event.geo : undefined });
  const url = mapsUrl(location);
  const facts = eventFacts(event);
  // A match shows the full match view; the plain notes only when ESPN gives nothing.
  const [matchFailed, setMatchFailed] = useState(false);
  const showMatch = !!event.match && !matchFailed;
  if (!location && event.location) facts.splice(1, 0, { label: 'Sted', value: placeLines(event.location)[0] });
  const details = (
    <>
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
        </header>
        <div className="event-panel-body">
          {location &&
            (point ? (
              <PlaceMap
                point={point}
                zoom={16}
                className="panel"
                attribution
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
        <CloseButton onClick={onClose} />
      </header>
      {location ? (
        <div className="event-detail-body">
          {point ? (
            <PlaceMap
              point={point}
              zoom={16}
              className="big"
              attribution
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
