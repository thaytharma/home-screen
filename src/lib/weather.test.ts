import {
  barSpan,
  pointAt,
  wantsEventWeather,
  daySummary,
  parseForecast,
  withSeenToday,
  parseNowcast,
  precipitationNow,
  precipitationText,
  restOfDay,
  symbolIcon,
  tempColour,
  uvLevel,
  uvText,
  windFromText,
  windName,
} from './weather';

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

describe('withSeenToday', () => {
  const now = new Date('2026-12-10T15:30:00Z');
  const f = parseForecast(
    [step('2026-12-10T15:00:00Z', -3), step('2026-12-10T16:00:00Z', -3), step('2026-12-11T11:00:00Z', 1, false)],
    now,
  );

  it('joins the hours seen earlier today with the forecast', () => {
    const r = withSeenToday(f, { date: '2026-12-10', min: -6, max: 1 }, now);
    expect([r.forecast.days[0].min, r.forecast.days[0].max]).toEqual([-6, 1]);
    expect(r.forecast.days[1].min).toBe(1);
    expect(r.seen).toEqual({ date: '2026-12-10', min: -6, max: 1 });
  });

  it('starts again on a new day', () => {
    const r = withSeenToday(f, { date: '2026-12-09', min: -10, max: 5 }, now);
    expect([r.forecast.days[0].min, r.forecast.days[0].max]).toEqual([-3, -3]);
    expect(r.seen).toEqual({ date: '2026-12-10', min: -3, max: -3 });
  });

  it('keeps the seen values when nothing new comes', () => {
    const r = withSeenToday(f, null, now);
    expect(r.seen).toEqual({ date: '2026-12-10', min: -3, max: -3 });
  });
});

it('maps MET symbol codes to icons', () => {
  expect(symbolIcon('partlycloudy_day')).toBe('cloud-sun');
  expect(symbolIcon('lightrainshowers_night')).toBe('cloud-moon-rain');
  expect(symbolIcon('clearsky_night')).toBe('moon');
  expect(symbolIcon('heavysnow')).toBe('cloud-snow');
  expect(symbolIcon(null)).toBeNull();
});

