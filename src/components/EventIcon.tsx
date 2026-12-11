import { type CalendarEvent, DEFAULT_EVENT_ICON, eventIcon } from '../lib/calendar';
import { Icon } from './Icon';

/** The line icon for the kind of event, or a plain calendar. Always there, so titles line up. */
export function EventIcon({ event, className = 'event-icon' }: { event: CalendarEvent; className?: string }) {
  const { icon, label } = eventIcon(event) ?? DEFAULT_EVENT_ICON;
  return <Icon name={icon} className={className} label={label} />;
}
