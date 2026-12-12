import { enturPost, JOURNEY_PLANNER } from './enturClient';

export type Departure = {
  id: string;
  line: string;
  destination: string;
  quayId: string;
  platform: string | null;
  mode: string;
  colour: string | null;
  textColour: string | null;
  aimed: Date;
  expected: Date;
  realtime: boolean;
  cancelled: boolean;
  /** The trip (service journey) and its service date, for the trip view. */
  journeyId: string;
  date: string;
};

/** A Ruter notice: the short summary for the boards, the long text for the stop view. */
export type Situation = { summary: string; description?: string };

export type StopDepartures = {
  name: string;
  departures: Departure[];
  situations: Situation[];
};

type RawText = { value: string; language: string | null }[];

type RawCall = {
  date?: string;
  aimedDepartureTime: string;
  expectedDepartureTime: string;
  realtime: boolean;
  cancellation: boolean;
  destinationDisplay: { frontText: string } | null;
  quay: { id: string; publicCode: string | null };
  serviceJourney: {
    id: string;
    line: {
      publicCode: string;
      transportMode: string;
      presentation: { colour: string | null; textColour: string | null } | null;
    };
  };
  situations: { summary: RawText; description?: RawText }[];
};

const CALL_FIELDS = `
      date
      aimedDepartureTime
      expectedDepartureTime
      realtime
      cancellation
      destinationDisplay { frontText }
      quay { id publicCode }
      serviceJourney {
        id
        line { publicCode transportMode presentation { colour textColour } }
      }
      situations { summary { value language } description { value language } }`;

// One side of the street: ask the quays, not the whole stop.
const QUAY_QUERY = `query ($ids: [String]!, $n: Int!) {
  quays(ids: $ids) {
    stopPlace { name }
    estimatedCalls(numberOfDepartures: $n, timeRange: 72000) {${CALL_FIELDS}
    }
  }
}`;

const QUERY = `query ($id: String!, $n: Int!) {
  stopPlace(id: $id) {
    name
    estimatedCalls(numberOfDepartures: $n, timeRange: 72000) {${CALL_FIELDS}
    }
  }
}`;

// Same key format as mon.ruter.no, trimmed because Ruter sometimes adds a space.
export function lineKey(d: Pick<Departure, 'quayId' | 'line' | 'destination'>): string {
  return `${d.quayId}-${d.line}-${d.destination.trim()}`;
}

export function parseCalls(calls: RawCall[], hidden: string[] = []): Departure[] {
  const hide = new Set(hidden.map((h) => h.trim()));
  return calls
    .map((c) => ({
      id: `${c.serviceJourney.id}-${c.aimedDepartureTime}`,
      line: c.serviceJourney.line.publicCode,
      destination: (c.destinationDisplay?.frontText ?? '').trim(),
      quayId: c.quay.id,
      platform: c.quay.publicCode,
      mode: c.serviceJourney.line.transportMode,
      colour: c.serviceJourney.line.presentation?.colour ?? null,
      textColour: c.serviceJourney.line.presentation?.textColour ?? null,
      aimed: new Date(c.aimedDepartureTime),
      expected: new Date(c.expectedDepartureTime),
      realtime: c.realtime,
      cancelled: c.cancellation,
      journeyId: c.serviceJourney.id,
      date: c.date ?? c.aimedDepartureTime.slice(0, 10),
    }))
    .filter((d) => !hide.has(lineKey(d)));
}

const norwegian = (t: RawText | undefined) =>
  (t?.find((x) => x.language === 'nob' || x.language === 'no') ?? t?.[0])?.value?.trim() || undefined;

export function situationList(calls: Pick<RawCall, 'situations'>[]): Situation[] {
  const out = new Map<string, Situation>();
  for (const c of calls) {
    for (const s of c.situations) {
      const summary = norwegian(s.summary);
      if (!summary || out.has(summary)) continue;
      const description = norwegian(s.description);
      out.set(summary, description && description !== summary ? { summary, description } : { summary });
    }
  }
  return [...out.values()];
}

// biome-ignore lint/suspicious/noExplicitAny: the two queries give different shapes, checked below.
const post = (query: string, variables: object, signal?: AbortSignal) =>
  enturPost<any>(JOURNEY_PLANNER, query, variables, signal);

type Options = { hidden?: string[]; quayIds?: string[]; signal?: AbortSignal };

