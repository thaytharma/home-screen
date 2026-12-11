import type { CalendarEvent } from './calendar';
import type { Point } from './places';

// The trip from home to an event, from the Entur journey planner (free, no key).

const ENDPOINT = 'https://api.entur.io/journey-planner/v3/graphql';
const CLIENT_NAME = 'thaytharma-home-screen';

/** Only for events in this window: further ahead the plan is only a timetable guess. */
const PLAN_AHEAD_MS = 7 * 24 * 3600_000;
/** Closer than this, the trip is a short walk and adds nothing. */
const MIN_DISTANCE_M = 300;
/** Further than this, it is a trip of its own (a flight), not a bus ride. */
const MAX_DISTANCE_M = 150_000;

export type Leg = {
  mode: string;
  /** Line number, for transit legs. */
  line: string | null;
  colour: string | null;
  textColour: string | null;
  minutes: number;
  /** The stop where the leg starts. */
  from: string;
  to: string;
};

export type Journey = { leave: Date; arrive: Date; minutes: number; legs: Leg[] };

type RawLeg = {
  mode: string;
  duration: number;
  line: { publicCode: string | null; presentation: { colour: string | null; textColour: string | null } | null } | null;
  fromPlace: { name: string | null };
  toPlace: { name: string | null };
};

type RawPattern = { expectedStartTime: string; expectedEndTime: string; duration: number; legs: RawLeg[] };

const QUERY = `query ($from: Location!, $to: Location!, $dateTime: DateTime!) {
  trip(from: $from, to: $to, dateTime: $dateTime, arriveBy: true, numTripPatterns: 4) {
    tripPatterns {
      expectedStartTime
      expectedEndTime
      duration
      legs {
        mode
        duration
        line { publicCode presentation { colour textColour } }
        fromPlace { name }
        toPlace { name }
      }
    }
  }
}`;

/** Metres between two points (haversine). */
export function distance(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** A trip is planned for timed events that have not started, within a week, in bus range. */
export function wantsJourney(event: Pick<CalendarEvent, 'start' | 'allDay'>, home: Point, to: Point, now: Date) {
  if (event.allDay) return false;
  const until = new Date(event.start).getTime() - now.getTime();
  if (until <= 0 || until > PLAN_AHEAD_MS) return false;
  const d = distance(home, to);
  return d >= MIN_DISTANCE_M && d <= MAX_DISTANCE_M;
}

/** The pattern that leaves last but is still on time; walks merge with the next leg's stop name. */
export function pickJourney(patterns: RawPattern[]): Journey | null {
  if (patterns.length === 0) return null;
  const best = patterns.reduce((a, b) => (b.expectedStartTime > a.expectedStartTime ? b : a));
  return {
    leave: new Date(best.expectedStartTime),
    arrive: new Date(best.expectedEndTime),
    minutes: Math.round(best.duration / 60),
    legs: best.legs
      // Entur adds walks of a few seconds between two quays of one stop.
      .filter((l) => l.mode !== 'foot' || l.duration >= 60)
      .map((l) => ({
        mode: l.mode,
        line: l.line?.publicCode ?? null,
        colour: l.line?.presentation?.colour ?? null,
        textColour: l.line?.presentation?.textColour ?? null,
        minutes: Math.max(1, Math.round(l.duration / 60)),
        from: l.fromPlace.name ?? '',
        to: l.toPlace.name ?? '',
      })),
  };
}

export async function fetchJourney(from: Point, to: Point, arriveBy: Date, signal?: AbortSignal) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': CLIENT_NAME },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        from: { coordinates: { latitude: from.lat, longitude: from.lon } },
        to: { coordinates: { latitude: to.lat, longitude: to.lon } },
        dateTime: arriveBy.toISOString(),
      },
    }),
    signal,
  });
  if (!res.ok) throw new Error(`Entur ${res.status}`);
  const json = await res.json();
  return pickJourney(json.data?.trip?.tripPatterns ?? []);
}

/** Further ahead, the clock time alone says enough. */
const COUNTDOWN_MIN = 3 * 60;

/** "om 12 min", "om 1 t 5 min", "nå" when it is time to go, or "" when it is hours away. */
export function leaveIn(leave: Date, now: Date): string {
  const minutes = Math.ceil((leave.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return 'nå';
  if (minutes > COUNTDOWN_MIN) return '';
  if (minutes < 60) return `om ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `om ${h} t ${m} min` : `om ${h} t`;
}
