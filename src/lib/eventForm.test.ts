import type { CalendarEvent } from './calendar';
import { formInput, initial, placeLine } from './eventForm';

const kfc: CalendarEvent = {
  id: 'a',
  title: 'T: KFC og kamp',
  start: '2026-12-12T15:00:00.000Z',
  end: '2026-12-12T19:00:00.000Z',
  allDay: false,
  location: 'KFC\nVitaminveien 31, 0485 Oslo',
};

describe('event form', () => {
  it('fills the form from an event in Oslo time, the place on one line', () => {
    expect(initial(kfc, '2026-12-12')).toMatchObject({
      who: 'thay',
      title: 'KFC og kamp',
      fromDay: '2026-12-12',
      fromTime: '16:00',
      toTime: '20:00',
      location: 'KFC, Vitaminveien 31, 0485 Oslo',
    });
    expect(placeLine(' A \n\n B ')).toBe('A, B');
  });

  it('starts a new event in the next hour today, else at 18', () => {
    const now = new Date('2026-12-12T10:20:00Z');
    expect(initial(undefined, '2026-12-12', now)).toMatchObject({ who: 'both', fromTime: '12:00', toTime: '13:00' });
    expect(initial(undefined, '2026-12-20', now)).toMatchObject({ fromTime: '18:00', toTime: '19:00' });
  });

  it('makes the event: tagged title, ISO times, all-day end the day after', () => {
    const form = initial(kfc, '2026-12-12');
    expect(formInput(form)).toEqual({
      title: 'T: KFC og kamp',
      allDay: false,
      start: kfc.start,
      end: kfc.end,
      location: 'KFC, Vitaminveien 31, 0485 Oslo',
      notes: '',
    });
    expect(formInput({ ...form, allDay: true, toDay: '2026-12-13' })).toMatchObject({
      allDay: true,
      start: '2026-12-12',
      end: '2026-12-14',
    });
    expect(formInput({ ...form, title: ' ' })).toBe('Skriv en tittel.');
    expect(formInput({ ...form, toTime: '15:00' })).toBe('Slutt må være etter start.');
  });

  it('a whole-day event shows its last day, not the day after', () => {
    const trip = { ...kfc, allDay: true, start: '2026-12-24', end: '2026-12-27' };
    expect(initial(trip, '2026-12-24')).toMatchObject({ allDay: true, fromDay: '2026-12-24', toDay: '2026-12-26' });
  });
});
