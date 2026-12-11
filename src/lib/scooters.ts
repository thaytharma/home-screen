// E-scooters near home from Entur's open Mobility API (GBFS from Voi, Ryde and Bolt).
// Free, no key; the ET-Client-Name header names the app like the journey planner.
import type { Point } from './places';
import { DIRECTIONS } from './weather';

const ENDPOINT = 'https://api.entur.io/mobility/v2/graphql';
const CLIENT_NAME = 'thaytharma-home-screen';
/** How far from home to look, in metres, at the start. */
export const SCOOTER_RANGE_M = 250;

/** The zoom buttons step the range from 100 m to 1 km, 50 m a tap. */
export const SCOOTER_RANGE_MIN_M = 100;
export const SCOOTER_RANGE_MAX_M = 1000;
export const SCOOTER_RANGE_STEP_M = 50;

/** The map zoom that shows the range: 250 m is z16, each doubling one step out. Fractional. */
export function scooterZoom(range: number): number {
  return 16 - Math.log2(range / SCOOTER_RANGE_M);
}
export const SCOOTER_REFRESH_MS = 60_000;

export type Operator = { name: string; colour: string };

// Brand colours, sampled from each app icon: Ryde lime, Bolt dark green.
export const OPERATORS: Record<string, Operator> = {
  voi: { name: 'Voi', colour: '#f26961' },
  ryde: { name: 'Ryde', colour: '#76e04e' },
  bolt: { name: 'Bolt', colour: '#2a9a62' },
};

export type Scooter = {
  id: string;
  operator: string;
  lat: number;
  lon: number;
  /** Metres from home. */
  distance: number;
  /** Compass direction from home, 0 = north. */
  bearing: number;
  rangeKm: number | null;
  /** Start price and per-minute price in kr, when the operator gives them. */
  start: number | null;
  perMin: number | null;
};

type RawVehicle = {
  id: string;
  lat: number;
  lon: number;
  isReserved: boolean;
  isDisabled: boolean;
  currentRangeMeters: number | null;
  system: { id: string };
  pricingPlan: { price: number; perMinPricing: { rate: number; interval: number }[] | null } | null;
};

const QUERY = `query Scooters($lat: Float!, $lon: Float!, $range: Int!) {
  vehicles(lat: $lat, lon: $lon, range: $range, count: 1500, formFactors: [SCOOTER, SCOOTER_STANDING]) {
    id lat lon isReserved isDisabled currentRangeMeters
    system { id }
    pricingPlan { price perMinPricing { rate interval } }
  }
}`;

/** "voioslo" → "voi". Unknown systems are left out. */
export function operatorOf(systemId: string): string | null {
  for (const key of Object.keys(OPERATORS)) if (systemId.startsWith(key)) return key;
  return null;
}

const RAD = Math.PI / 180;

/** Metres between two points (flat-earth, fine for a few hundred metres). */
export function distanceM(a: Point, b: Point): number {
  const x = (b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD);
  const y = (b.lat - a.lat) * RAD;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

/** Compass direction from a to b in degrees, 0 = north, 90 = east. */
export function bearing(a: Point, b: Point): number {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD);
  const y = b.lat - a.lat;
  return (((Math.atan2(x, y) / RAD) % 360) + 360) % 360;
}

export function toScooters(raw: RawVehicle[], home: Point): Scooter[] {
  const list: Scooter[] = [];
  for (const v of raw) {
    const operator = operatorOf(v.system.id);
    if (!operator || v.isReserved || v.isDisabled) continue;
    const perMinute = v.pricingPlan?.perMinPricing?.find((p) => p.interval === 1);
    list.push({
      id: v.id,
      operator,
      lat: v.lat,
      lon: v.lon,
      distance: distanceM(home, v),
      bearing: bearing(home, v),
      rangeKm: v.currentRangeMeters == null ? null : v.currentRangeMeters / 1000,
      start: v.pricingPlan ? v.pricingPlan.price : null,
      perMin: perMinute ? perMinute.rate : null,
    });
  }
  return list.sort((a, b) => a.distance - b.distance);
}

// Safari 12 (the wall iPad) does not accept the API's "Access-Control-Allow-Headers: *",
// so the GraphQL request fails there. The plain GBFS feeds need no preflight: use them instead.
let useFeeds = false;

export async function fetchScooters(
  home: Point,
  signal?: AbortSignal,
  range: number = SCOOTER_RANGE_M,
): Promise<Scooter[]> {
  if (useFeeds) return fetchFromFeeds(home, signal, range);
  try {
    return await fetchFromGraphql(home, signal, range);
  } catch (error) {
    // A blocked request is a TypeError; a stop or a server error is not.
    if (!(error instanceof TypeError) || signal?.aborted) throw error;
    useFeeds = true;
    return fetchFromFeeds(home, signal, range);
  }
}

async function fetchFromGraphql(home: Point, signal: AbortSignal | undefined, range: number): Promise<Scooter[]> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': CLIENT_NAME },
    body: JSON.stringify({ query: QUERY, variables: { lat: home.lat, lon: home.lon, range } }),
    signal,
  });
  if (!res.ok) throw new Error(`Entur ${res.status}`);
  const json = (await res.json()) as { data?: { vehicles: RawVehicle[] }; errors?: { message: string }[] };
  if (!json.data) throw new Error(json.errors?.[0]?.message ?? 'Entur: ingen data');
  return toScooters(json.data.vehicles, home);
}

