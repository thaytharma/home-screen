import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, StopFull } from './components/Board';
import { Icon } from './components/Icon';
import { Calendar } from './components/Calendar';
import { warmCalendar } from './lib/calendarIndex';
import { savedTripPages } from './lib/trips';
import { Login } from './components/Login';
import { Precipitation } from './components/Precipitation';
import { ScootersFull } from './components/Scooters';
import { SkeletonDashboard } from './components/Skeleton';
import { WeatherFull, WeatherPanel } from './components/Weather';
import { type HomeConfig, refresh } from './config';
import { SKELETON_MAX_MS, useIdle, useNow, usePolling, useSkeleton, useTheme } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { fetchSettings, type LoadSettings, type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock, formatDayMonth, formatWeekday } from './lib/time';
import {
  airportBusActive,
  applyPeople,
  CALENDAR_AUTO_CLOSE_MS,
  dayKey,
  fetchCalendar,
  fetchPast,
  matchDay,
} from './lib/calendar';
import { isNight, NIGHT_IDLE_MS } from './lib/night';
import { lastCalendarDay, slug, useRoute } from './lib/route';
import { fetchForecast, fetchNowcast, precipitationNow } from './lib/weather';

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
  const events = calendar.data?.events;
  const airportBus = useMemo(() => airportBusActive(events ?? [], now), [events, now]);
  // Match day for Man Utd or Norway: a bouncing football next to the clock.
  const teams = useMemo(() => matchDay(events ?? [], now), [events, now]);
  const teamNames = { mu: 'Manchester United', nor: 'Herrelandslaget' };
  // Get the older events ready in the background, so the calendar opens with them.
  const pastInfo = calendar.data?.past;
  const recent = calendar.data?.events;
  useEffect(() => {
    if (!pastInfo || !recent) return;
    let alive = true;
    fetchPast(dataKey, pastInfo)
      // Build the calendar indexes while the screen is idle, so the calendar opens at once.
      .then((past) => alive && setTimeout(() => alive && warmCalendar(past, recent, savedTripPages()), 500))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [dataKey, pastInfo, recent]);
  // The open view comes from the URL (see lib/route.ts).
  const { route, go, home, back } = useRoute();
  // A new view: move focus to its heading, so a screen reader says where you are
  // and Tab starts in the view, not in the hidden page behind it.
  const viewKey = `${route.view}/${route.view === 'stop' ? route.stop : ''}`;
  const lastView = useRef(viewKey);
  useEffect(() => {
    // Not on the first render: a fresh page load keeps the normal start.
    if (lastView.current === viewKey) return;
    lastView.current = viewKey;
    const id = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>('.page:not([hidden]) h1');
      if (!heading) return;
      heading.setAttribute('tabindex', '-1');
      heading.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [viewKey]);
  const stop = route.view === 'stop' ? config.boards.find((b) => slug(b.title) === route.stop) : undefined;
  const calendarDay = route.view === 'calendar' ? route.day : undefined;
  const calendarEvent = route.view === 'calendar' ? route.event : undefined;
  const pickDay = useCallback((day: string) => go({ view: 'calendar', day }, true), [go]);
  const openEvent = useCallback((day: string, event: string) => go({ view: 'calendar', day, event }), [go]);
  const closeEvent = useCallback((day: string) => back({ view: 'calendar', day }), [back]);
  const openCalendar = () =>
    go({ view: 'calendar', day: lastCalendarDay(CALENDAR_AUTO_CLOSE_MS) ?? dayKey(new Date()) });
  // One skeleton for the whole screen: every card waits until all boards and the
  // weather have loaded (or failed), so they do not fill in one by one.
  const [settledBoards, setSettledBoards] = useState<string[]>([]);
  const boardSettled = useCallback(
    (title: string) => setSettledBoards((s) => (s.includes(title) ? s : [...s, title])),
    [],
  );
  // Stable handlers, so the memoised cards do not render again when a view opens or closes.
  const boardHandlers = useMemo(
    () =>
      new Map(
        config.boards.map((b) => [
          b.title,
          { open: () => go({ view: 'stop', stop: slug(b.title) }), settled: () => boardSettled(b.title) },
        ]),
      ),
    [config.boards, go, boardSettled],
  );
  const openWeather = useCallback(() => go({ view: 'weather' }), [go]);
  const rain = useMemo(() => (nowcast.data ? precipitationNow(nowcast.data, now) : null), [nowcast.data, now]);
  const weatherSettled = Boolean(weather.data || weather.error) && Boolean(nowcast.data || nowcast.error);
  const allSettled = weatherSettled && config.boards.every((b) => settledBoards.includes(b.title));
  const skeleton = useSkeleton(!allSettled, { maxMs: SKELETON_MAX_MS }) !== 'done';
  useStayFresh();
  useWakeLock();
  // Dark only at night, and only when nobody has used the page for 2 minutes.
  // A touch on the cover itself does not count: only its click wakes the page, so the
  // tap ends on the cover and does not open what is under it.
  const [idle, wake] = useIdle(NIGHT_IDLE_MS, '.night-cover');
  const night = isNight(now) && idle;
  // Each view is its own page: the main screen is hidden (kept, so it comes back
  // at once with its data) and the view takes the whole screen.
  const onHome = route.view === 'home';
  return (
    <>
      <main className="screen page" hidden={!onHome}>
        <h1 className="sr-only">Hjem</h1>
        <header className="top">
          <div className="when">
            {/* Only the clock and the date open the calendar, not the space between them. */}
            <div className="top-row">
              <button type="button" className="clock-button" onClick={openCalendar} aria-label="Vis kalender">
                <time className="clock" dateTime={now.toISOString()}>
                  {formatClock(now)}
                </time>
                {teams.map((t, i) => (
                  <span
                    key={t}
                    className={`match-ball who-${t}`}
                    style={{ animationDelay: `${i * 0.35}s` }}
                    title={`Kampdag: ${teamNames[t]}`}
                  >
                    <Icon name="football" />
                    <span className="sr-only">Kampdag: {teamNames[t]}</span>
                  </span>
                ))}
              </button>
              {/* Top right, on two lines: "Torsdag" over "10. desember". Same action as the clock,
                so screen readers and the keyboard only get the clock button. */}
              <button type="button" className="clock-button" onClick={openCalendar} tabIndex={-1} aria-hidden>
                <span className="date">
                  <span className="weekday-name">{formatWeekday(now)}</span>
                  <span>{formatDayMonth(now)}</span>
                </span>
              </button>
            </div>
          </div>
        </header>
        <Precipitation now={rain} />
        <div className="boards">
          {config.boards.map((b) => (
            <Board
              key={b.title}
              board={b}
              now={now}
              airportBus={airportBus}
              onOpen={boardHandlers.get(b.title)?.open}
              skeleton={skeleton}
              onSettled={boardHandlers.get(b.title)?.settled}
            />
          ))}
          <WeatherPanel
            weather={weather}
            nowcast={nowcast}
            now={now}
            place={config.home.name}
            onOpen={openWeather}
            skeleton={skeleton}
          />
        </div>
      </main>
      {route.view === 'weather' && <WeatherFull weather={weather} now={now} place={config.home.name} onClose={home} />}
      {route.view === 'scooters' && <ScootersFull home={config.home} place={config.home.name} onClose={home} />}
      {stop && (
        <StopFull
          board={stop}
          now={now}
          airportBus={airportBus}
          onClose={home}
          onScooters={() => go({ view: 'scooters' })}
        />
      )}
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
          onLogout={onLogout}
          home={config.home}
        />
      )}
      {night && (
        // Last in the page, so it paints over the views too. The tap that wakes the
        // page lands on the cover, not on what is under it, so it opens nothing by
        // mistake. Then the cover goes until the page is idle again.
        <button
          type="button"
          className="night-cover"
          aria-label="Nattmodus. Trykk for å lysne skjermen."
          onClick={wake}
        />
      )}
    </>
  );
}

type AppProps = { loadVault?: LoadVault; loadSettings?: LoadSettings };

export function App({ loadVault = loadVaultFile, loadSettings = fetchSettings }: AppProps) {
  const { config, key, state, logout } = useSession(loadVault, loadSettings);
  // Light by day, dark at night; also on the login page.
  useTheme();
  if (state === 'checking') return <SkeletonDashboard />;
  if (!config || !key) return <Login />;
  return <Live config={config} dataKey={key} onLogout={logout} loadSettings={loadSettings} />;
}

// Changes saved at /innstillinger reach the wall iPad within a couple of minutes, with no reload.
function Live({ config, dataKey, onLogout, loadSettings }: DashboardProps & { loadSettings: LoadSettings }) {
  const load = useCallback((signal: AbortSignal) => loadSettings(dataKey, signal), [loadSettings, dataKey]);
  const settings = usePolling(load, refresh.settingsMs);
  const live = settings.data || config;
  // Before the first paint of the children, so the names and colours are right at once.
  useMemo(() => applyPeople(live.people), [live.people]);
  return <Dashboard config={live} dataKey={dataKey} onLogout={onLogout} />;
}
