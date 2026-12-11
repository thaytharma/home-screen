import { afterEach, vi } from 'vitest';
import {
  bearing,
  feedVehicles,
  fetchScooters,
  directionText,
  distanceM,
  formatDistance,
  formatRange,
  operatorOf,
  priceText,
  scooterZoom,
  toScooters,
  walkMinutes,
} from './scooters';

const home = { lat: 59.93, lon: 10.74 };
const raw = (id: string, system: string, dLat: number, dLon: number, extra = {}) => ({
  id,
  lat: home.lat + dLat,
  lon: home.lon + dLon,
  isReserved: false,
  isDisabled: false,
  currentRangeMeters: 28_000,
  system: { id: system },
  pricingPlan: { price: 10, perMinPricing: [{ rate: 2.5, interval: 1 }] },
  ...extra,
});

describe('scooters', () => {
  it('knows the operators from the system id', () => {
    expect(operatorOf('voioslo')).toBe('voi');
    expect(operatorOf('rydeoslo')).toBe('ryde');
    expect(operatorOf('boltoslo')).toBe('bolt');
    expect(operatorOf('getaroundoslo')).toBeNull();
  });

  it('measures distance and direction from home', () => {
    expect(Math.round(distanceM(home, { lat: home.lat + 0.001, lon: home.lon }))).toBe(111);
    expect(directionText(bearing(home, { lat: home.lat + 0.001, lon: home.lon }))).toBe('nord');
    expect(directionText(bearing(home, { lat: home.lat, lon: home.lon + 0.001 }))).toBe('øst');
    expect(directionText(bearing(home, { lat: home.lat - 0.001, lon: home.lon - 0.001 }))).toBe('sørvest');
  });

  it('keeps free scooters from known operators, nearest first', () => {
    const list = toScooters(
      [
        raw('far', 'boltoslo', 0.002, 0),
        raw('near', 'voioslo', 0.0005, 0),
        raw('car', 'getaroundoslo', 0.0001, 0),
        raw('taken', 'rydeoslo', 0.0002, 0, { isReserved: true }),
        raw('broken', 'rydeoslo', 0.0002, 0, { isDisabled: true }),
      ],
      home,
    );
    expect(list.map((s) => s.id)).toEqual(['near', 'far']);
    expect(list[0]).toMatchObject({ operator: 'voi', rangeKm: 28, start: 10, perMin: 2.5 });
    expect(priceText(list, 'voi')).toBe('10 kr + 2,50 kr/min');
    expect(priceText(list, 'ryde')).toBeNull();
  });

  it('formats distance and range for the board', () => {
    expect(formatDistance(3)).toBe('10 m');
    expect(formatDistance(126)).toBe('130 m');
    expect(formatRange(4.56)).toBe('4,6 km');
    expect(formatRange(28.4)).toBe('28 km');
    expect(walkMinutes(20)).toBe(1);
    expect(walkMinutes(250)).toBe(4);
  });

  it('reads a GBFS feed as scooters in range, with the plan prices', () => {
    const types = [
      { vehicle_type_id: 's', form_factor: 'scooter_standing', default_pricing_plan_id: 'p' },
      { vehicle_type_id: 'b', form_factor: 'bicycle' },
    ];
    const plans = [{ plan_id: 'p', price: 10, per_min_pricing: [{ rate: 2.5, interval: 1 }] }];
    const bike = (id: string, type: string, dLat: number) => ({
      bike_id: id,
      lat: home.lat + dLat,
      lon: home.lon,
      is_reserved: false,
      is_disabled: false,
      vehicle_type_id: type,
      current_range_meters: 12_000,
    });
    const out = feedVehicles(
      'voioslo',
      [bike('a', 's', 0.001), bike('b', 'b', 0.001), bike('c', 's', 0.01)],
      types,
      plans,
      home,
    );
    expect(out.map((v) => v.id)).toEqual(['a']);
    expect(out[0].pricingPlan).toEqual({ price: 10, perMinPricing: [{ rate: 2.5, interval: 1 }] });
    expect(toScooters(out, home)[0]).toMatchObject({ operator: 'voi', start: 10, perMin: 2.5, rangeKm: 12 });
  });

  it('maps the range to a map zoom: 250 m is z16, each doubling one step out', () => {
    expect(scooterZoom(250)).toBe(16);
    expect(scooterZoom(500)).toBe(15);
    expect(scooterZoom(1000)).toBe(14);
    expect(scooterZoom(100)).toBeCloseTo(17.32, 2);
  });

  it('keeps scooters out to the given range when zoomed out', () => {
    const bike = (id: string, dLat: number) => ({
      bike_id: id,
      lat: home.lat + dLat,
      lon: home.lon,
      is_reserved: false,
      is_disabled: false,
    });
    // About 110 m, 440 m and 1.1 km north.
    const bikes = [bike('near', 0.001), bike('mid', 0.004), bike('far', 0.01)];
    expect(feedVehicles('rydeoslo', bikes, [], [], home).map((v) => v.id)).toEqual(['near']);
    expect(feedVehicles('rydeoslo', bikes, [], [], home, 500).map((v) => v.id)).toEqual(['near', 'mid']);
    expect(feedVehicles('rydeoslo', bikes, [], [], home, 1000).map((v) => v.id)).toEqual(['near', 'mid']);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('falls back to the GBFS feeds when the GraphQL request is blocked', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      if (url.endsWith('/graphql')) throw new TypeError('Load failed');
      const body = url.endsWith('free_bike_status')
        ? { data: { bikes: [{ bike_id: url, lat: home.lat, lon: home.lon, is_reserved: false, is_disabled: false }] } }
        : url.endsWith('vehicle_types')
          ? { data: { vehicle_types: [] } }
          : { data: { plans: [] } };
      return { ok: true, json: async () => body };
    });
    // The feed requests wait FEED_GAP_MS between them: run the timers.
    vi.useFakeTimers();
    const first = fetchScooters(home);
    await vi.runAllTimersAsync();
    const list = await first;
    expect(list.map((s) => s.operator).sort()).toEqual(['bolt', 'ryde', 'voi']);
    // Once blocked, the next fetch goes straight to the feeds.
    urls.length = 0;
    const second = fetchScooters(home);
    await vi.runAllTimersAsync();
    await second;
    expect(urls.some((u) => u.endsWith('/graphql'))).toBe(false);
  });
});