const FEEDS = 'https://api.entur.io/mobility/v2/gbfs/v2';
/** The Oslo systems of the operators the view shows. */
const FEED_SYSTEMS = ['voioslo', 'rydeoslo', 'boltoslo'];

type FeedBike = {
  bike_id: string;
  lat: number;
  lon: number;
  is_reserved: boolean;
  is_disabled: boolean;
  vehicle_type_id?: string;
  current_range_meters?: number;
  pricing_plan_id?: string;
};
type FeedType = { vehicle_type_id: string; form_factor: string; default_pricing_plan_id?: string };
type FeedPlan = { plan_id: string; price: number; per_min_pricing?: { rate: number; interval: number }[] };

/** Vehicle types and prices change seldom: fetched once per system. */
const feedInfo: Record<string, Promise<{ types: FeedType[]; plans: FeedPlan[] }>> = {};

// Entur allows about 2 requests a second: the feed requests go one at a time, with a gap.
const FEED_GAP_MS = 600;
let queue: Promise<unknown> = Promise.resolve();

function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const run = queue.then(async () => {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Entur ${res.status}`);
    return (await res.json()) as T;
  });
  const gap = () => new Promise((resolve) => setTimeout(resolve, FEED_GAP_MS));
  queue = run.then(gap, gap);
  return run;
}

function infoOf(system: string) {
  if (!feedInfo[system]) {
    feedInfo[system] = Promise.all([
      getJson<{ data: { vehicle_types: FeedType[] } }>(`${FEEDS}/${system}/vehicle_types`),
      getJson<{ data: { plans: FeedPlan[] } }>(`${FEEDS}/${system}/system_pricing_plans`),
    ]).then(([t, p]) => ({ types: t.data.vehicle_types, plans: p.data.plans }));
    feedInfo[system].catch(() => delete feedInfo[system]);
  }
  return feedInfo[system];
}

/** One system's feed as the same vehicles the GraphQL API gives: scooters only, within range. */
export function feedVehicles(
  system: string,
  bikes: FeedBike[],
  types: FeedType[],
  plans: FeedPlan[],
  home: Point,
  range: number = SCOOTER_RANGE_M,
): RawVehicle[] {
  const typeById: Record<string, FeedType> = {};
  for (const t of types) typeById[t.vehicle_type_id] = t;
  const planById: Record<string, FeedPlan> = {};
  for (const p of plans) planById[p.plan_id] = p;
  const out: RawVehicle[] = [];
  for (const b of bikes) {
    const type = b.vehicle_type_id ? typeById[b.vehicle_type_id] : undefined;
    if (type && !type.form_factor.startsWith('scooter')) continue;
    if (distanceM(home, b) > range) continue;
    const planId = b.pricing_plan_id ?? type?.default_pricing_plan_id;
    const plan = planId ? planById[planId] : undefined;
    out.push({
      id: b.bike_id,
      lat: b.lat,
      lon: b.lon,
      isReserved: b.is_reserved,
      isDisabled: b.is_disabled,
      currentRangeMeters: b.current_range_meters ?? null,
      system: { id: system },
      pricingPlan: plan ? { price: plan.price, perMinPricing: plan.per_min_pricing ?? null } : null,
    });
  }
  return out;
}

async function fetchFromFeeds(home: Point, signal: AbortSignal | undefined, range: number): Promise<Scooter[]> {
  const lists = await Promise.all(
    FEED_SYSTEMS.map(async (system) => {
      const info = await infoOf(system);
      const status = await getJson<{ data: { bikes: FeedBike[] } }>(`${FEEDS}/${system}/free_bike_status`, signal);
      return feedVehicles(system, status.data.bikes, info.types, info.plans, home, range);
    }),
  );
  return toScooters(([] as RawVehicle[]).concat(...lists), home);
}

/** "nordøst": where the scooter is, seen from home. */
export function directionText(degrees: number): string {
  return DIRECTIONS[Math.round(degrees / 45) % 8];
}

/** "1,2 km" or "28 km": the range left on the battery. */
export function formatRange(km: number): string {
  return km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

// Streets are not straight lines: about 1.3 × the direct distance, at 80 m a minute (4.8 km/h).
const DETOUR = 1.3;
const WALK_M_PER_MIN = 80;

/** Minutes to walk to a scooter, at least 1. */
export function walkMinutes(distance: number): number {
  return Math.max(1, Math.round((distance * DETOUR) / WALK_M_PER_MIN));
}

/** "40 m": rounded to 10 m, so the list does not flicker on GPS noise. */
export function formatDistance(m: number): string {
  return `${Math.max(10, Math.round(m / 10) * 10)} m`;
}

/** "10 kr + 2,50 kr/min" for one operator, from the first scooter with a price. */
export function priceText(list: Scooter[], operator: string): string | null {
  const s = list.find((x) => x.operator === operator && x.start !== null && x.perMin !== null);
  if (!s || s.start === null || s.perMin === null) return null;
  const kr = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
  return `${kr(s.start)} kr + ${kr(s.perMin)} kr/min`;
}
