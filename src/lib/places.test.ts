import {
  clampCentre,
  dotSize,
  fromWorldPixel,
  mapsUrl,
  movedCentre,
  placeLines,
  placeName,
  searchTexts,
  tilesAround,
  worldPixel,
} from './places';

const place = 'SATS Bislett\nPilestredet 75C, 0354 Oslo, Norge';

describe('places', () => {
  it('splits a calendar place into lines and a name', () => {
    expect(placeLines(place)).toEqual(['SATS Bislett', 'Pilestredet 75C, 0354 Oslo, Norge']);
    expect(placeName(place)).toBe('SATS Bislett');
    expect(placeName('Encore, Pilestredet 75C')).toBe('Encore');
  });

  it('links to Google Maps with the whole place', () => {
    expect(mapsUrl(place)).toBe(
      'https://www.google.com/maps/search/?api=1&query=SATS%20Bislett%2C%20Pilestredet%2075C%2C%200354%20Oslo%2C%20Norge',
    );
  });

  it('searches the whole text, then the address, then the name in Oslo', () => {
    expect(searchTexts(place)).toEqual([
      'SATS Bislett, Pilestredet 75C, 0354 Oslo, Norge',
      'Pilestredet 75C, 0354 Oslo, Norge',
      'SATS Bislett, Oslo',
    ]);
    expect(searchTexts('Legekontoret')).toEqual(['Legekontoret', 'Legekontoret, Oslo']);
  });

  it('finds the tiles around a point', () => {
    const p = { lat: 59.9245, lon: 10.7323 };
    const c = worldPixel(p, 15);
    expect(Math.floor(c.x / 256)).toBe(17360);
    expect(Math.floor(c.y / 256)).toBe(9529);
    const tiles = tilesAround(p, 15, 300, 120);
    expect(tiles.length).toBeGreaterThanOrEqual(2);
    for (const t of tiles) {
      expect(t.left).toBeLessThan(300);
      expect(t.left + 256).toBeGreaterThan(0);
      expect(t.top).toBeLessThan(120);
      expect(t.top + 256).toBeGreaterThan(0);
      expect(t.url).toMatch(/\/World_Dark_Gray_Base\/MapServer\/tile\/15\/\d+\/\d+$/);
    }
  });
});

describe('dotSize', () => {
  it('is 12 px close in and shrinks to 7 px at 1 km (z14)', () => {
    expect(dotSize(17.3)).toBe(12);
    expect(dotSize(16)).toBe(12);
    expect(dotSize(15)).toBe(10);
    expect(dotSize(14)).toBe(7);
  });
});

describe('map moves', () => {
  const home = { lat: 59.926922, lon: 10.744872 };

  it('turns a world pixel back into the same point', () => {
    const p = fromWorldPixel(worldPixel(home, 16), 16);
    expect(p.lat).toBeCloseTo(home.lat, 6);
    expect(p.lon).toBeCloseTo(home.lon, 6);
  });

  it('moves the centre the other way of a drag', () => {
    const c = movedCentre(home, 16, { dx: 100, dy: 0, scale: 1, ox: 0, oy: 0 }, 400, 400);
    const shift = worldPixel(c, 16).x - worldPixel(home, 16).x;
    expect(shift).toBeCloseTo(-100, 3);
  });

  it('keeps the pinch point still when zooming in', () => {
    // Pinch 2× around a point 100 px right of the centre: the new centre moves 50 px towards it.
    const c = movedCentre(home, 16, { dx: 0, dy: 0, scale: 2, ox: 300, oy: 200 }, 400, 400);
    expect(worldPixel(c, 16).x - worldPixel(home, 16).x).toBeCloseTo(50, 3);
  });

  it('keeps the centre within the given distance of home', () => {
    const far = { lat: home.lat + 0.05, lon: home.lon };
    const c = clampCentre(far, home, 1000);
    expect((c.lat - home.lat) * 111_320).toBeCloseTo(1000, 0);
    expect(clampCentre(home, home, 1000)).toEqual(home);
  });
});
