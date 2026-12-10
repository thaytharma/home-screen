import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import type { Phones } from '../config';
import {
  ATTENDEE_STATUS,
  alarmText,
  type CalendarEvent,
  dateText,
  durationText,
  isMaybe,
  minutesText,
  WHO_LABEL,
  whoOf,
} from '../lib/calendar';
import { mapsUrl, placeLines, sendToPhone } from '../lib/places';
import { PlaceMap, usePlace } from './PlaceMap';

type Props = { event: CalendarEvent; when: string; phones: Phones; onClose: () => void };

type Person = 'thay' | 'gabbie';
const NAME: Record<Person, string> = { thay: 'Thay', gabbie: 'Gabbie' };

type Fact = { label: string; value: string };

/** Every detail the calendar app has, as label and text. Empty ones are left out. */
export function eventFacts(e: CalendarEvent): Fact[] {
  const facts: Fact[] = [{ label: 'Varighet', value: durationText(e) }];
  const add = (label: string, value: string | undefined) => value && facts.push({ label, value });
  add('Gjentas', e.repeat);
  add('Reisetid', e.travelMinutes ? minutesText(e.travelMinutes) : undefined);
  add('Varsel', e.alarms?.map(alarmText).join(', '));
  add(
    'Status',
    [e.tentative && 'Ikke bekreftet', e.free && 'Vises som ledig', e.private && 'Privat'].filter(Boolean).join(' · '),
  );
  add('Kategori', e.categories?.join(', '));
  add('Arrangør', e.organizer);
  add('Tidssone', e.timeZone);
  add('Laget', e.created && dateText(e.created));
  add('Endret', e.modified && e.modified !== e.created ? dateText(e.modified) : undefined);
  return facts;
}

/** One event: the details, and with a place a big map, a QR code and a push to the phone. */
export function EventDetail({ event, when, phones, onClose }: Props) {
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
  // Thay's event goes to Thay, Gabbie's to Gabbie; shared and unmarked ones to both.
  const people: Person[] = (who === 'thay' ? ['thay'] : who === 'gabbie' ? ['gabbie'] : ['thay', 'gabbie']).filter(
    (p): p is Person => Boolean(phones[p as Person]),
  );
  const [sent, setSent] = useState<Record<string, 'sending' | 'sent' | 'failed'>>({});

  const send = (p: Person) => {
    const topic = phones[p];
    if (!topic) return;
    setSent((s) => ({ ...s, [p]: 'sending' }));
    sendToPhone(topic, title, when, event)
      .then(() => setSent((s) => ({ ...s, [p]: 'sent' })))
      .catch(() => setSent((s) => ({ ...s, [p]: 'failed' })));
  };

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
            <PlaceMap point={point} zoom={16} className="big" attribution />
          ) : (
            <div className="place-map big empty">
              <span className="muted">{done ? 'Fant ikke stedet på kartet' : 'Henter kartet …'}</span>
            </div>
          )}
          <aside className="card event-detail-side">
            <address className="event-address">
              {placeLines(location).map((l) => (
                <span key={l}>{l}</span>
              ))}
              {event.address && !location.includes(event.address.split(',')[0]) && (
                <span className="muted">{event.address}</span>
              )}
            </address>
            {details}
            {people.length > 0 && (
              <div className="send-buttons">
                {people.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`pill send who-${p}`}
                    onClick={() => send(p)}
                    disabled={sent[p] === 'sending'}
                  >
                    {sent[p] === 'sent'
                      ? `Sendt til ${NAME[p]}`
                      : sent[p] === 'failed'
                        ? 'Fikk ikke sendt. Prøv igjen'
                        : sent[p] === 'sending'
                          ? 'Sender …'
                          : `Send til ${NAME[p]}`}
                  </button>
                ))}
              </div>
            )}
            <div className="event-qr">
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own SVG from qrcode-generator */}
              <span className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
              <span className="muted">Skann for Google Maps</span>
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