describe('Yr-style texts', () => {
  const at = (iso: string) => new Date(iso);
  const rates = (values: number[]) =>
    values.map((rate, i) => ({ time: new Date(Date.parse('2026-12-10T15:00:00Z') + i * 5 * 60_000), rate }));
  const now = at('2026-12-10T15:00:00Z');

  it('says when it rains or stops, from the radar', () => {
    expect(precipitationText(rates(Array(23).fill(0)), now)).toBe('Opphold de neste to timene');
    expect(precipitationText(rates(Array(19).fill(0)), now)).toBe('Opphold den neste halvannen timen');
    expect(precipitationText(rates(Array(13).fill(0)), now)).toBe('Opphold den neste timen');
    expect(precipitationText(rates([0, 0, 0, 0, 0.5, 1]), now)).toBe('Nedbør om 20 min');
    expect(precipitationText(rates([...Array(14).fill(0), 1]), now)).toBe('Nedbør om ca. 1 time');
    expect(precipitationText(rates([...Array(18).fill(1), 0]), now)).toBe('Opphold om ca. 1,5 time');
    expect(precipitationText(rates([1, 1, 0, 0]), now)).toBe('Opphold om 10 min');
    expect(precipitationText(rates([1, 1, 1]), now)).toBe('Nedbør de neste minuttene');
    expect(precipitationText([], now)).toBeNull();
  });

  it('names the wind', () => {
    expect(windName(1)).toBe('Flau vind');
    expect(windName(9)).toBe('Frisk bris');
    expect(windFromText(180)).toBe('fra sør');
    expect(windFromText(350)).toBe('fra nord');
    expect(windFromText(null)).toBe('');
  });

  it('sums up the rest of the day', () => {
    const h = (iso: string, symbol: string) => ({
      time: at(iso),
      temperature: 0,
      wind: 1,
      windFrom: null,
      symbol,
      precipitation: 0,
      uv: null,
    });
    const hours = [
      h('2026-12-10T15:00:00Z', 'clearsky_night'),
      h('2026-12-10T17:00:00Z', 'partlycloudy_night'),
      h('2026-12-10T18:00:00Z', 'partlycloudy_night'),
      h('2026-12-11T08:00:00Z', 'rain'),
    ];
    expect(daySummary('clearsky_day', hours, at('2026-12-10T14:30:00Z'))).toBe('Klarvær nå og delvis skyet i kveld.');
    expect(daySummary('cloudy', [], now)).toBe('Skyet resten av dagen.');
  });

  it('picks the hours for the strip', () => {
    const hours = Array.from({ length: 30 }, (_, i) => ({
      time: new Date(Date.parse('2026-12-10T14:00:00Z') + i * 3_600_000),
      temperature: i,
      wind: 1,
      windFrom: null,
      symbol: null,
      precipitation: 0,
      uv: null,
    }));
    // 16:00 Oslo: the rest of today is 16–23, eight hours.
    expect(restOfDay(hours, at('2026-12-10T14:30:00Z')).map((x) => x.temperature)).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].slice(0, 8),
    );
    // Late at night it shows the next six hours instead.
    expect(restOfDay(hours, at('2026-12-10T22:30:00Z'))).toHaveLength(6);
  });

  it('reads the nowcast and ignores the bars without radar', () => {
    const json = (coverage: string) => ({
      properties: {
        meta: { radar_coverage: coverage },
        timeseries: [
          {
            time: '2026-12-10T15:55:00Z',
            data: {
              instant: {
                details: {
                  air_temperature: -4.6,
                  apparent_air_temperature: -6,
                  wind_speed: 1.2,
                  wind_from_direction: 244,
                  precipitation_rate: 0,
                },
              },
              next_1_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 0 } },
            },
          },
        ],
      },
    });
    const ok = parseNowcast(json('ok'));
    expect([ok.temperature, ok.feelsLike, ok.windFrom, ok.symbol, ok.rates.length]).toEqual([
      -4.6,
      -6,
      244,
      'clearsky_night',
      1,
    ]);
    expect(parseNowcast(json('temporarily unavailable')).rates).toEqual([]);
  });
});

describe('precipitationNow', () => {
  const now = new Date('2026-12-10T15:00:00Z');
  const cast = (rate: number[], symbol: string | null, temperature = 5) => ({
    temperature,
    feelsLike: null,
    wind: 2,
    windFrom: null,
    symbol,
    rates: rate.map((r, i) => ({ time: new Date(now.getTime() + i * 5 * 60_000), rate: r })),
  });

  it('is null when it is dry now, even if it rains later', () => {
    expect(precipitationNow(cast([0, 0, 2], 'rain'), now)).toBeNull();
  });

  it('grades the radar rate like Yr', () => {
    expect(precipitationNow(cast([0.4], 'lightrain'), now)).toEqual({ kind: 'rain', level: 'light', rate: 0.4 });
    expect(precipitationNow(cast([2], 'rain'), now)?.level).toBe('moderate');
    expect(precipitationNow(cast([6], 'heavyrain'), now)?.level).toBe('heavy');
  });

  it('takes the kind from the symbol, else from the temperature', () => {
    expect(precipitationNow(cast([1], 'snow'), now)?.kind).toBe('snow');
    expect(precipitationNow(cast([1], 'lightsleet'), now)?.kind).toBe('sleet');
    expect(precipitationNow(cast([1], 'cloudy', -3), now)?.kind).toBe('snow');
    expect(precipitationNow(cast([1], 'cloudy', 1), now)?.kind).toBe('sleet');
  });

  it('uses the symbol without radar cover', () => {
    expect(precipitationNow(cast([], 'heavysnow_night', -2), now)).toEqual({
      kind: 'snow',
      level: 'heavy',
      rate: null,
    });
    expect(precipitationNow(cast([], 'partlycloudy_day'), now)).toBeNull();
  });
});

