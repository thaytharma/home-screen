import { type CalendarEvent, eventsByDay } from './calendar';
import { memoriesOn, titleCounts, yearsAgoText } from './memories';

let n = 0;
const ev = (title: string, start: string, end = start, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: `m${n++}`,
  title,
  start,
  end,
  allDay: !start.includes('T'),
  ...extra,
});

describe('memories', () => {
  const events = [
    ev('T&G: Konsert', '2025-12-11T19:00:00+01:00', '2025-12-11T22:00:00+01:00'),
    ...[2023, 2024, 2025, 2026].map((y) => ev('G: Trening', `${y}-12-11T07:00:00+01:00`, `${y}-12-11T08:00:00+01:00`)),
    ev('MU: Man Utd vs Arsenal', '2024-12-11T20:00:00+01:00', '2024-12-11T22:00:00+01:00'),
    ev('T&G: Hytte', '2023-12-10', '2023-12-13'),
    ev('T&G: Middag', '2023-12-11T18:00:00+01:00', '2023-12-11T20:00:00+01:00'),
    ev('T&G: Rom', '2022-12-11', '2022-12-15', { trip: true }),
  ];
  const byDay = eventsByDay(events);
  const on = (key: string) => byDay.get(key) ?? [];

  it('lists rare events that started on this date, per earlier year', () => {
    const m = memoriesOn('2026-12-11', on, titleCounts(events));
    expect(m.map((x) => [x.years, x.events.map((e) => e.title)])).toEqual([
      [1, ['T&G: Konsert']],
      [3, ['T&G: Middag']],
      [4, ['T&G: Rom']],
    ]);
  });

  it('says how long ago', () => {
    expect(yearsAgoText(1)).toBe('For ett år siden');
    expect(yearsAgoText(3)).toBe('For 3 år siden');
  });
});
