import { dotSize, mapsUrl, placeLines, placeName, searchTexts, tilesAround, worldPixel } from './places';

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
