import { type CalendarEvent, eventsByDay } from './calendar';
import { yearStats } from './year';

let n = 0;
const ev = (title: string, start: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: `y${n++}`,
  title,
  start,
  end: start,
  allDay: true,
  ...extra,
});

describe('year stats', () => {
  const events = [
    ev('T: Lege', '2026-03-02', { location: 'Legesenter\nOslo' }),
    ev('T: Lege', '2026-03-09', { location: 'Legesenter\nOslo' }),
    ev('G: Trening', '2026-03-02'),
    ev('T&G: Middag', '2026-06-01'),
    ev('MU: Man Utd vs Arsenal', '2026-03-02'),
    ev('T&G: Rom', '2026-05-09', { end: '2026-05-16', trip: true }),
    ev('T&G: Fest', '2025-12-31'),
  ];
  const s = yearStats(events, eventsByDay(events), '2026');

  it('counts our own events per month, not the feeds or the made-up trips', () => {
    expect(s.total).toBe(4);
    expect(s.perMonth[2]).toBe(3);
    expect(s.perMonth[5]).toBe(1);
  });

  it('gives the busiest day the most heat', () => {
    expect(s.heat.get('2026-03-02')).toBe(4);
    expect(s.heat.get('2026-03-09')).toBe(2);
    expect(s.heat.has('2025-12-31')).toBe(false);
  });

  it('lists trips, the busiest month, people and places', () => {
    const f = Object.fromEntries(s.facts.map((x) => [x.label, x.value]));
    expect(f.Reiser).toBe('1 (7 dager): Rom');
    expect(f['Travleste måned']).toBe('mars');
    expect(f['Per person']).toBe('Thay 2 · Thay & Gabbie 1 · Gabbie 1');
    expect(f['Mest besøkt']).toBe('Legesenter (2)');
  });
});
