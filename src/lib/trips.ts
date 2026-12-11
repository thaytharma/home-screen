import { addDays, type CalendarEvent, dayKey, eventIcon, span, type Who, whoOf } from './calendar';

// Trips: an outbound leg from home ("Oslo - Malta", "Oslo (OSL) - Athen (ATH)", "Fly til
// Istanbul", "Fly: AF1775 fra OSL til CDG") up to the next leg back home. Each trip becomes
// one all-day event over its days, with its legs and stays listed in the notes.

const TRIPS_URL = 'https://tharmapalan.com/trips/';
const HOME = /^(oslo|osl|gardermoen|oslo-gardermoen|torp|trf|norge)$/i;
/** A return later than this is a later trip: the first one had no leg back in the calendar. */
const MAX_TRIP_DAYS = 45;
/** Outbound legs this close to the first one are the same departure (a connection, a copy). */
const SAME_DEPARTURE_MS = 6 * 3600_000;

type Leg = { event: CalendarEvent; who: Who | null; from: string | null; to: string; at: number };

const clean = (place: string) => place.replace(/\s*\([A-Z]{3}\)\s*$/, '').trim();
const isCode = (place: string) => /^[A-Z]{3}$/.test(place);
const isHome = (place: string) => HOME.test(place.trim());
// "Fly til Istanbul" has no from: it is a leg out unless it goes home.
const isOut = (l: Leg) => !isHome(l.to) && (l.from === null || isHome(l.from));
const isBack = (l: Leg) => isHome(l.to) && (l.from === null || !isHome(l.from));

// Airport codes in flight titles ("Fly: KL1200 fra OSL til AMS"), as place names.
const AIRPORTS: Record<string, string> = {
  AGP: 'Malaga',
  AMS: 'Amsterdam',
  ATH: 'Athen',
  BGO: 'Bergen',
  BOD: 'Bordeaux',
  BOO: 'Bodø',
  CDG: 'Paris',
  CPH: 'København',
  IST: 'Istanbul',
  LHR: 'London',
  LIS: 'Lisboa',
  NTE: 'Nantes',
  OPO: 'Porto',
  SVG: 'Stavanger',
  TOS: 'Tromsø',
  TRD: 'Trondheim',
};
const placeName = (place: string) => AIRPORTS[place] ?? place;

/** From and to of a travel leg, from its title. Null: not a leg. */
export function parseLeg(title: string): { from: string | null; to: string } | null {
  const flight = /\bfra ([A-Z]{3}) til ([A-Z]{3})\b/.exec(title);
  if (flight) return { from: flight[1], to: flight[2] };
  const flyTo = /^\s*fly til ([^@,]+?)\s*$/i.exec(title);
  if (flyTo) return { from: null, to: flyTo[1] };
  // "Oslo-Gardermoen (OSL) - Stavanger (SVG)": split on the spaced dash when there is one.
  const parts = title.includes(' - ') ? title.split(' - ') : title.split('-');
  if (parts.length !== 2) return null;
  const [from, to] = parts.map(clean);
  const place = /^[A-ZÆØÅ][\wæøåÆØÅ.-]*( [A-ZÆØÅ][\wæøåÆØÅ.-]*)*$/;
  if (!place.test(from) || !place.test(to)) return null;
  return { from, to };
}

const fits = (a: Who | null, b: Who | null) => a === b || !a || !b || a === 'both' || b === 'both';

function legsOf(events: CalendarEvent[]): Leg[] {
  const legs: Leg[] = [];
  for (const event of events) {
    if (event.allDay) continue;
    const { who, title } = whoOf(event.title);
    if (who === 'mu' || who === 'nor') continue;
    // Without a name tag, only a booking ("Oslo (OSL) - Athen (ATH)", "fra OSL til CDG") is a
    // leg: an untagged "Brasil-Japan" is a match.
    if (!who && !/\([A-Z]{3}\)|\b[A-Z]{3} til [A-Z]{3}\b/.test(title)) continue;
    const leg = parseLeg(title);
    if (leg) legs.push({ event, who, ...leg, at: new Date(event.start).getTime() });
  }
  return legs.sort((a, b) => a.at - b.at);
}

const TAG: Record<string, string> = { thay: 'T: ', gabbie: 'G: ', both: 'T&G: ' };
const when = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Oslo',
});
const date = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayText = (key: string) => date.format(new Date(`${key}T12:00:00Z`));

/** The travel events in a trip, as note lines: legs with their time, stays with their dates. */
function tripNotes(events: CalendarEvent[], who: Who | null, first: string, last: string): string {
  const lines: string[] = [];
  for (const e of events) {
    const w = whoOf(e.title);
    if (!fits(who, w.who) || w.who === 'mu' || w.who === 'nor') continue;
    const icon = eventIcon(e)?.icon;
    const leg = !e.allDay && parseLeg(w.title) && (w.who || /\([A-Z]{3}\)/.test(w.title));
    if (icon !== 'luggage' && icon !== 'plane' && !leg) continue;
    const [a, b] = span(e);
    if (b < first || a > last) continue;
    lines.push(
      e.allDay
        ? `${a === b ? dayText(a) : `${dayText(a)} – ${dayText(b)}`}: ${w.title}`
        : `${when.format(new Date(e.start))}: ${w.title}`,
    );
  }
  return lines.join('\n');
}

