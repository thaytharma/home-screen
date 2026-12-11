import { type CalendarEvent, eventIcon } from '../lib/calendar';

/** The emoji for the kind of event (birthday, training, doctor), before the title. */
export function EventIcon({ event }: { event: CalendarEvent }) {
  const hit = eventIcon(event);
  return hit ? (
    <span className="event-icon" role="img" aria-label={hit.label}>
      {hit.icon}
    </span>
  ) : null;
}
