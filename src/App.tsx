import { useCallback, useState } from 'react';
import { Board } from './components/Board';
import { Calendar } from './components/Calendar';
import { Login } from './components/Login';
import { WeatherButton, WeatherFull } from './components/Weather';
import { type HomeConfig, refresh } from './config';
import { useNow, usePolling } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock } from './lib/time';
import { fetchForecast } from './lib/weather';

const date = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Dim the screen at night, so the iPad does not light up the hallway.
export function isNight(now: Date): boolean {
  const hour = Number(osloHour.format(now));
  return hour >= 23 || hour < 6;
}

type DashboardProps = { config: HomeConfig; dataKey: string; onLogout: () => void };

function Dashboard({ config, dataKey, onLogout }: DashboardProps) {
  const now = useNow();
  const { lat, lon } = config.home;
  const loadWeather = useCallback((signal: AbortSignal) => fetchForecast(lat, lon, signal), [lat, lon]);
  const weather = usePolling(loadWeather, refresh.weatherMs);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const closeWeather = useCallback(() => setWeatherOpen(false), []);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const closeCalendar = useCallback(() => setCalendarOpen(false), []);
  useStayFresh();
  useWakeLock();
  return (
    <main className={isNight(now) ? 'screen night' : 'screen'}>
      <header className="top">
        <div className="when">
          {/* Tap the clock to open the calendar. */}
          <button
            type="button"
            className="clock-button"
            onClick={() => setCalendarOpen(true)}
            aria-label="Vis kalender"
          >
            <time className="clock" dateTime={now.toISOString()}>
              {formatClock(now)}
            </time>
            <span className="date">{date.format(now)}</span>
          </button>
        </div>
        <WeatherButton weather={weather} onOpen={() => setWeatherOpen(true)} />
      </header>
      <div className="boards">
        {config.boards.map((b) => (
          <Board key={b.stopPlaceId} board={b} now={now} />
        ))}
      </div>
      <footer className="credit">Avganger fra Entur · Vær fra MET Norge</footer>
      {weatherOpen && <WeatherFull weather={weather} onClose={closeWeather} />}
      {calendarOpen && <Calendar dataKey={dataKey} onClose={closeCalendar} onLogout={onLogout} />}
    </main>
  );
}

export function App({ loadVault = loadVaultFile }: { loadVault?: LoadVault }) {
  const { config, key, state, login, logout } = useSession(loadVault);
  if (state === 'checking') return <main className="login muted">Åpner …</main>;
  if (!config || !key) return <Login onLogin={login} />;
  return <Dashboard config={config} dataKey={key} onLogout={logout} />;
}
