import { useCallback, useState } from 'react';
import { Board } from './components/Board';
import { Calendar } from './components/Calendar';
import { Login } from './components/Login';
import { WeatherFull, WeatherPanel } from './components/Weather';
import { type HomeConfig, refresh } from './config';
import { useNow, usePolling } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock } from './lib/time';
import { airportBusActive, fetchCalendar } from './lib/calendar';
import { fetchForecast, fetchNowcast } from './lib/weather';

const date = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Night mode: almost black from 22 to 07, so the iPad does not light up the
// hallway. Safari cannot change the backlight, so a black layer covers the page.
export const NIGHT = { from: 22, to: 7 };
// A tap at night shows the board this long.
export const NIGHT_WAKE_MS = 60_000;

export function isNight(now: Date): boolean {
  const hour = Number(osloHour.format(now)) % 24;
  return hour >= NIGHT.from || hour < NIGHT.to;
}

type DashboardProps = { config: HomeConfig; dataKey: string; onLogout: () => void };

function Dashboard({ config, dataKey, onLogout }: DashboardProps) {
  const now = useNow();
  const { lat, lon } = config.home;
  const loadWeather = useCallback((signal: AbortSignal) => fetchForecast(lat, lon, signal), [lat, lon]);
  const weather = usePolling(loadWeather, refresh.weatherMs);
  const loadNowcast = useCallback((signal: AbortSignal) => fetchNowcast(lat, lon, signal), [lat, lon]);
  const nowcast = usePolling(loadNowcast, refresh.nowcastMs);
  // The calendar decides when the Flybussen lines show on the boards.
  const loadCalendar = useCallback((signal: AbortSignal) => fetchCalendar(dataKey, signal), [dataKey]);
  const calendar = usePolling(loadCalendar, refresh.calendarMs);
  const airportBus = airportBusActive(calendar.data?.events ?? [], now);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const closeWeather = useCallback(() => setWeatherOpen(false), []);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const closeCalendar = useCallback(() => setCalendarOpen(false), []);
  const [wakeUntil, setWakeUntil] = useState(0);
  useStayFresh();
  useWakeLock();
  const dark = isNight(now) && Date.now() > wakeUntil;
  return (
    <main className="screen">
      {dark && (
        // The first tap only wakes the screen, so it does not open anything by mistake.
        <button
          type="button"
          className="night-cover"
          aria-label="Nattmodus. Trykk for å vise avgangene."
          onClick={() => setWakeUntil(Date.now() + NIGHT_WAKE_MS)}
        />
      )}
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
      </header>
      <div className="boards">
        {config.boards.map((b) => (
          <Board key={b.title} board={b} now={now} airportBus={airportBus} />
        ))}
        <WeatherPanel
          weather={weather}
          nowcast={nowcast}
          now={now}
          place={config.home.name}
          onOpen={() => setWeatherOpen(true)}
        />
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
