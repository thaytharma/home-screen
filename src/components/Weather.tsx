import { useCallback } from 'react';
import { refresh } from '../config';
import { usePolling } from '../hooks';
import { fetchForecast, symbolIcon } from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', timeZone: 'Europe/Oslo' });

function temp(t: number): string {
  return `${Math.round(t)}°`;
}

type Props = { lat: number; lon: number };

export function Weather({ lat, lon }: Props) {
  const load = useCallback((signal: AbortSignal) => fetchForecast(lat, lon, signal), [lat, lon]);
  const { data, error } = usePolling(load, refresh.weatherMs);

  if (!data) {
    return <section className="weather muted">{error ? 'Ingen værdata' : 'Henter været …'}</section>;
  }

  return (
    <section className="weather" aria-label="Vær">
      <div className="weather-now">
        <span className="weather-icon" aria-hidden>
          {symbolIcon(data.now.symbol)}
        </span>
        <span className="weather-temp">{temp(data.now.temperature)}</span>
        <span className="muted weather-wind">
          {Math.round(data.now.wind)} m/s
          {data.now.precipitation > 0 && <br />}
          {data.now.precipitation > 0 && `${data.now.precipitation} mm`}
          {error && <span className="stale"> · gammel</span>}
        </span>
      </div>
      <ol className="hours">
        {data.hours.slice(0, 8).map((h) => (
          <li key={h.time.toISOString()}>
            <span className="muted">{hour.format(h.time)}</span>
            <span aria-hidden>{symbolIcon(h.symbol)}</span>
            <span>{temp(h.temperature)}</span>
          </li>
        ))}
      </ol>
      <ol className="days">
        {data.days.slice(1, 5).map((d) => (
          <li key={d.date}>
            <span className="muted day-name">{weekday.format(new Date(`${d.date}T12:00:00`))}</span>
            <span aria-hidden>{symbolIcon(d.symbol)}</span>
            <span>
              {temp(d.max)}
              <span className="muted"> {temp(d.min)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
