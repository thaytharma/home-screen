import { useEffect } from 'react';
import type { Polled } from '../hooks';
import { type Forecast, symbolIcon } from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'Europe/Oslo' });
const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

// The full view closes by itself, so the iPad goes back to the departures.
export const AUTO_CLOSE_MS = 60_000;

function temp(t: number): string {
  return `${Math.round(t)}°`;
}

type ButtonProps = { weather: Polled<Forecast>; onOpen: () => void };

// One small item on the main screen. Tap it to see the full forecast.
export function WeatherButton({ weather, onOpen }: ButtonProps) {
  const { data, error } = weather;
  if (!data) return <span className="weather-button muted">{error ? 'Ingen værdata' : '…'}</span>;
  return (
    <button type="button" className="weather-button" onClick={onOpen} aria-label="Vis været">
      <span className="weather-icon" aria-hidden>
        {symbolIcon(data.now.symbol)}
      </span>
      <span className="weather-temp">{temp(data.now.temperature)}</span>
      {error && <span className="stale">gammel</span>}
    </button>
  );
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
      {!data && <p className="muted">Henter været …</p>}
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
            {data.hours.map((h) => (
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
