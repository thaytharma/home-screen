import {
  bearing,
  directionText,
  distanceM,
  formatDistance,
  formatRange,
  operatorOf,
  priceText,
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
});
