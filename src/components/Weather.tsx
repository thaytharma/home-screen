import { useEffect, useRef } from 'react';
import { type Polled, useFlip } from '../hooks';
import { SkeletonRows, SkeletonWeatherFull } from './Skeleton';
import {
  daySummary,
  type Forecast,
  type Nowcast,
  precipitationText,
  symbolIcon,
  symbolWord,
  windFromText,
} from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'Europe/Oslo' });
const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

// The full view closes by itself, so the iPad goes back to the departures.
export const AUTO_CLOSE_MS = 60_000;

function temp(t: number): string {
  return `${Math.round(t)}°`;
}

type FullProps = { weather: Polled<Forecast>; onClose: () => void };

export function WeatherFull({ weather, onClose }: FullProps) {
  const { data } = weather;

  useEffect(() => {
    const id = setTimeout(onClose, AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const todayKey = osloDay.format(new Date());
  const today = data?.days.find((d) => d.date === todayKey);

  return (
    <div className="weather-full" role="dialog" aria-modal="true" aria-label="Været">
      <header className="weather-full-head">
        <h1>Været</h1>
        <button type="button" className="close" onClick={onClose}>
          Lukk
        </button>
      </header>
      {!data && <SkeletonWeatherFull />}
      {data && (
        <>
          <section className="full-now">
            <span className="full-icon" aria-hidden>
              {symbolIcon(data.now.symbol)}
            </span>
            <span className="full-temp">{temp(data.now.temperature)}</span>
            <dl className="full-facts">
              <div>
                <dt>Vind</dt>
                <dd>{Math.round(data.now.wind)} m/s</dd>
              </div>
              <div>
                <dt>Nedbør</dt>
                <dd>{data.now.precipitation} mm</dd>
              </div>
              {today && (
                <div>
                  <dt>I dag</dt>
                  <dd>
                    {temp(today.max)} <span className="muted">{temp(today.min)}</span>
                  </dd>
                </div>
              )}
            </dl>
          </section>
          <ol className="full-hours" aria-label="Neste timer">
            {data.hours.slice(0, 12).map((h) => (
              <li key={h.time.toISOString()}>
                <span className="muted">{hour.format(h.time)}</span>
                <span className="full-hour-icon" aria-hidden>
                  {symbolIcon(h.symbol)}
                </span>
                <span>{temp(h.temperature)}</span>
                <span className="muted small">{h.precipitation > 0 ? `${h.precipitation} mm` : ''}</span>
              </li>
            ))}
          </ol>
          <ol className="full-days" aria-label="Neste dager">
            {data.days.map((d) => (
              <li key={d.date}>
                <span className="day-name">
                  {d.date === todayKey ? 'I dag' : weekday.format(new Date(`${d.date}T12:00:00`))}
                </span>
                <span className="full-day-icon" aria-hidden>
                  {symbolIcon(d.symbol)}
                </span>
                <span className="muted">{d.precipitation > 0 ? `${d.precipitation} mm` : ''}</span>
                <span className="day-temps">
                  {temp(d.max)} <span className="muted">{temp(d.min)}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="credit">Data fra MET Norge</p>
        </>
      )}
    </div>
  );
}

type PanelProps = {
  weather: Polled<Forecast>;
  nowcast: Polled<Nowcast>;
  now: Date;
  /** The place the weather is for, as the card title. */
  place: string;
  onOpen: () => void;
};

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// The weather card on the main screen, built like a departure board: one row
// for now, then one row per hour. Tap it for the full forecast.
export function WeatherPanel({ weather, nowcast, now, place, onOpen }: PanelProps) {
  const { data, error } = weather;
  const nc = nowcast.data;
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  const stale = Boolean(error || nowcast.error);
  if (!data) {
    return (
      <section className="card board weather-panel" aria-label={`Været på ${place}`}>
        <header className="card-head">
          <h2>{place}</h2>
          {error && <span className="stale">Ingen værdata</span>}
        </header>
        <div className="departures-head" aria-hidden>
          <span>Tid</span>
          <span>Vær</span>
          <span>Temp</span>
        </div>
        {error ? <p className="muted">Fikk ikke hentet været</p> : <SkeletonRows badge="hour" label="Henter været" />}
        <p className="card-foot situations" />
      </section>
    );
  }
  const temperature = nc?.temperature ?? data.now.temperature;
  const wind = nc?.wind ?? data.now.wind;
  const windFrom = nc ? nc.windFrom : data.now.windFrom;
  const symbol = nc?.symbol ?? data.now.symbol;
  const summary = daySummary(symbol, data.hours, now);
  const rain = nc ? precipitationText(nc.rates, now) : null;
  const rainSoon = rain !== null && /^Nedbør|^Opphold om/.test(rain);
  // Enough hours to fill the card at any size, into the next day if needed.
  // "Nå" plus 12 hours is 13 rows, as many as a board fetches.
  const hours = data.hours.filter((h) => h.time > now).slice(0, 12);

  return (
    <section className="card board weather-panel" aria-label={`Været på ${place}`}>
      {/* One button over the whole card: tap anywhere to see the full forecast. */}
      <button type="button" className="wp-open" onClick={onOpen} aria-label="Vis hele værvarselet" />
      <header className="card-head">
        <h2>{place}</h2>
        {stale ? (
          <span className="stale">Ikke oppdatert</span>
        ) : (
          <span className="walk" title="Vind">
            <WindIcon from={windFrom} /> {Math.round(wind)} m/s {windFromText(windFrom)}
          </span>
        )}
      </header>
      <div className="departures-head" aria-hidden>
        <span>Tid</span>
        <span>Vær</span>
        <span>Temp</span>
      </div>
      <ol className="departures" ref={list}>
        <li className="weather-now" data-key="now">
          <span className="line hour">Nå</span>
          <span className="destination">
            <span className="row-icon" aria-hidden>
              {symbolIcon(symbol)}
            </span>
            {capital(symbolWord(symbol) ?? '')}
          </span>
          <span className="time">
            <span key={temp(temperature)} className="tick">
              {temp(temperature)}
            </span>
            {nc?.feelsLike !== null &&
              nc?.feelsLike !== undefined &&
              Math.round(nc.feelsLike) !== Math.round(temperature) && (
                <span className="aimed">føles {temp(nc.feelsLike)}</span>
              )}
          </span>
        </li>
        {hours.map((h) => (
          <li key={h.time.toISOString()} data-key={h.time.toISOString()}>
            <span className="line hour">{hour.format(h.time)}</span>
            <span className="destination">
              <span className="row-icon" aria-hidden>
                {symbolIcon(h.symbol)}
              </span>
              {capital(symbolWord(h.symbol) ?? '')}
            </span>
            <span className="time">
              <span>{temp(h.temperature)}</span>
              {h.precipitation > 0 && <span className="aimed rain">{h.precipitation} mm</span>}
            </span>
          </li>
        ))}
      </ol>
      {/* The same footer line as the boards: the radar, then the rest of the day. */}
      <p className="card-foot situations">
        {rain && <span className={rainSoon ? undefined : 'muted'}>{rain}.</span>}
        {rain && summary && ' '}
        {summary && <span className="muted">{summary}</span>}
      </p>
    </section>
  );
}

// A small arrow in the text colour that points where the wind blows to.
function WindIcon({ from }: { from: number | null }) {
  return (
    <svg
      className="walk-icon wind-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={from === null ? undefined : { transform: `rotate(${from + 180}deg)` }}
    >
      <path d="M12 3v18M12 3 7 8M12 3l5 5" />
    </svg>
  );
}
