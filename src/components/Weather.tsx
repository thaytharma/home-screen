import { useCallback } from 'react';
import { home, refresh } from '../config';
import { usePolling } from '../hooks';
import { fetchForecast, symbolIcon } from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', timeZone: 'Europe/Oslo' });

function temp(t: number): string {
  return `${Math.round(t)}°`;
}

export function Weather() {
  const load = useCallback((signal: AbortSignal) => fetchForecast(home.lat, home.lon, signal), []);
  const { data, error } = usePolling(load, refresh.weatherMs);

  return (
    <section className="card weather" aria-label="Vær">
      <header className="card-head">
        <h2>Vær</h2>
        {error && (
          <span className="stale" title={error}>
            Ikke oppdatert
          </span>
        )}
      </header>
      {!data && !error && <p className="muted">Henter været …</p>}
      {data && (
        <>
          <div className="weather-now">
            <span className="weather-icon" aria-hidden>
              {symbolIcon(data.now.symbol)}
            </span>
            <span className="weather-temp">{temp(data.now.temperature)}</span>
            <span className="muted">
              {Math.round(data.now.wind)} m/s
              {data.now.precipitation > 0 && ` · ${data.now.precipitation} mm`}
            </span>
          </div>
          <ol className="hours">
            {data.hours.map((h) => (
              <li key={h.time.toISOString()}>
                <span className="muted">{hour.format(h.time)}</span>
                <span aria-hidden>{symbolIcon(h.symbol)}</span>
                <span>{temp(h.temperature)}</span>
              </li>
            ))}
          </ol>
          <ol className="days">
            {data.days.map((d, i) => (
              <li key={d.date}>
                <span className="day-name">{i === 0 ? 'i dag' : weekday.format(new Date(`${d.date}T12:00:00`))}</span>
                <span aria-hidden>{symbolIcon(d.symbol)}</span>
                <span className="muted">{d.precipitation > 0 ? `${d.precipitation} mm` : ''}</span>
                <span>
                  {temp(d.max)} <span className="muted">{temp(d.min)}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="credit">Data fra MET Norge</p>
        </>
      )}
    </section>
  );
}
