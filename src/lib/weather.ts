// MET Norway Locationforecast. Free, CORS open. Browsers cannot set the
// User-Agent that MET asks for, so the Origin header identifies the site.
const ENDPOINT = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

export type WeatherPoint = {
  time: Date;
  temperature: number;
  wind: number;
  symbol: string | null;
  precipitation: number;
};

export type DayForecast = {
  date: string;
  min: number;
  max: number;
  symbol: string | null;
  precipitation: number;
};

export type Forecast = {
  now: WeatherPoint;
  hours: WeatherPoint[];
  days: DayForecast[];
};

type RawStep = {
  time: string;
  data: {
    instant: { details: { air_temperature: number; wind_speed: number } };
    next_1_hours?: { summary: { symbol_code: string }; details: { precipitation_amount: number } };
    next_6_hours?: { summary: { symbol_code: string }; details: { precipitation_amount: number } };
  };
};

const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });
const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', hour12: false, timeZone: 'Europe/Oslo' });

function toPoint(s: RawStep): WeatherPoint {
  const next = s.data.next_1_hours ?? s.data.next_6_hours;
  return {
    time: new Date(s.time),
    temperature: s.data.instant.details.air_temperature,
    wind: s.data.instant.details.wind_speed,
    symbol: next?.summary.symbol_code ?? null,
    precipitation: next?.details.precipitation_amount ?? 0,
  };
}

export function parseForecast(steps: RawStep[], now: Date, dayCount = 5): Forecast {
  const future = steps.filter((s) => new Date(s.time).getTime() > now.getTime() - 60 * 60_000);
  const points = future.map(toPoint);
  // Only steps with a one-hour forecast are hourly; later ones are six-hourly.
  const hourly = points.filter((_, i) => future[i].data.next_1_hours);

  const byDay = new Map<string, RawStep[]>();
  for (const s of future) {
    const key = day.format(new Date(s.time));
    byDay.set(key, [...(byDay.get(key) ?? []), s]);
  }
  const days: DayForecast[] = [...byDay.entries()].slice(0, dayCount).map(([date, list]) => {
    const temps = list.map((s) => s.data.instant.details.air_temperature);
    // The midday symbol tells most about the day; fall back to the first one.
    const midday = list.find((s) => hour.format(new Date(s.time)) === '12') ?? list[0];
    const sixHourly = list.filter((s) => ['00', '06', '12', '18'].includes(hour.format(new Date(s.time))));
    const precipitation = (sixHourly.length ? sixHourly : list).reduce(
      (sum, s) =>
        sum +
        (s.data.next_6_hours?.details.precipitation_amount ?? s.data.next_1_hours?.details.precipitation_amount ?? 0),
      0,
    );
    return {
      date,
      min: Math.min(...temps),
      max: Math.max(...temps),
      symbol: (midday.data.next_6_hours ?? midday.data.next_1_hours)?.summary.symbol_code ?? null,
      precipitation: Math.round(precipitation * 10) / 10,
    };
  });

  return { now: points[0], hours: hourly.slice(1, 13), days };
}

export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Forecast> {
  const url = `${ENDPOINT}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`MET ${res.status}`);
  const json = await res.json();
  return parseForecast(json.properties.timeseries, new Date());
}

// MET symbol codes such as "partlycloudy_day" or "lightrainshowers_night".
const ICONS: [RegExp, string][] = [
  [/thunder/, '⛈️'],
  [/sleet/, '🌨️'],
  [/snow/, '❄️'],
  [/heavyrain/, '🌧️'],
  [/rainshowers/, '🌦️'],
  [/rain/, '🌧️'],
  [/fog/, '🌫️'],
  [/^cloudy/, '☁️'],
  [/partlycloudy_night/, '☁️'],
  [/partlycloudy/, '⛅'],
  [/fair_night|clearsky_night/, '🌙'],
  [/fair/, '🌤️'],
  [/clearsky|polartwilight/, '☀️'],
];

export function symbolIcon(symbol: string | null): string {
  if (!symbol) return '·';
  return ICONS.find(([re]) => re.test(symbol))?.[1] ?? '·';
}
