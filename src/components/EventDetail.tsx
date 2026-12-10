import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { usePlace } from '../hooks';
import { ATTENDEE_STATUS, type CalendarEvent, eventFacts, isMaybe, WHO_LABEL, whoOf } from '../lib/calendar';
import { mapsUrl, placeLines } from '../lib/places';
import { PlaceMap } from './PlaceMap';

type Props = { event: CalendarEvent; when: string; onClose: () => void };

/** One event: the details, and with a place a big map and a QR code. The map and the place open Google Maps. */
export function EventDetail({ event, when, onClose }: Props) {
  const { who, title } = whoOf(event.title);
  const { point, done } = usePlace(event);
  const location = event.location ?? '';
  const url = mapsUrl(location);
  const qr = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [url]);
  const facts = eventFacts(event);
  const details = (
    <>
      {event.notes && <p className="event-notes">{event.notes}</p>}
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

  return (
    <div className={`event-detail who-${who ?? 'other'}`} role="dialog" aria-modal="true" aria-label={title}>
      <header className="overlay-head">
        <div className="event-detail-title">
          <h1>{title}</h1>
          <p>
            {who && <span className="event-who">{WHO_LABEL[who]}</span>}
            {who && ' · '}
            {when}
            {(isMaybe(event.title) || event.tentative) && ' · kanskje'}
          </p>
        </div>
        <button type="button" className="pill" onClick={onClose}>
          Tilbake
        </button>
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
          ) : (
            <div className="place-map big empty">
              <span className="muted">{done ? 'Fant ikke stedet på kartet' : 'Henter kartet …'}</span>
            </div>
          )}
          <aside className="card event-detail-side">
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
            {details}
            <div className="event-qr">
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own SVG from qrcode-generator */}
              <span className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
              <span className="muted">Skann for å åpne på mobilen</span>
            </div>
          </aside>
        </div>
      ) : (
        <div className="event-detail-body">
          <section className="card event-detail-only">{details}</section>
        </div>
      )}
    </div>
  );
}
