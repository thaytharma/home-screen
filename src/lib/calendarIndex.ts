import { type CalendarEvent, eventsByDay, peopleByDay } from './calendar';
import { titleCounts } from './memories';
import { findTrips, linkTrips, type TripPage } from './trips';

// The calendar view builds indexes over years of events. They are kept here, keyed on
// the input arrays, so opening the view again (or after the prefetch) reuses them
// instead of rebuilding them on the slow wall iPad.

function byArg<A extends object, R>(fn: (a: A) => R): (a: A) => R {
  const cache = new WeakMap<A, R>();
  return (a) => {
    if (cache.has(a)) return cache.get(a) as R;
    const r = fn(a);
    cache.set(a, r);
    return r;
  };
}

export const daysIndex = byArg(eventsByDay);
export const peopleIndex = byArg(peopleByDay);
export const countsIndex = byArg(titleCounts);

let last: { past: CalendarEvent[]; recent: CalendarEvent[]; pages: TripPage[]; out: CalendarEvent[] } | null = null;

/** All events (past and recent) with the trips added. The same array while the inputs are the same. */
export function allWithTrips(past: CalendarEvent[], recent: CalendarEvent[], pages: TripPage[]): CalendarEvent[] {
  if (last && last.past === past && last.recent === recent && last.pages === pages) return last.out;
  const all = past.length ? [...past, ...recent] : recent;
  const out = [...all, ...linkTrips(findTrips(all), all.length ? pages : [])];
  last = { past, recent, pages, out };
  return out;
}

/** Build the indexes ahead of time, so the calendar opens at once. */
export function warmCalendar(past: CalendarEvent[], recent: CalendarEvent[], pages: TripPage[]): void {
  const events = allWithTrips(past, recent, pages);
  daysIndex(events);
  peopleIndex(events);
  countsIndex(events);
}
