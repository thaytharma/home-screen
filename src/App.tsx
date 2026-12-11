import { useCallback, useEffect, useState } from 'react';
import { Board, StopFull } from './components/Board';
import { Calendar } from './components/Calendar';
import { Login } from './components/Login';
import { Icon } from './components/Icon';
import { Precipitation } from './components/Precipitation';
import { ScootersFull } from './components/Scooters';
import { SkeletonDashboard } from './components/Skeleton';
import { WeatherFull, WeatherPanel } from './components/Weather';
import { type HomeConfig, refresh } from './config';
import { SKELETON_MAX_MS, useNow, usePolling, useSkeleton } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock } from './lib/time';
import { airportBusActive, CALENDAR_AUTO_CLOSE_MS, dayKey, fetchCalendar, fetchPast } from './lib/calendar';
import { isNight, NIGHT_WAKE_MS } from './lib/night';
import { lastCalendarDay, slug, useRoute } from './lib/route';
import { fetchForecast, fetchNowcast, precipitationNow } from './lib/weather';

const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'Europe/Oslo' });
const dayMonth = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'Europe/Oslo' });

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
  // Get the older events ready in the background, so the calendar opens with them.
  const pastInfo = calendar.data?.past;
  useEffect(() => {
    if (pastInfo) fetchPast(dataKey, pastInfo).catch(() => {});
  }, [dataKey, pastInfo]);
  // The open view comes from the URL (see lib/route.ts).
  const { route, go, home, back } = useRoute();
  const stop = route.view === 'stop' ? config.boards.find((b) => slug(b.title) === route.stop) : undefined;
  const calendarDay = route.view === 'calendar' ? route.day : undefined;
  const calendarEvent = route.view === 'calendar' ? route.event : undefined;
  const pickDay = useCallback((day: string) => go({ view: 'calendar', day }, true), [go]);
  const openEvent = useCallback((day: string, event: string) => go({ view: 'calendar', day, event }), [go]);
  const closeEvent = useCallback((day: string) => back({ view: 'calendar', day }), [back]);
  const openCalendar = () =>
    go({ view: 'calendar', day: lastCalendarDay(CALENDAR_AUTO_CLOSE_MS) ?? dayKey(new Date()) });
  const [wakeUntil, setWakeUntil] = useState(0);
  // One skeleton for the whole screen: every card waits until all boards and the
  // weather have loaded (or failed), so they do not fill in one by one.
  const [settledBoards, setSettledBoards] = useState<string[]>([]);
  const boardSettled = useCallback(
    (title: string) => setSettledBoards((s) => (s.includes(title) ? s : [...s, title])),
    [],
  );
  const weatherSettled = Boolean(weather.data || weather.error) && Boolean(nowcast.data || nowcast.error);
  const allSettled = weatherSettled && config.boards.every((b) => settledBoards.includes(b.title));
  const skeleton = useSkeleton(!allSettled, { maxMs: SKELETON_MAX_MS }) !== 'done';
  useStayFresh();
  useWakeLock();
  const night = isNight(now);
  const awake = Date.now() < wakeUntil;
  // Each view is its own page: the main screen is hidden (kept, so it comes back
  // at once with its data) and the view takes the whole screen.
  const onHome = route.view === 'home';
  return (
    <>
      <main className="screen page" hidden={!onHome}>
        <header className="top">
          <div className="when">
            {/* Only the clock and the date open the calendar, not the space between them. */}
            <div className="top-row">
              <button type="button" className="clock-button" onClick={openCalendar} aria-label="Vis kalender">
                <time className="clock" dateTime={now.toISOString()}>
                  {formatClock(now)}
                </time>
              </button>
              <button
                type="button"
                className="pill icon scooter-button"
                onClick={() => go({ view: 'scooters' })}
                aria-label="Vis sparkesykler"
              >
                <Icon name="scooter" />
              </button>
              {/* Top right, on two lines: "Torsdag" over "10. desember". Same action as the clock,
                so screen readers and the keyboard only get the clock button. */}
              <button type="button" className="clock-button" onClick={openCalendar} tabIndex={-1} aria-hidden>
                <span className="date">
                  <span className="weekday-name">{weekday.format(now)}</span>
                  <span>{dayMonth.format(now)}</span>
                </span>
              </button>
            </div>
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
              skeleton={skeleton}
              onSettled={() => boardSettled(b.title)}
            />
          ))}
          <WeatherPanel
            weather={weather}
            nowcast={nowcast}
            now={now}
            place={config.home.name}
            onOpen={() => go({ view: 'weather' })}
            skeleton={skeleton}
          />
        </div>
      </main>
      {route.view === 'weather' && <WeatherFull weather={weather} now={now} place={config.home.name} onClose={home} />}
      {route.view === 'scooters' && <ScootersFull home={config.home} place={config.home.name} onClose={home} />}
      {stop && <StopFull board={stop} now={now} airportBus={airportBus} onClose={home} />}
      {route.view === 'calendar' && (
        <Calendar
          dataKey={dataKey}
          calendar={calendar}
          day={calendarDay ?? dayKey(now)}
          eventId={calendarEvent}
          onDay={pickDay}
          onOpenEvent={openEvent}
          onCloseEvent={closeEvent}
          onClose={home}
          onLogout={import.meta.env.DEV ? onLogout : undefined}
        />
      )}
      {night && (
        // Last in the page, so it paints over the views too.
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
    </>
  );
}

export function App({ loadVault = loadVaultFile }: { loadVault?: LoadVault }) {
  const { config, key, state, logout } = useSession(loadVault);
  if (state === 'checking') return <SkeletonDashboard />;
  if (!config || !key) return <Login />;
  return <Dashboard config={config} dataKey={key} onLogout={logout} />;
}
