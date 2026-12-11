import { type CalendarEvent, eventIcon } from '../lib/calendar';
import { Icon } from './Icon';

/** The line icon for the kind of event (birthday, training, doctor, travel), before the title. */
export function EventIcon({ event }: { event: CalendarEvent }) {
  const hit = eventIcon(event);
  return hit ? <Icon name={hit.icon} className="event-icon" label={hit.label} /> : null;
}
