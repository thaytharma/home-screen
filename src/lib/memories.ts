import { type CalendarEvent, whoOf } from './calendar';

// "For ett år siden": events on the same date in earlier years. Routine events (the gym,
// a weekly meeting) are left out: only titles that are rare in the calendar are memories.

const MAX_YEARS = 10;
/** A title seen more often than this is routine. */
const ROUTINE_COUNT = 3;
const PER_YEAR = 2;

export type Memory = { years: number; day: string; events: CalendarEvent[] };

const norm = (title: string) => whoOf(title).title.trim().toLowerCase();

/** How often each title is in the calendar. */
export function titleCounts(events: CalendarEvent[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of events) {
    const key = norm(e.title);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

const sameDayIn = (key: string, year: number) => {
  // 29 February in a year without it: the 28th.
  const day = `${year}${key.slice(4)}`;
  return Number.isNaN(Date.parse(day)) || new Date(`${day}T12:00:00Z`).getUTCDate() !== Number(key.slice(8))
    ? `${year}-02-28`
    : day;
};

/** The memories of a day: per earlier year, its rare events that started that day (trips first). */
export function memoriesOn(
  key: string,
  eventsOn: (day: string) => CalendarEvent[],
  counts: Map<string, number>,
): Memory[] {
  const year = Number(key.slice(0, 4));
  const out: Memory[] = [];
  for (let years = 1; years <= MAX_YEARS; years++) {
    const day = sameDayIn(key, year - years);
    const events = eventsOn(day)
      .filter((e) => {
        const who = whoOf(e.title).who;
        if (who === 'mu' || who === 'nor') return false;
        // Only the start day: a stay over several days is one memory, not one per day.
        if ((e.allDay ? e.start : e.start.slice(0, 10)) !== day && !e.trip) return false;
        return e.trip || (counts.get(norm(e.title)) ?? 0) <= ROUTINE_COUNT;
      })
      .sort((a, b) => Number(!!b.trip) - Number(!!a.trip))
      .slice(0, PER_YEAR);
    if (events.length) out.push({ years, day, events });
  }
  return out;
}

export function yearsAgoText(years: number): string {
  return years === 1 ? 'For ett år siden' : `For ${years} år siden`;
}
