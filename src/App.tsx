import { useCallback, useState } from 'react';
import { Board, StopFull } from './components/Board';
import { CALENDAR_AUTO_CLOSE_MS, Calendar } from './components/Calendar';
import { Login } from './components/Login';
import { Precipitation } from './components/Precipitation';
import { SkeletonDashboard } from './components/Skeleton';
import { WeatherFull, WeatherPanel } from './components/Weather';
import { type HomeConfig, refresh } from './config';
import { useNow, usePolling } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock } from './lib/time';
import { airportBusActive, dayKey, fetchCalendar } from './lib/calendar';
import { lastCalendarDay, slug, useRoute } from './lib/route';
import { fetchForecast, fetchNowcast, precipitationNow } from './lib/weather';

const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'Europe/Oslo' });
const dayMonth = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'Europe/Oslo' });

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Night mode from 22 to 08: a black layer dims the page 95%, so the iPad does
// not light up the hallway. Safari cannot change the backlight itself.
export const NIGHT = { from: 22, to: 8 };
// A tap dims it only 50% for this long. The page stays the same under it.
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
  // The open view comes from the URL (see lib/route.ts).
  const { route, go, home } = useRoute();
  const stop = route.view === 'stop' ? config.boards.find((b) => slug(b.title) === route.stop) : undefined;
  const calendarDay = route.view === 'calendar' ? route.day : undefined;
  const pickDay = useCallback((day: string) => go({ view: 'calendar', day }, true), [go]);
  const openCalendar = () =>
    go({ view: 'calendar', day: lastCalendarDay(CALENDAR_AUTO_CLOSE_MS) ?? dayKey(new Date()) });
  const [wakeUntil, setWakeUntil] = useState(0);
  useStayFresh();
  useWakeLock();
  const night = isNight(now);
  const awake = Date.now() < wakeUntil;
  return (
    <main className="screen">
      {night && (
        // Dark: the first tap only brightens, so it does not open anything by mistake.
        // Brightened: taps go through to the page (the calendar, the weather).
        <button
          type="button"
          className={awake ? 'night-cover awake' : 'night-cover'}
          aria-label="Nattmodus. Trykk for å lysne skjermen."
          tabIndex={awake ? -1 : 0}
          onClick={() => setWakeUntil(Date.now() + NIGHT_WAKE_MS)}
        />
      )}
      <header className="top">
        <div className="when">
          {/* Tap the clock to open the calendar. */}
          <button type="button" className="clock-button" onClick={openCalendar} aria-label="Vis kalender">
            <time className="clock" dateTime={now.toISOString()}>
              {formatClock(now)}
            </time>
            {/* Top right, on two lines: "Torsdag" over "10. desember". */}
            <span className="date">
              <span className="weekday-name">{weekday.format(now)}</span>
              <span>{dayMonth.format(now)}</span>
            </span>
          </button>
        </div>
      </header>
      <Precipitation now={nowcast.data ? precipitationNow(nowcast.data, now) : null} />
      <div className="boards">
        {config.boards.map((b) => (
          <Board
            key={b.title}
            board={b}
            now={now}
            airportBus={airportBus}
            onOpen={() => go({ view: 'stop', stop: slug(b.title) })}
          />
        ))}
        <WeatherPanel
          weather={weather}
          nowcast={nowcast}
          now={now}
          place={config.home.name}
          onOpen={() => go({ view: 'weather' })}
        />
      </div>
      {route.view === 'weather' && <WeatherFull weather={weather} now={now} onClose={home} />}
      {stop && <StopFull board={stop} now={now} airportBus={airportBus} onClose={home} />}
      {route.view === 'calendar' && (
        <Calendar
          dataKey={dataKey}
          phones={config.phones}
          day={calendarDay ?? dayKey(now)}
          onDay={pickDay}
          onClose={home}
          onLogout={onLogout}
        />
      )}
    </main>
  );
}

export function App({ loadVault = loadVaultFile }: { loadVault?: LoadVault }) {
  const { config, key, state, login, logout } = useSession(loadVault);
  if (state === 'checking') return <SkeletonDashboard />;
  if (!config || !key) return <Login onLogin={login} />;
  return <Dashboard config={config} dataKey={key} onLogout={logout} />;
}
