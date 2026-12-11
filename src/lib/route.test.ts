import { lastCalendarDay, parseRoute, rememberCalendarDay, routePath, slug } from './route';

describe('route', () => {
  it('reads each view from the URL, also percent-encoded', () => {
    expect(parseRoute('/hjem/')).toEqual({ view: 'home' });
    expect(parseRoute('/hjem')).toEqual({ view: 'home' });
    expect(parseRoute('/hjem/vær')).toEqual({ view: 'weather' });
    expect(parseRoute('/hjem/v%C3%A6r')).toEqual({ view: 'weather' });
    expect(parseRoute('/hjem/sparkesykler')).toEqual({ view: 'scooters' });
    expect(parseRoute('/hjem/kalender')).toEqual({ view: 'calendar' });
    expect(parseRoute('/hjem/kalender/2026-12-10')).toEqual({ view: 'calendar', day: '2026-12-10' });
    expect(parseRoute('/hjem/kalender/i-morgen')).toEqual({ view: 'calendar' });
    expect(parseRoute('/hjem/kalender/2026-12-10/abc%2F1%40icloud')).toEqual({
      view: 'calendar',
      day: '2026-12-10',
      event: 'abc/1@icloud',
    });
    expect(parseRoute('/hjem/stopp/falck-ytters-plass')).toEqual({ view: 'stop', stop: 'falck-ytters-plass' });
    expect(parseRoute('/hjem/%E0%A4%A')).toEqual({ view: 'home' });
    expect(parseRoute('/hjem/noe-annet')).toEqual({ view: 'home' });
  });

  it('writes a URL that reads back the same', () => {
    for (const r of [
      { view: 'home' },
      { view: 'weather' },
      { view: 'scooters' },
      { view: 'calendar', day: '2027-01-21' },
      { view: 'calendar', day: '2027-01-21', event: 'MU-x/y@z 1' },
      { view: 'stop', stop: 'st-hanshaugen' },
    ] as const) {
      expect(parseRoute(routePath(r))).toEqual(r);
    }
  });

  it('makes stop names into short URL parts', () => {
    expect(slug('Falck Ytters plass')).toBe('falck-ytters-plass');
    expect(slug('St. Hanshaugen')).toBe('st-hanshaugen');
    expect(slug('Kjelsås stasjon')).toBe('kjelsas-stasjon');
  });

  it('remembers the calendar day for a while', () => {
    sessionStorage.clear();
    rememberCalendarDay('2026-12-17', 1000);
    expect(lastCalendarDay(60_000, 2000)).toBe('2026-12-17');
    expect(lastCalendarDay(60_000, 100_000)).toBeNull();
  });
});
