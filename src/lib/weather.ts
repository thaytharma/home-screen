// MET Norway Locationforecast. Free, CORS open. Browsers cannot set the
// User-Agent that MET asks for, so the Origin header identifies the site.
// The complete set, for the UV index (compact has no UV).
import type { IconName } from './icons';
import { readItem, writeItem } from './storage';

const ENDPOINT = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';

export type WeatherPoint = {
  time: Date;
  temperature: number;
  wind: number;
  windFrom: number | null;
  symbol: string | null;
  precipitation: number;
  /** UV index with a clear sky; null when MET gives none (far ahead). */
  uv: number | null;
};

export type DayForecast = {
  date: string;
  min: number;
  max: number;
  symbol: string | null;
  precipitation: number;
  /** Highest UV index of the day. */
  uvMax: number;
};

export type Forecast = {
  now: WeatherPoint;
  hours: WeatherPoint[];
  days: DayForecast[];
};

type RawStep = {
  time: string;
  data: {
    instant: {
      details: {
        air_temperature: number;
        wind_speed: number;
        wind_from_direction?: number;
        apparent_air_temperature?: number;
        precipitation_rate?: number;
        ultraviolet_index_clear_sky?: number;
      };
    };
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
    windFrom: s.data.instant.details.wind_from_direction ?? null,
    symbol: next?.summary.symbol_code ?? null,
    precipitation: next?.details.precipitation_amount ?? 0,
    uv: s.data.instant.details.ultraviolet_index_clear_sky ?? null,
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
      uvMax: Math.max(0, ...list.map((s) => s.data.instant.details.ultraviolet_index_clear_sky ?? 0)),
    };
  });

  return { now: points[0], hours: hourly.slice(1, 37), days };
}

// MET asks apps to reuse a forecast until it is renewed (about every 30 min to an hour), and
// several events at one place need the same file: keep each place's steps for 10 minutes.
// MET also wants coordinates with at most 4 decimals, so nearby points share one file.
const STEPS_TTL_MS = 10 * 60_000;
const STEPS_MAX = 20;
const steps = new Map<string, { at: number; value: Promise<RawStep[]> }>();

function forecastSteps(lat: number, lon: number, signal?: AbortSignal): Promise<RawStep[]> {
  const id = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const known = steps.get(id);
  if (known && Date.now() - known.at < STEPS_TTL_MS) return known.value;
  // Not tied to one caller's signal: another view may wait for the same file.
  const value = fetch(`${ENDPOINT}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`).then(async (res) => {
    if (!res.ok) throw new Error(`MET ${res.status}`);
    return ((await res.json()) as { properties: { timeseries: RawStep[] } }).properties.timeseries;
  });
  steps.delete(id);
  steps.set(id, { at: Date.now(), value });
  if (steps.size > STEPS_MAX) steps.delete(steps.keys().next().value as string);
  value.catch(() => steps.get(id)?.value === value && steps.delete(id));
  return abortable(value, signal);
}

/** The shared promise, but a caller that stops gets its AbortError at once. */
function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    p.then(resolve, reject);
  });
}

export type SeenDay = { date: string; min: number; max: number };

/**
 * MET starts at the current hour, so the hours of today that are gone are not in the file and
 * "I dag" shows only the rest of the day. Keep the lowest and highest of today that we saw, and
 * join them with the forecast. A new day starts again.
 */
export function withSeenToday(
  f: Forecast,
  seen: SeenDay | null,
  now: Date,
): { forecast: Forecast; seen: SeenDay | null } {
  const today = day.format(now);
  const fresh = f.days.find((d) => d.date === today);
  if (!fresh) return { forecast: f, seen: seen?.date === today ? seen : null };
  const old = seen?.date === today ? seen : null;
  const min = Math.min(fresh.min, f.now.temperature, old?.min ?? Number.POSITIVE_INFINITY);
  const max = Math.max(fresh.max, f.now.temperature, old?.max ?? Number.NEGATIVE_INFINITY);
  return {
    forecast: { ...f, days: f.days.map((d) => (d === fresh ? { ...d, min, max } : d)) },
    seen: { date: today, min, max },
  };
}

