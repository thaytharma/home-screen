// The values of the event form (components/EventForm.tsx), and the event they make.
import { addDays, type CalendarEvent, whoOf } from './calendar';
import { type EditWho, type EventInput, osloDayTime, osloIso, tagTitle } from './calendarEdit';

export type Form = {
  who: EditWho | null;
  title: string;
  allDay: boolean;
  fromDay: string;
  fromTime: string;
  toDay: string;
  toTime: string;
  location: string;
  notes: string;
};

export const pad = (n: number) => String(n).padStart(2, '0');

/** A place on one line for the text field: Apple keeps the name and the address on two lines. */
export const placeLine = (location: string | undefined) => (location ?? '').trim().replace(/\s*\n+\s*/g, ', ');

/** The form values for an event, or for a new one on the day (the next hour today, else 18:00). */
export function initial(event: CalendarEvent | undefined, day: string, now = new Date()): Form {
  if (!event) {
    const here = osloDayTime(now.toISOString());
    const hour = here.day === day ? Math.min(Number(here.time.slice(0, 2)) + 1, 23) : 18;
    return {
      who: 'both',
      title: '',
      allDay: false,
      fromDay: day,
      fromTime: `${pad(hour)}:00`,
      toDay: day,
      toTime: `${pad(Math.min(hour + 1, 23))}:${hour + 1 > 23 ? '59' : '00'}`,
      location: '',
      notes: '',
    };
  }
  const { who, title } = whoOf(event.title);
  const base = {
    who: who === 'mu' || who === 'nor' ? null : who,
    title: who ? title : event.title,
    location: placeLine(event.location),
    notes: event.notes ?? '',
  };
  if (event.allDay) {
    const last = addDays(event.end, -1) < event.start ? event.start : addDays(event.end, -1);
    return { ...base, allDay: true, fromDay: event.start, fromTime: '18:00', toDay: last, toTime: '19:00' };
  }
  const from = osloDayTime(event.start);
  const to = osloDayTime(event.end);
  return { ...base, allDay: false, fromDay: from.day, fromTime: from.time, toDay: to.day, toTime: to.time };
}

/** The event fields from the form, or an error text. */
export function formInput(f: Form): EventInput | string {
  const title = f.title.trim();
  if (!title) return 'Skriv en tittel.';
  if (!f.fromDay || !f.toDay || (!f.allDay && (!f.fromTime || !f.toTime))) return 'Velg dag og tid.';
  const location = f.location.trim();
  const notes = f.notes.trim();
  const full = f.who ? tagTitle(f.who, title) : title;
  if (f.allDay) {
    if (f.toDay < f.fromDay) return 'Sluttdagen må være etter startdagen.';
    return { title: full, allDay: true, start: f.fromDay, end: addDays(f.toDay, 1), location, notes };
  }
  const start = osloIso(f.fromDay, f.fromTime);
  const end = osloIso(f.toDay, f.toTime);
  if (end < start) return 'Slutt må være etter start.';
  return { title: full, allDay: false, start, end, location, notes };
}

export function minutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}
