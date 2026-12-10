// Turns an iCalendar feed into a plain list of events in a time window, with
// repeating events expanded. Runs in the calendar job, not in the browser.
import ICAL from 'ical.js';
import type { CalendarEvent } from './calendar';

const MAX_STEPS = 50_000;

function toEvent(item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, id: string): CalendarEvent {
  const allDay = start.isDate;
  let endText: string;
  if (allDay) {
    const fixed = end.compare(start) > 0 ? end : start.clone();
    if (fixed === start || fixed.compare(start) === 0) fixed.adjust(1, 0, 0, 0);
    endText = fixed.toString();
  } else {
    endText = end.toJSDate().toISOString();
  }
  return {
    id,
    title: item.summary?.trim() || '(uten tittel)',
    start: allDay ? start.toString() : start.toJSDate().toISOString(),
    end: endText,
    allDay,
    ...(item.location?.trim() ? { location: item.location.trim() } : {}),
  };
}

function cancelled(item: ICAL.Event): boolean {
  return String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';
}

export function parseIcs(text: string, from: Date, to: Date): CalendarEvent[] {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const vevents = root.getAllSubcomponents('vevent');
  const exceptions = vevents.filter((v) => v.hasProperty('recurrence-id'));
  const events: CalendarEvent[] = [];

  for (const v of vevents.filter((c) => !c.hasProperty('recurrence-id'))) {
    const event = new ICAL.Event(v);
    for (const ex of exceptions) {
      if (ex.getFirstPropertyValue('uid') === event.uid) event.relateException(ex);
    }

    if (!event.isRecurring()) {
      if (cancelled(event)) continue;
      if (event.startDate.toJSDate() < to && event.endDate.toJSDate() > from) {
        events.push(toEvent(event, event.startDate, event.endDate, event.uid));
      }
      continue;
    }

    const it = event.iterator();
    for (let next = it.next(), steps = 0; next && steps < MAX_STEPS; next = it.next(), steps++) {
      const d = event.getOccurrenceDetails(next);
      if (d.startDate.toJSDate() >= to) break;
      if (d.endDate.toJSDate() <= from || cancelled(d.item)) continue;
      events.push(toEvent(d.item, d.startDate, d.endDate, `${event.uid}-${next.toString()}`));
    }
  }

  return events.sort((a, b) => a.start.localeCompare(b.start));
}