export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Forecast> {
  const now = new Date();
  const parsed = parseForecast(await forecastSteps(lat, lon, signal), now, 10);
  const key = `weather-today:${lat.toFixed(2)},${lon.toFixed(2)}`;
  let seen: SeenDay | null = null;
  try {
    seen = JSON.parse(readItem(key) ?? 'null');
  } catch {
    seen = null;
  }
  const result = withSeenToday(parsed, seen, now);
  if (result.seen) writeItem(key, JSON.stringify(result.seen));
  return result.forecast;
}

/** MET gives about 9 days. Past events and all-day events get no forecast. */
const EVENT_FORECAST_MS = 9 * 24 * 3600_000;

export function wantsEventWeather(event: { start: string; end: string; allDay: boolean }, now: Date): boolean {
  if (event.allDay) return false;
  const start = new Date(event.start).getTime();
  const end = new Date(event.end).getTime();
  return end > now.getTime() && start - now.getTime() < EVENT_FORECAST_MS;
}

/** The step closest to the start; for an event that runs now, the step for this hour. */
export function pointAt(steps: RawStep[], at: Date): WeatherPoint | null {
  if (steps.length === 0) return null;
  const t = at.getTime();
  const best = steps.reduce((a, b) =>
    Math.abs(new Date(b.time).getTime() - t) < Math.abs(new Date(a.time).getTime() - t) ? b : a,
  );
  // Far from any step (past the end of the forecast): no answer is better than a wrong one.
  if (Math.abs(new Date(best.time).getTime() - t) > 6 * 3600_000) return null;
  return toPoint(best);
}

export async function fetchEventWeather(
  lat: number,
  lon: number,
  at: Date,
  signal?: AbortSignal,
): Promise<WeatherPoint | null> {
  return pointAt(await forecastSteps(lat, lon, signal), at);
}

// MET symbol codes such as "partlycloudy_day" or "lightrainshowers_night", as line icons.
const SYMBOL_ICONS: [RegExp, IconName][] = [
  [/thunder/, 'cloud-lightning'],
  [/sleet/, 'cloud-hail'],
  [/snow/, 'cloud-snow'],
  [/heavyrain/, 'cloud-rain-wind'],
  [/rainshowers_night/, 'cloud-moon-rain'],
  [/rainshowers/, 'cloud-sun-rain'],
  [/lightrain/, 'cloud-drizzle'],
  [/rain/, 'cloud-rain'],
  [/fog/, 'cloud-fog'],
  [/^cloudy/, 'cloud'],
  [/partlycloudy_night|fair_night/, 'cloud-moon'],
  [/partlycloudy|fair/, 'cloud-sun'],
  [/clearsky_night/, 'moon'],
  [/polartwilight/, 'sunset'],
  [/clearsky/, 'sun'],
];

export function symbolIcon(symbol: string | null): IconName | null {
  if (!symbol) return null;
  return SYMBOL_ICONS.find(([re]) => re.test(symbol))?.[1] ?? null;
}

// Nowcast: radar based, every 5 minutes for about two hours. Norway only.
const NOWCAST = 'https://api.met.no/weatherapi/nowcast/2.0/complete';

export type Nowcast = {
  temperature: number;
  feelsLike: number | null;
  wind: number;
  windFrom: number | null;
  symbol: string | null;
  /** Precipitation in mm/h, every 5 minutes. Empty without radar cover. */
  rates: { time: Date; rate: number }[];
};

export function parseNowcast(json: {
  properties: { meta?: { radar_coverage?: string }; timeseries: RawStep[] };
}): Nowcast {
  const steps = json.properties.timeseries;
  const first = steps[0];
  const d = first.data.instant.details;
  const radar = json.properties.meta?.radar_coverage === 'ok';
  return {
    temperature: d.air_temperature,
    feelsLike: d.apparent_air_temperature ?? null,
    wind: d.wind_speed,
    windFrom: d.wind_from_direction ?? null,
    symbol: first.data.next_1_hours?.summary.symbol_code ?? null,
    rates: radar
      ? steps
          .filter((s) => s.data.instant.details.precipitation_rate !== undefined)
          .map((s) => ({ time: new Date(s.time), rate: s.data.instant.details.precipitation_rate ?? 0 }))
      : [],
  };
}

