import type { CalendarEvent } from './calendar';
import { fold, searchEvents } from './search';

let n = 0;
const ev = (title: string, start: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: `s${n++}`,
  title,
  start,
  end: start,
  allDay: true,
  ...extra,
});

describe('search', () => {
  const events = [
    ev('T&G: Middag', '2025-03-01', { location: 'Restaurant Málaga\nOslo' }),
    ev('G: Tannlege', '2024-02-01'),
    ev('T: Tannlege', '2026-01-10'),
    ev('T: Tannlege', '2027-01-10'),
    ev('MU: Man Utd vs Arsenal', '2026-02-01'),
    ev('T&G: Kino', '2026-03-01', { notes: 'Billetter i appen' }),
  ];
  const today = '2026-12-11';

  it('ignores case and accents, but keeps æøå', () => {
    expect(fold('Málaga ÇA')).toBe('malaga ca');
    expect(fold('Ålesund')).toBe('ålesund');
  });

  it('matches title, place and notes, every word', () => {
    expect(searchEvents(events, 'malaga', today).map((h) => h.event.title)).toEqual(['T&G: Middag']);
    expect(searchEvents(events, 'billetter', today)).toHaveLength(1);
    expect(searchEvents(events, 'middag oslo', today)).toHaveLength(1);
    expect(searchEvents(events, 'middag bergen', today)).toHaveLength(0);
    expect(searchEvents(events, 'g', today)).toEqual([]);
  });

  it('shows a football feed without its tag when that filter is on', () => {
    expect(searchEvents(events, 'arsenal', today)).toHaveLength(0);
    expect(searchEvents(events, 'arsenal', today, ['mu'])).toHaveLength(1);
  });

  it('puts coming events first, then the newest past', () => {
    expect(searchEvents(events, 'tannlege', today).map((h) => h.day)).toEqual([
      '2027-01-10',
      '2026-01-10',
      '2024-02-01',
    ]);
  });

  it('leaves the football feeds out unless asked for by tag', () => {
    expect(searchEvents(events, 'arsenal', today)).toHaveLength(0);
    expect(searchEvents(events, 'mu arsenal', today).map((h) => h.event.title)).toEqual(['MU: Man Utd vs Arsenal']);
    expect(searchEvents(events, 'nor arsenal', today)).toHaveLength(0);
  });
});
