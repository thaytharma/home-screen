const ENDPOINT = 'https://api.entur.io/journey-planner/v3/graphql';
const CLIENT_NAME = 'thaytharma-home-screen';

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
};

export type StopDepartures = {
  name: string;
  departures: Departure[];
  situations: string[];
};

type RawCall = {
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
  situations: { summary: { value: string; language: string | null }[] }[];
};

const CALL_FIELDS = `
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
      situations { summary { value language } }`;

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
    estimatedCalls(numberOfDepartures: $n, timeRange: 72000) {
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
      situations { summary { value language } }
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
    }))
    .filter((d) => !hide.has(lineKey(d)));
}

function situationText(calls: RawCall[]): string[] {
  const texts = new Set<string>();
  for (const c of calls) {
    for (const s of c.situations) {
      const nb = s.summary.find((x) => x.language === 'nob' || x.language === 'no') ?? s.summary[0];
      if (nb?.value) texts.add(nb.value);
    }
  }
  return [...texts];
}

async function post(query: string, variables: object, signal?: AbortSignal) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': CLIENT_NAME },
    body: JSON.stringify({ query, variables }),
    signal,
  });
  if (!res.ok) throw new Error(`Entur ${res.status}`);
  return res.json();
}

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
    situations: situationText(calls),
  };
}