export async function fetchNowcast(lat: number, lon: number, signal?: AbortSignal): Promise<Nowcast> {
  const res = await fetch(`${NOWCAST}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, { signal });
  if (!res.ok) throw new Error(`MET ${res.status}`);
  return parseNowcast(await res.json());
}

// Below this, Yr says it stays dry.
const WET = 0.1;

/** "om 20 min", "om ca. 1 time", "om ca. 1,5 time": minutes only under an hour. */
function inTime(minutes: number): string {
  if (minutes < 60) return `om ${minutes} min`;
  if (minutes < 80) return 'om ca. 1 time';
  if (minutes < 105) return 'om ca. 1,5 time';
  return 'om ca. 2 timer';
}

/** "de neste to timene", "den neste timen": the radar covers about two hours. */
function forTime(minutes: number): string {
  if (minutes >= 100) return 'de neste to timene';
  if (minutes >= 80) return 'den neste halvannen timen';
  if (minutes >= 50) return 'den neste timen';
  if (minutes >= 25) return 'den neste halvtimen';
  return 'de neste minuttene';
}

/** A short line like Yr: "Opphold de neste to timene", "Nedbør om 20 min". */
export function precipitationText(rates: { time: Date; rate: number }[], now: Date): string | null {
  const ahead = rates.filter((r) => r.time.getTime() >= now.getTime() - 5 * 60_000);
  if (ahead.length < 2) return null;
  const minutesTo = (t: Date) => Math.max(5, Math.round((t.getTime() - now.getTime()) / 60_000 / 5) * 5);
  const span = minutesTo(ahead[ahead.length - 1].time);
  const wetNow = ahead[0].rate >= WET;
  const change = ahead.find((r) => r.rate >= WET !== wetNow);
  if (wetNow) return change ? `Opphold ${inTime(minutesTo(change.time))}` : `Nedbør ${forTime(span)}`;
  return change ? `Nedbør ${inTime(minutesTo(change.time))}` : `Opphold ${forTime(span)}`;
}

const BEAUFORT: [number, string][] = [
  [0.3, 'Stille'],
  [1.6, 'Flau vind'],
  [3.4, 'Svak vind'],
  [5.5, 'Lett bris'],
  [8, 'Laber bris'],
  [10.8, 'Frisk bris'],
  [13.9, 'Liten kuling'],
  [17.2, 'Stiv kuling'],
  [20.8, 'Sterk kuling'],
  [24.5, 'Liten storm'],
  [28.5, 'Full storm'],
  [32.7, 'Sterk storm'],
];

/** Wind you notice: laber bris and up. Below this the full views leave the wind out. */
export const WINDY_MS = 5.5;

// Temperature colours for the range bars: cold blue, cool white-blue, mild yellow, warm orange.
const TEMP_STOPS: [number, [number, number, number]][] = [
  [-10, [76, 154, 255]],
  [0, [150, 200, 255]],
  [10, [255, 209, 102]],
  [20, [255, 159, 26]],
  [30, [255, 92, 92]],
];

/** The bar colour for a temperature, between the stops. */
export function tempColour(t: number): string {
  const first = TEMP_STOPS[0];
  const last = TEMP_STOPS[TEMP_STOPS.length - 1];
  if (t <= first[0]) return rgb(first[1]);
  if (t >= last[0]) return rgb(last[1]);
  const i = TEMP_STOPS.findIndex(([at]) => at >= t);
  const [a, ca] = TEMP_STOPS[i - 1];
  const [b, cb] = TEMP_STOPS[i];
  const f = (t - a) / (b - a);
  return rgb([0, 1, 2].map((k) => Math.round(ca[k] + (cb[k] - ca[k]) * f)) as [number, number, number]);
}

const rgb = ([r, g, b]: [number, number, number]) => `rgb(${r}, ${g}, ${b})`;

/** Where a day's low and high sit on the week's scale, in per cent from the left. */
export function barSpan(min: number, max: number, lo: number, hi: number): { left: number; width: number } {
  const range = hi - lo || 1;
  const left = ((min - lo) / range) * 100;
  // A day with the same low and high still gets a small bar.
  const width = Math.max(4, ((max - min) / range) * 100);
  return { left: Math.min(left, 100 - width), width };
}

export function windName(speed: number): string {
  return BEAUFORT.find(([max]) => speed < max)?.[1] ?? 'Orkan';
}

export const DIRECTIONS = ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'];

/** "fra sør" for a wind from 180°. */
export function windFromText(degrees: number | null): string {
  if (degrees === null) return '';
  return `fra ${DIRECTIONS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]}`;
}

const WORDS: [RegExp, string][] = [
  [/thunder/, 'torden'],
  [/heavysleet/, 'kraftig sludd'],
  [/lightsleet/, 'lett sludd'],
  [/sleet/, 'sludd'],
  [/heavysnow/, 'kraftig snø'],
  [/lightsnow/, 'lett snø'],
  [/snow/, 'snø'],
  [/heavyrain/, 'kraftig regn'],
  [/lightrain/, 'lett regn'],
  [/rainshowers/, 'regnbyger'],
  [/rain/, 'regn'],
  [/fog/, 'tåke'],
  [/^cloudy/, 'skyet'],
  [/partlycloudy/, 'delvis skyet'],
  [/fair/, 'lettskyet'],
  [/clearsky/, 'klarvær'],
];

export function symbolWord(symbol: string | null): string | null {
  if (!symbol) return null;
  return WORDS.find(([re]) => re.test(symbol))?.[1] ?? null;
}

const PERIODS: [number, number, string][] = [
  [6, 12, 'i formiddag'],
  [12, 18, 'i ettermiddag'],
  [18, 24, 'i kveld'],
];

function osloHourOf(t: Date): number {
  return Number(hour.format(t)) % 24;
}

/** Like Yr: "Klarvær nå og delvis skyet i kveld." From the hours left today. */
export function daySummary(nowSymbol: string | null, hours: WeatherPoint[], now: Date): string | null {
  const first = symbolWord(nowSymbol);
  if (!first) return null;
  const today = day.format(now);
  const later = hours.filter((h) => h.time > now && day.format(h.time) === today);
  const parts: string[] = [];
  let last = first;
  for (const [from, to, phrase] of PERIODS) {
    const inPeriod = later.filter((h) => osloHourOf(h.time) >= from && osloHourOf(h.time) < to);
    if (inPeriod.length === 0) continue;
    // The most common word in the period.
    const counts = new Map<string, number>();
    for (const h of inPeriod) {
      const w = symbolWord(h.symbol);
      if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top && top !== last) {
      parts.push(`${top} ${phrase}`);
      last = top;
    }
  }
  const text =
    parts.length === 0
      ? `${first} resten av dagen`
      : `${first} nå${parts.length > 1 ? ', ' : ' og '}${parts.slice(0, -1).join(', ')}${parts.length > 1 ? ' og ' : ''}${parts[parts.length - 1]}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** The hours for the strip: the rest of today, or the next six late at night. At most 8. */
export function restOfDay(hours: WeatherPoint[], now: Date, max = 8): WeatherPoint[] {
  const today = day.format(now);
  const ahead = hours.filter((h) => h.time > now);
  let list = ahead.filter((h) => day.format(h.time) === today);
  if (list.length < 4) list = ahead.slice(0, 6);
  if (list.length <= max) return list;
  const step = Math.ceil(list.length / max);
  return list.filter((_, i) => i % step === 0).slice(0, max);
}

export type PrecipitationKind = 'rain' | 'sleet' | 'snow';
export type PrecipitationLevel = 'light' | 'moderate' | 'heavy';
export type PrecipitationNow = { kind: PrecipitationKind; level: PrecipitationLevel; rate: number | null };

// Yr's limits in mm/h: under 1 is light, 4 and more is heavy.
const LIGHT_BELOW = 1;
const HEAVY_FROM = 4;

function kindOf(symbol: string | null, temperature: number): PrecipitationKind {
  if (symbol?.includes('sleet')) return 'sleet';
  if (symbol?.includes('snow')) return 'snow';
  if (symbol?.includes('rain')) return 'rain';
  if (temperature <= 0) return 'snow';
  if (temperature <= 2) return 'sleet';
  return 'rain';
}

/** What falls right now, from the radar, or from the symbol without radar cover. */
export function precipitationNow(nowcast: Nowcast, now: Date): PrecipitationNow | null {
  const kind = kindOf(nowcast.symbol, nowcast.temperature);
  if (nowcast.rates.length > 0) {
    const current = nowcast.rates.filter((r) => r.time.getTime() <= now.getTime() + 2.5 * 60_000).pop();
    const rate = (current ?? nowcast.rates[0]).rate;
    if (rate < WET) return null;
    const level = rate < LIGHT_BELOW ? 'light' : rate < HEAVY_FROM ? 'moderate' : 'heavy';
    return { kind, level, rate };
  }
  const symbol = nowcast.symbol ?? '';
  if (!/rain|sleet|snow/.test(symbol)) return null;
  const level = symbol.startsWith('light') ? 'light' : symbol.startsWith('heavy') ? 'heavy' : 'moderate';
  return { kind, level, rate: null };
}

// The full view closes by itself, so the iPad goes back to the departures.
export const WEATHER_AUTO_CLOSE_MS = 60_000;

/** From UV index 3, the advice is to use sun cream (WHO, and Yr). */
const UV_SUN_CREAM = 3;

/** The UV level words that Yr uses. */
export function uvLevel(uv: number): string {
  const i = Math.round(uv);
  if (i >= 11) return 'ekstrem';
  if (i >= 8) return 'svært høy';
  if (i >= 6) return 'høy';
  if (i >= 3) return 'moderat';
  return 'lav';
}

/** CSS class for the colour of a UV level. */
export function uvClass(uv: number): string {
  const i = Math.round(uv);
  return i >= 11 ? 'uv-extreme' : i >= 8 ? 'uv-very-high' : i >= 6 ? 'uv-high' : 'uv-moderate';
}

export const needsSunCream = (uv: number | null) => uv !== null && Math.round(uv) >= UV_SUN_CREAM;

/**
 * The sun cream hours left today, from the hourly UV index:
 * "UV 6 (høy) kl. 11–16. Bruk solkrem." or, inside the period, "… til kl. 16.".
 * Null when no hour today reaches UV 3.
 */
export function uvText(points: WeatherPoint[], now: Date): string | null {
  const today = day.format(now);
  const thisHour = now.getTime() - 60 * 60_000;
  const strong = points.filter(
    (p) => p.time.getTime() > thisHour && day.format(p.time) === today && needsSunCream(p.uv),
  );
  if (strong.length === 0) return null;
  const max = Math.round(Math.max(...strong.map((p) => p.uv ?? 0)));
  const from = strong[0].time;
  const to = new Date(strong[strong.length - 1].time.getTime() + 60 * 60_000);
  const at = (t: Date) => String(osloHourOf(t)).padStart(2, '0');
  const when = from.getTime() <= now.getTime() ? `til kl. ${at(to)}` : `kl. ${at(from)}–${at(to)}`;
  return `UV ${max} (${uvLevel(max)}) ${when}. Bruk solkrem.`;
}

/** A real minus sign (U+2212), not a hyphen: the same width as the digits. */
export function temp(t: number): string {
  const n = Math.round(t);
  return `${n < 0 ? '\u2212' : ''}${Math.abs(n)}°`;
}
