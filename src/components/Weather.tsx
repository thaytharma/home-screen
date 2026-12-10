import { useCallback } from 'react';
import { refresh } from '../config';
import { usePolling } from '../hooks';
import { fetchForecast, symbolIcon } from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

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

  // Only today: the hours left of today in Oslo time, and today's high and low.
  const todayKey = osloDay.format(new Date());
  const todayHours = data.hours.filter((h) => osloDay.format(h.time) === todayKey).slice(0, 8);
  const today = data.days.find((d) => d.date === todayKey);

  return (
    <section className="weather" aria-label="Vær i dag">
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
        {todayHours.map((h) => (
          <li key={h.time.toISOString()}>
            <span className="muted">{hour.format(h.time)}</span>
            <span aria-hidden>{symbolIcon(h.symbol)}</span>
            <span>{temp(h.temperature)}</span>
          </li>
        ))}
      </ol>
      {today && (
        <div className="today-range">
          <span className="muted">I dag</span>
          <span>
            {temp(today.max)}
            <span className="muted"> {temp(today.min)}</span>
          </span>
          {today.precipitation > 0 && <span className="muted">{today.precipitation} mm</span>}
        </div>
      )}
    </section>
  );
}