export async function fetchDepartures(
  stopPlaceId: string,
  count: number,
  { hidden = [], quayIds, signal }: Options = {},
): Promise<StopDepartures> {
  // Ask for extra so the list stays full after hidden lines are removed.
  const n = count + hidden.length * 4;
  let name: string;
  let calls: RawCall[];
  if (quayIds?.length) {
    const json = await post(QUAY_QUERY, { ids: quayIds, n }, signal);
    const quays: { stopPlace: { name: string } | null; estimatedCalls: RawCall[] }[] = json.data?.quays ?? [];
    if (quays.length === 0) throw new Error('Fant ikke holdeplassen');
    name = quays[0].stopPlace?.name ?? '';
    calls = quays
      .flatMap((q) => q.estimatedCalls)
      .sort((a, b) => a.expectedDepartureTime.localeCompare(b.expectedDepartureTime));
  } else {
    const json = await post(QUERY, { id: stopPlaceId, n }, signal);
    const stop = json.data?.stopPlace;
    if (!stop) throw new Error('Fant ikke holdeplassen');
    name = stop.name;
    calls = stop.estimatedCalls;
  }
  return {
    name,
    departures: parseCalls(calls, hidden).slice(0, count),
    situations: situationList(calls),
  };
}

const LAST_QUERY = `query ($id: String!, $n: Int!, $range: Int!) {
  stopPlace(id: $id) {
    estimatedCalls(numberOfDepartures: $n, timeRange: $range) {${CALL_FIELDS}
    }
  }
}`;

const LAST_QUAY_QUERY = `query ($ids: [String]!, $n: Int!, $range: Int!) {
  quays(ids: $ids) {
    estimatedCalls(numberOfDepartures: $n, timeRange: $range) {${CALL_FIELDS}
    }
  }
}`;

/** The service night ends at 04:00: the next 04:00 after now. */
export function nightEnd(now: Date): Date {
  const end = new Date(now);
  end.setHours(4, 0, 0, 0);
  if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
  return end;
}

/** The last bus (not cancelled, not hidden) before the night ends, or null when none is left. */
export function lastDeparture(list: Departure[], end: Date): Departure | null {
  let last: Departure | null = null;
  for (const d of list) {
    if (d.cancelled || d.expected.getTime() > end.getTime()) continue;
    if (!last || d.expected.getTime() > last.expected.getTime()) last = d;
  }
  return last;
}

/** The last departure tonight from the stop (or its quays). */
export async function fetchLastDeparture(
  stopPlaceId: string,
  now: Date,
  { hidden = [], quayIds, signal }: Options = {},
): Promise<Departure | null> {
  const end = nightEnd(now);
  const range = Math.max(60, Math.round((end.getTime() - now.getTime()) / 1000));
  const n = 300;
  let calls: RawCall[];
  if (quayIds?.length) {
    const json = await post(LAST_QUAY_QUERY, { ids: quayIds, n, range }, signal);
    calls = (json.data?.quays ?? []).flatMap((q: { estimatedCalls: RawCall[] }) => q.estimatedCalls);
  } else {
    const json = await post(LAST_QUERY, { id: stopPlaceId, n, range }, signal);
    calls = json.data?.stopPlace?.estimatedCalls ?? [];
  }
  return lastDeparture(parseCalls(calls, hidden), end);
}

export type TripStop = {
  quayId: string;
  name: string;
  /** Arrival at the stop (the departure time for the first stop). */
  expected: Date;
  aimed: Date;
  cancelled: boolean;
};

const TRIP_QUERY = `query ($id: String!, $date: Date) {
  serviceJourney(id: $id) {
    estimatedCalls(date: $date) {
      quay { id name }
      aimedArrivalTime
      expectedArrivalTime
      aimedDepartureTime
      expectedDepartureTime
      cancellation
    }
  }
}`;

type RawTripCall = {
  quay: { id: string; name: string } | null;
  aimedArrivalTime: string | null;
  expectedArrivalTime: string | null;
  aimedDepartureTime: string | null;
  expectedDepartureTime: string | null;
  cancellation: boolean;
};

export function parseTrip(calls: RawTripCall[]): TripStop[] {
  return calls
    .filter((c) => c.quay)
    .map((c) => ({
      quayId: c.quay?.id ?? '',
      name: c.quay?.name ?? '',
      expected: new Date((c.expectedArrivalTime ?? c.expectedDepartureTime) as string),
      aimed: new Date((c.aimedArrivalTime ?? c.aimedDepartureTime) as string),
      cancelled: c.cancellation,
    }));
}

/** Every stop of one trip, with live times. */
export async function fetchTrip(journeyId: string, date: string, signal?: AbortSignal): Promise<TripStop[]> {
  const json = await post(TRIP_QUERY, { id: journeyId, date }, signal);
  const calls: RawTripCall[] | undefined = json.data?.serviceJourney?.estimatedCalls;
  if (!calls) throw new Error('Fant ikke turen');
  return parseTrip(calls);
}
