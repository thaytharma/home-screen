import { parseForecast, symbolIcon } from './weather';

const step = (time: string, t: number, oneHour = true) => ({
  time,
  data: {
    instant: { details: { air_temperature: t, wind_speed: 3 } },
    ...(oneHour ? { next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 0.5 } } } : {}),
    next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 2 } },
  },
});

describe('parseForecast', () => {
  const steps = [
    step('2026-12-10T11:00:00Z', 2),
    step('2026-12-10T12:00:00Z', 4),
    step('2026-12-10T13:00:00Z', 3),
    step('2026-12-11T11:00:00Z', -1, false),
    step('2026-12-11T17:00:00Z', -5, false),
  ];
  const f = parseForecast(steps, new Date('2026-12-10T11:30:00Z'));

  it('uses the current hour as now', () => {
    expect(f.now.temperature).toBe(2);
    expect(f.now.symbol).toBe('rain');
  });

  it('lists only the hourly steps after now', () => {
    expect(f.hours.map((h) => h.temperature)).toEqual([4, 3]);
  });

  it('groups days in Oslo time with min and max', () => {
    expect(f.days.map((d) => [d.date, d.min, d.max])).toEqual([
      ['2026-12-10', 2, 4],
      ['2026-12-11', -5, -1],
    ]);
  });
});

it('maps MET symbol codes to icons', () => {
  expect(symbolIcon('partlycloudy_day')).toBe('⛅');
  expect(symbolIcon('lightrainshowers_night')).toBe('🌦️');
  expect(symbolIcon('clearsky_night')).toBe('🌙');
  expect(symbolIcon(null)).toBe('·');
});