/** The trips in the calendar, as all-day events with trip set. */
export function findTrips(events: CalendarEvent[]): CalendarEvent[] {
  const legs = legsOf(events);
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start));
  const trips: CalendarEvent[] = [];
  const taken: { from: number; to: number; who: Who | null }[] = [];
  for (const [i, out] of legs.entries()) {
    if (!isOut(out)) continue;
    // A second person on the same trip, or a connection: already part of a trip.
    if (taken.some((t) => fits(t.who, out.who) && out.at >= t.from && out.at <= t.to)) continue;
    // The trip ends with the next leg home. A new leg out first means this trip has no
    // leg home in the calendar (a one-way trip), so it is left out.
    const later = legs.slice(i + 1).filter((l) => fits(out.who, l.who) && l.at - out.at < MAX_TRIP_DAYS * 864e5);
    const end = later.find((l) => isBack(l) || (isOut(l) && l.at - out.at >= SAME_DEPARTURE_MS));
    if (!end || !isBack(end)) continue;
    // The name: the end of the chain of legs out (Oslo-Paris, Paris-Lima: Lima), a place
    // name before an airport code.
    let to = out.to;
    for (const l of later) {
      if (l.at - out.at >= SAME_DEPARTURE_MS || l === end) break;
      if (l.from !== null && clean(l.from) === clean(to)) to = l.to;
    }
    // A typed name ("Fly til Frankrike") beats an airport code from a booking.
    const names = [to, ...later.filter((l) => l.at - out.at < SAME_DEPARTURE_MS && isOut(l)).map((l) => l.to)].map(
      clean,
    );
    const name = names.find((n) => !isCode(n)) ?? placeName(names[0]);
    // The trip belongs to the one who left (a "T&G" leg home may end Gabbie's longer trip).
    // Untagged legs are bookings for both of us.
    const who = out.who ?? end.who ?? 'both';
    const first = dayKey(new Date(out.event.start));
    const last = dayKey(new Date(end.event.end));
    trips.push({
      id: `trip-${out.event.id}`,
      title: `${TAG[who]}${name}`,
      url: TRIPS_URL,
      start: first,
      end: addDays(last, 1),
      allDay: true,
      notes: tripNotes(sorted, who, first, last),
      trip: true,
    });
    taken.push({ from: out.at, to: end.at, who });
  }
  return trips;
}

/** "dag 3 av 12" on a day of the trip. */
export function tripDayText(trip: CalendarEvent, day: string): string {
  const [first, last] = span(trip);
  const n = (key: string) => Math.round((Date.parse(key) - Date.parse(first)) / 864e5) + 1;
  return `dag ${n(day)} av ${n(last)}`;
}

/** "i morgen", "om 23 dager". */
export function untilText(start: string, today: string): string {
  const days = Math.round((Date.parse(start) - Date.parse(today)) / 864e5);
  return days === 1 ? 'i morgen' : `om ${days} dager`;
}

// The trip pages on tharmapalan.com/trips (built by personal-trips as trips.json). A calendar
// trip on the same days gets the page's name and link. A page trip with no legs in the
// calendar (older trips) becomes a trip of its own, so its days and memories show it too.

export type TripLeg = {
  date: string;
  mode: 'flight' | 'train' | 'car';
  from: string;
  to: string;
  carrier?: string;
  number?: string;
  departs?: string;
  arrives?: string;
};

export type TripPage = {
  title: string;
  url: string;
  start: string;
  end: string;
  countries?: string[];
  stops?: { name: string; nights: number }[];
  legs?: TripLeg[];
};

const PAGES_URL = '/trips/trips.json';
const PAGES_KEY = 'home-screen:trip-pages';

// One list for the whole page, kept as the same array while it does not change,
// so the calendar indexes built on it can be reused.
let pagesNow: TripPage[] | null = null;

export function savedTripPages(): TripPage[] {
  if (pagesNow) return pagesNow;
  try {
    const list = JSON.parse(localStorage.getItem(PAGES_KEY) ?? '[]');
    pagesNow = Array.isArray(list) ? list : [];
  } catch {
    pagesNow = [];
  }
  return pagesNow;
}

export async function fetchTripPages(signal?: AbortSignal): Promise<TripPage[]> {
  const res = await fetch(PAGES_URL, { signal, cache: 'no-cache' });
  if (!res.ok) throw new Error(`trips.json ${res.status}`);
  const list = (await res.json()) as TripPage[];
  const pages = list.filter((p) => p && p.title && p.url && /^\d{4}-\d{2}-\d{2}$/.test(p.start) && p.end >= p.start);
  const text = JSON.stringify(pages);
  if (pagesNow && JSON.stringify(pagesNow) === text) return pagesNow;
  pagesNow = pages;
  try {
    localStorage.setItem(PAGES_KEY, text);
  } catch {
    // Full storage: the list is only kept for the next start.
  }
  return pages;
}

/** "Sri Lanka 2023" → "Sri Lanka". */
const pageName = (title: string) => title.replace(/\s+\d{4}$/, '');

/** The calendar trips with their page name and link, and the page trips the calendar has no legs for. */
export function linkTrips(found: CalendarEvent[], pages: TripPage[]): CalendarEvent[] {
  const used = new Set<TripPage>();
  const linked = found.map((t) => {
    const [first, last] = span(t);
    const page = pages.find((p) => p.start <= last && p.end >= first);
    if (!page) return t;
    used.add(page);
    const tag = /^(T|G|T&G): /.exec(t.title)?.[0] ?? TAG.both;
    return { ...t, title: `${tag}${pageName(page.title)}`, url: page.url, tripPage: page };
  });
  const extra = pages
    .filter((p) => !used.has(p))
    .map(
      (p): CalendarEvent => ({
        id: `trip-page-${p.url}`,
        title: `${TAG.both}${pageName(p.title)}`,
        url: p.url,
        start: p.start,
        end: addDays(p.end, 1),
        allDay: true,
        trip: true,
        tripPage: p,
      }),
    );
  return [...linked, ...extra];
}