describe('UV', () => {
  // A June day in Oslo: UV from the hourly forecast, in UTC (Oslo is UTC+2 in summer).
  const uvDay = [0.5, 1.4, 2.6, 3.8, 4.9, 5.6, 5.8, 5.3, 4.4, 3.2, 2.1, 1.0];
  const points = uvDay.map((uv, i) => ({
    time: new Date(Date.parse('2027-06-15T05:00:00Z') + i * 3_600_000),
    temperature: 20,
    wind: 2,
    windFrom: null,
    symbol: 'clearsky_day',
    precipitation: 0,
    uv,
  }));

  it('names the level like Yr', () => {
    expect([1, 2.6, 3, 5.9, 6, 8, 11].map(uvLevel)).toEqual([
      'lav',
      'moderat',
      'moderat',
      'høy',
      'høy',
      'svært høy',
      'ekstrem',
    ]);
  });

  it('gives the sun cream hours left today', () => {
    // UV 3 is reached at 07:00Z (09 Oslo, rounded 2.6) and ends after 14:00Z (16 Oslo).
    expect(uvText(points, new Date('2027-06-15T04:30:00Z'))).toBe('UV 6 (høy) kl. 09–17. Bruk solkrem.');
    expect(uvText(points, new Date('2027-06-15T10:20:00Z'))).toBe('UV 6 (høy) til kl. 17. Bruk solkrem.');
    expect(uvText(points, new Date('2027-06-15T15:30:00Z'))).toBeNull();
  });

  it('says nothing in winter', () => {
    const winter = points.map((p) => ({ ...p, time: new Date(p.time.getTime() - 187 * 86_400_000), uv: 0.2 }));
    expect(uvText(winter, winter[0].time)).toBeNull();
  });
});

describe('event weather', () => {
  const now = new Date('2026-12-11T12:00:00+01:00');
  const ev = (start: string, end: string, allDay = false) => ({ start, end, allDay });

  it('is wanted for timed events that have not ended, within 9 days', () => {
    expect(wantsEventWeather(ev('2026-12-12T16:00:00+01:00', '2026-12-12T20:00:00+01:00'), now)).toBe(true);
    expect(wantsEventWeather(ev('2026-12-11T11:00:00+01:00', '2026-12-11T13:00:00+01:00'), now)).toBe(true);
    expect(wantsEventWeather(ev('2026-12-11T09:00:00+01:00', '2026-12-11T10:00:00+01:00'), now)).toBe(false);
    expect(wantsEventWeather(ev('2026-12-12', '2026-12-13', true), now)).toBe(false);
    expect(wantsEventWeather(ev('2026-12-25T16:00:00+01:00', '2026-12-25T18:00:00+01:00'), now)).toBe(false);
  });

  it('takes the step closest to the time, and none far past the forecast', () => {
    const step = (time: string, t: number) => ({
      time,
      data: {
        instant: { details: { air_temperature: t, wind_speed: 3 } },
        next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0 } },
      },
    });
    const steps = [step('2026-12-12T14:00:00Z', 1), step('2026-12-12T15:00:00Z', 2), step('2026-12-12T16:00:00Z', 3)];
    expect(pointAt(steps, new Date('2026-12-12T15:20:00Z'))?.temperature).toBe(2);
    expect(pointAt(steps, new Date('2026-12-13T15:00:00Z'))).toBeNull();
    expect(pointAt([], now)).toBeNull();
  });
});

describe('range bars', () => {
  it('colours cold blue and warm orange, between the stops', () => {
    expect(tempColour(-20)).toBe('rgb(76, 154, 255)');
    expect(tempColour(20)).toBe('rgb(255, 159, 26)');
    expect(tempColour(5)).toBe('rgb(203, 205, 179)');
  });

  it('places a day on the week scale, with a small bar when low and high are the same', () => {
    expect(barSpan(-8, -3, -8, 4)).toEqual({ left: 0, width: (5 / 12) * 100 });
    expect(barSpan(4, 4, -8, 4)).toEqual({ left: 96, width: 4 });
  });
});
