import type { CalendarEvent } from './calendar';
import { findTrips, linkTrips, parseLeg, tripDayText, untilText } from './trips';

let n = 0;
const leg = (title: string, start: string, hours = 2): CalendarEvent => ({
  id: `e${n++}`,
  title,
  start: new Date(start).toISOString(),
  end: new Date(new Date(start).getTime() + hours * 3600_000).toISOString(),
  allDay: false,
});
const stay = (title: string, start: string, end: string): CalendarEvent => ({
  id: `e${n++}`,
  title,
  start,
  end,
  allDay: true,
});

describe('trips', () => {
  it('reads legs from titles', () => {
    expect(parseLeg('Oslo-Rom')).toEqual({ from: 'Oslo', to: 'Rom' });
    expect(parseLeg('Oslo (OSL) - Rom (FCO)')).toEqual({ from: 'Oslo', to: 'Rom' });
    expect(parseLeg('Oslo-Gardermoen (OSL) - Bergen (BGO)')).toEqual({ from: 'Oslo-Gardermoen', to: 'Bergen' });
    expect(parseLeg('Fly til Rom')).toEqual({ from: null, to: 'Rom' });
    expect(parseLeg('Fly: AB123 fra OSL til CDG')).toEqual({ from: 'OSL', to: 'CDG' });
    expect(parseLeg('Middag med venner')).toBeNull();
    expect(parseLeg('Lage mat - kjøpe inn')).toBeNull();
  });

  it('makes one trip from the leg out to the leg home, with the stays in the notes', () => {
    const events = [
      leg('T&G: Oslo-Rom', '2026-05-09T09:00:00+02:00'),
      stay('T&G: Opphold på Hotell', '2026-05-09', '2026-05-12'),
      leg('T&G: Rom-Napoli', '2026-05-12T10:00:00+02:00'),
      leg('T&G: Napoli-Oslo', '2026-05-15T18:00:00+02:00'),
      leg('T&G: Oslo-Bergen', '2026-06-01T08:00:00+02:00'),
    ];
    const trips = findTrips(events);
    expect(trips).toHaveLength(1);
    const [t] = trips;
    expect(t.title).toBe('T&G: Rom');
    expect([t.start, t.end, t.allDay, t.trip]).toEqual(['2026-05-09', '2026-05-16', true, true]);
    expect(t.notes?.split('\n')).toHaveLength(4);
  });

  it('names the trip after the end of the chain out, and joins the copies', () => {
    const trips = findTrips([
      leg('T&G: Oslo-Paris', '2026-09-26T06:00:00+02:00'),
      leg('T&G: Paris-Lima', '2026-09-26T10:30:00+02:00', 12),
      leg('T&G: Fly: AB1 fra OSL til CDG', '2026-07-07T17:00:00+02:00'),
      leg('T&G: Fly til Frankrike', '2026-07-07T17:00:00+02:00'),
      leg('T&G: Fly til Oslo', '2026-07-13T18:00:00+02:00'),
      leg('T&G: Paris-Oslo', '2026-10-20T14:00:00+02:00'),
    ]);
    expect(trips.map((t) => t.title)).toEqual(['T&G: Frankrike', 'T&G: Lima']);
  });

  it('skips one-way trips and untagged routes that are not bookings', () => {
    expect(findTrips([leg('T: Oslo-Rom', '2026-05-09T09:00:00+02:00')])).toEqual([]);
    expect(
      findTrips([leg('Brasil-Japan', '2026-06-29T19:00:00+02:00'), leg('Japan-Oslo', '2026-07-01T19:00:00+02:00')]),
    ).toEqual([]);
    const booked = findTrips([
      leg('Oslo (OSL) - Rom (FCO)', '2026-05-09T09:00:00+02:00'),
      leg('Rom (FCO) - Oslo (OSL)', '2026-05-12T09:00:00+02:00'),
    ]);
    expect(booked.map((t) => t.title)).toEqual(['T&G: Rom']);
  });

  it('counts days and the time to the next trip', () => {
    const t = stay('T&G: Rom', '2026-05-09', '2026-05-16');
    expect(tripDayText(t, '2026-05-11')).toBe('dag 3 av 7');
    expect(untilText('2026-05-09', '2026-05-08')).toBe('i morgen');
    expect(untilText('2026-05-09', '2026-04-16')).toBe('om 23 dager');
  });
});

describe('trip pages', () => {
  const pages = [
    { title: 'Roma 2026', url: 'https://example.com/trips/2026/roma/', start: '2026-05-09', end: '2026-05-15' },
    { title: 'Gamle 2019', url: 'https://example.com/trips/2019/gamle/', start: '2019-03-01', end: '2019-03-04' },
  ];

  it('names and links a calendar trip on the same days, and adds the trips with no legs', () => {
    const found = findTrips([
      leg('T&G: Oslo-Rom', '2026-05-09T09:00:00+02:00'),
      leg('T&G: Rom-Oslo', '2026-05-15T18:00:00+02:00'),
    ]);
    const [rome, old] = linkTrips(found, pages);
    expect([rome.title, rome.url, rome.start, rome.trip]).toEqual([
      'T&G: Roma',
      'https://example.com/trips/2026/roma/',
      '2026-05-09',
      true,
    ]);
    expect(rome.notes).toBeTruthy();
    expect([old.title, old.start, old.end, old.allDay, old.trip]).toEqual([
      'T&G: Gamle',
      '2019-03-01',
      '2019-03-05',
      true,
      true,
    ]);
  });

  it('keeps a calendar trip with no page as it is', () => {
    const found = findTrips([
      leg('G: Oslo-Bergen', '2026-08-01T09:00:00+02:00'),
      leg('G: Bergen-Oslo', '2026-08-03T18:00:00+02:00'),
    ]);
    expect(linkTrips(found, [])).toEqual(found);
    expect(linkTrips(found, pages).find((t) => t.title === 'G: Bergen')?.url).toContain('tharmapalan.com/trips/');
  });
});
